import { posix } from "node:path";

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const SYNOLOGY_REQUEST_TIMEOUT_MS = 15_000;
const SYNOLOGY_LIST_TIMEOUT_MS = 20_000;

export type SynologyErrorOptions = {
  targetUrl?: string;
  context?: "folders" | "images";
};

export type SynologyStatus = {
  configured: boolean;
  missing: string[];
  defaultFolder: string;
};

export type SynologyImage = {
  name: string;
  path: string;
  size: number;
  lastModified: number;
  url: string;
  thumbnailUrl: string;
};

type SynologyConfig = {
  baseUrl: string;
  username: string;
  password: string;
  verifySsl: boolean;
  defaultFolder: string;
  allowedFolderPrefix: string;
};

type SynologyBaseInput = {
  baseUrl?: string;
  port?: string;
};

type SynologyListResponse = {
  success?: boolean;
  data?: {
    total?: number;
    files?: Array<{
      name?: string;
      path?: string;
      isdir?: boolean;
      additional?: {
        real_path?: string;
        size?: number;
        time?: {
          mtime?: number;
        };
      };
    }>;
  };
  error?: unknown;
};

type SynologyAuthResponse = {
  success?: boolean;
  data?: {
    sid?: string;
  };
  error?: unknown;
};

export class SynologyConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SynologyConfigError";
  }
}

export function buildSynologyBaseUrl({ baseUrl = "", port }: SynologyBaseInput) {
  if (!baseUrl) {
    return "";
  }

  const normalizedBaseUrl = /^https?:\/\//i.test(baseUrl) ? baseUrl : `https://${baseUrl}`;
  let url: URL;
  try {
    url = new URL(normalizedBaseUrl);
  } catch {
    throw new SynologyConfigError("Invalid NAS address. Check the DSM URL and port in Server → Settings.");
  }
  if (port && !url.port) {
    url.port = port;
  }
  url.pathname = url.pathname.replace(/\/$/, "");
  return url.toString().replace(/\/$/, "");
}

export function getSynologyStatus(
  env: Record<string, string | undefined> = process.env,
): SynologyStatus {
  const missing: string[] = [];
  if (!env.SYNOLOGY_BASE_URL) {
    missing.push("SYNOLOGY_BASE_URL");
  }
  if (!env.SYNOLOGY_USERNAME) {
    missing.push("SYNOLOGY_USERNAME");
  }
  if (!env.SYNOLOGY_PASSWORD) {
    missing.push("SYNOLOGY_PASSWORD");
  }

  return {
    configured: missing.length === 0,
    missing,
    defaultFolder: env.SYNOLOGY_DEFAULT_FOLDER ?? "",
  };
}

export function isAllowedSynologyPath(path: string, allowedFolderPrefix: string) {
  if (!allowedFolderPrefix) {
    return true;
  }

  const normalizedPath = normalizeSynologyPath(path);
  const normalizedPrefix = normalizeSynologyPath(allowedFolderPrefix);
  return normalizedPrefix === "/" || normalizedPath === normalizedPrefix || normalizedPath.startsWith(`${normalizedPrefix}/`);
}

export function isSynologyConfigError(error: unknown): error is SynologyConfigError {
  return error instanceof SynologyConfigError;
}

function sanitizeTargetUrl(targetUrl?: string) {
  if (!targetUrl) return "";
  try {
    const parsed = new URL(targetUrl);
    return parsed.origin;
  } catch {
    return "";
  }
}

export function getSynologyUserMessage(error: unknown, options: SynologyErrorOptions = {}) {
  const details = getErrorDetails(error);
  const host = sanitizeTargetUrl(options.targetUrl);
  const targetSuffix = host ? ` (${host})` : "";
  const isFolderBrowse = options.context === "folders";

  if (error instanceof SynologyListingTimeout) {
    return `Signed in to Synology${targetSuffix}, but File Station timed out while listing ${isFolderBrowse ? "folders" : "images"}. Try a smaller folder or retry when the NAS is less busy.`;
  }
  if (
    details.code === "UND_ERR_CONNECT_TIMEOUT" ||
    details.code === "ETIMEDOUT" ||
    details.name === "TimeoutError" ||
    details.name === "AbortError" ||
    details.message.includes("timed out") ||
    details.message.includes("timeout")
  ) {
    return isFolderBrowse
      ? `The app could not connect to the Synology NAS${targetSuffix} before timing out while browsing folders. Make sure this computer is on the same network or VPN as the NAS, and verify the NAS URL/port in Server → Settings.`
      : `The app could not connect to the Synology NAS${targetSuffix} before timing out. Make sure this computer is on the same network or VPN as the NAS, and verify the NAS URL/port in Server → Settings.`;
  }

  if (details.code === "ECONNREFUSED") {
    return `The Synology NAS${targetSuffix} refused the connection. Check that the DSM/File Station HTTP or HTTPS port is correct and open from this computer.`;
  }

  if (details.code === "ENOTFOUND" || details.code === "EAI_AGAIN") {
    return `Could not resolve the Synology NAS address${targetSuffix}. Check DNS, VPN connectivity, or use the NAS IP address in Server → Settings.`;
  }

  if (details.code === "EHOSTUNREACH" || details.code === "ENETUNREACH") {
    return `The Synology NAS${targetSuffix} is unreachable from this network. Confirm this computer is on the same network or VPN as the NAS.`;
  }

  if (
    details.code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
    details.code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    details.message.includes("certificate")
  ) {
    return `The app reached the Synology NAS${targetSuffix}, but TLS certificate verification failed. Check the NAS hostname and certificate with your administrator.`;
  }

  if (error instanceof SynologyApiError) {
    if (error.code === 105) {
      return "This NAS account does not have permission to access the requested folder.";
    }
    if ([400, 401, 403, 407].includes(error.code)) {
      return "Synology rejected the NAS login credentials. Check the username and password in Server → Settings.";
    }
    if (error.code === 408) {
      return "The requested Synology folder was not found or is inaccessible. Double-check the folder path.";
    }
    return `Synology File Station returned an error (code ${error.code}).`;
  }

  return isFolderBrowse
    ? `Could not browse folders on the Synology NAS${targetSuffix}.`
    : `Could not load images from Synology${targetSuffix}.`;
}

export function getSynologyWorkarounds(error: unknown, context: "folders" | "images" = "folders"): string[] {
  const details = getErrorDetails(error);
  const workarounds = [
    "Check that this computer is on the office LAN or VPN and verify the NAS URL/port under Server → Settings.",
  ];

  if (context === "folders") {
    workarounds.push("Paste the NAS folder path directly into Folder path and click Load NAS images.");
  } else if (details.code === "UND_ERR_CONNECT_TIMEOUT" || details.code === "ETIMEDOUT" || details.name === "TimeoutError") {
    workarounds.push("Try a smaller Page size (for example, 300) or confirm the exact folder path.");
  } else if (error instanceof SynologyApiError && error.code === 408) {
    workarounds.push("Check that the folder path starts with the shared folder or volume path allowed for this account.");
  }

  workarounds.push("If the NAS folder is mounted or synced locally, use Add nest camera images or drag-and-drop.");
  return workarounds;
}

function normalizeSynologyPath(path: string) {
  return posix.normalize(`/${path}`).replace(/\/$/, "") || "/";
}

function getErrorDetails(error: unknown): { code?: string; name?: string; message: string } {
  const messages: string[] = [];
  let code: string | undefined;
  let name: string | undefined;
  let current: unknown = error;

  while (current && typeof current === "object") {
    if ("message" in current && typeof current.message === "string") {
      messages.push(current.message);
    }
    if (!code && "code" in current && typeof current.code === "string") {
      code = current.code;
    }
    if (!name && "name" in current && typeof current.name === "string") {
      name = current.name;
    }
    current = "cause" in current ? current.cause : undefined;
  }

  return { code, name, message: messages.join(" ").toLowerCase() };
}

function getSynologyConfig(): SynologyConfig {
  const status = getSynologyStatus();
  if (!status.configured) {
    throw new SynologyConfigError(`Missing Synology settings: ${status.missing.join(", ")}`);
  }

  const baseUrl = buildSynologyBaseUrl({
    baseUrl: process.env.SYNOLOGY_BASE_URL,
    port: process.env.SYNOLOGY_PORT,
  });
  const defaultFolder = process.env.SYNOLOGY_DEFAULT_FOLDER ?? "";

  return {
    baseUrl,
    username: process.env.SYNOLOGY_USERNAME ?? "",
    password: process.env.SYNOLOGY_PASSWORD ?? "",
    verifySsl: process.env.SYNOLOGY_VERIFY_SSL !== "false",
    defaultFolder,
    allowedFolderPrefix: process.env.SYNOLOGY_ALLOWED_FOLDER_PREFIX ?? defaultFolder,
  };
}

function maybeAllowInsecureTls(config: SynologyConfig) {
  if (!config.verifySsl) {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  }
}

class SynologyListingTimeout extends Error {}

class SynologyApiError extends Error {
  constructor(public code: number) { super(`Synology request failed (code ${code}).`); }
}
const SESSION_TTL = 10 * 60_000;
const SHARES_TTL = 5 * 60_000;
let connection: { key: string; session?: { expires: number; promise: Promise<string> }; shares?: { sid: string; expires: number; promise: Promise<SynologyEntry[]> } };
function getConnection(config: SynologyConfig) {
  const key = JSON.stringify([config.baseUrl, config.username, config.password, config.verifySsl]);
  if (!connection || connection.key !== key) connection = { key };
  return connection;
}
async function withSynologySession<T>(config: SynologyConfig, operation: (sid: string) => Promise<T>): Promise<T> {
  const cache = getConnection(config);
  const sid = await getSynologySid(config);
  try { return await operation(sid); }
  catch (error) {
    if (!(error instanceof SynologyApiError) || ![106, 107, 119].includes(error.code)) throw error;
    if (cache.session && await cache.session.promise === sid) { cache.session = undefined; cache.shares = undefined; }
    return operation(await getSynologySid(config));
  }
}

async function synologyJsonRequest<T>(
  config: SynologyConfig,
  path: string,
  params: URLSearchParams,
  timeoutMs = SYNOLOGY_REQUEST_TIMEOUT_MS,
) {
  maybeAllowInsecureTls(config);
  const signal = AbortSignal.timeout(timeoutMs);
  let response: Response;
  let result: T & { success?: boolean; error?: unknown };
  try {
    response = await fetch(`${config.baseUrl}${path}?${params.toString()}`, { cache: "no-store", signal });
    result = await response.json();
  } catch (error) {
    if (params.get("api") === "SYNO.FileStation.List" && (signal.aborted || getErrorDetails(error).name === "TimeoutError")) {
      throw new SynologyListingTimeout("File Station listing timed out.");
    }
    throw error;
  }

  if (!response.ok || !result.success) {
    throw new SynologyApiError(Number((result.error as {code?: number})?.code ?? response.status));
  }

  return result;
}

async function loginSynology(config: SynologyConfig) {
  const params = new URLSearchParams({
    api: "SYNO.API.Auth",
    version: "6",
    method: "login",
    account: config.username,
    passwd: config.password,
    session: "FileStation",
    format: "sid",
  });
  const result = await synologyJsonRequest<SynologyAuthResponse>(config, "/webapi/auth.cgi", params);
  const sid = result.data?.sid;
  if (!sid) {
    throw new Error("Synology login succeeded but no session id was returned.");
  }
  return sid;
}

async function getSynologySid(config: SynologyConfig) {
  const cache = getConnection(config);
  if (!cache.session || cache.session.expires <= Date.now()) {
    const session = { expires: Date.now() + SESSION_TTL, promise: loginSynology(config) };
    cache.session = session;
    session.promise.catch(() => { if (cache.session === session) cache.session = undefined; });
  }
  return cache.session.promise;
}

function isImageName(name: string) {
  const extension = name.slice(name.lastIndexOf(".")).toLowerCase();
  return IMAGE_EXTENSIONS.has(extension);
}

export type SynologyFolderListing = {
  folder: string;
  parentFolder: string | null;
  folders: Array<{ name: string; path: string }>;
};

type SynologyEntry = NonNullable<NonNullable<SynologyListResponse["data"]>["files"]>[number];

async function fetchSynologyShares(config: SynologyConfig, sid: string) {
  const result = await synologyJsonRequest<{ data?: { shares?: SynologyEntry[] } }>(config, "/webapi/entry.cgi", new URLSearchParams({
    api: "SYNO.FileStation.List",
    version: "2",
    method: "list_share",
    additional: "real_path",
    _sid: sid,
  }));
  return result.data?.shares ?? [];
}

async function listSynologyShares(config: SynologyConfig, sid: string) {
  const cache = getConnection(config);
  if (!cache.shares || cache.shares.sid !== sid || cache.shares.expires <= Date.now()) {
    const shares = { sid, expires: Date.now() + SHARES_TTL, promise: fetchSynologyShares(config, sid) };
    cache.shares = shares;
    shares.promise.catch(() => { if (cache.shares === shares) cache.shares = undefined; });
  }
  return cache.shares.promise;
}

async function resolveFileStationPath(path: string, config: SynologyConfig, sid: string) {
  if (!/^\/volume\d+(?:\/|$)/.test(path)) {
    return { apiPath: path, toLocalPath: (value: string) => normalizeSynologyPath(value) };
  }
  const shares = await listSynologyShares(config, sid);
  const share = shares.find((entry) => entry.path && entry.additional?.real_path &&
    isAllowedSynologyPath(path, entry.additional.real_path));
  if (!share?.path || !share.additional?.real_path) {
    throw new SynologyConfigError("The NAS account cannot access this shared folder.");
  }
  const apiPrefix = normalizeSynologyPath(share.path);
  const realPrefix = normalizeSynologyPath(share.additional.real_path);
  return {
    apiPath: apiPrefix + path.slice(realPrefix.length),
    toLocalPath: (value: string) => {
      const normalized = normalizeSynologyPath(value);
      return isAllowedSynologyPath(normalized, apiPrefix)
        ? realPrefix + normalized.slice(apiPrefix.length)
        : normalized;
    },
  };
}

export async function listSynologyFolders(folderPath: string): Promise<SynologyFolderListing> {
  const config = getSynologyConfig();
  const folder = normalizeSynologyPath(folderPath || config.defaultFolder || config.allowedFolderPrefix || "/");
  if (!isAllowedSynologyPath(folder, config.allowedFolderPrefix)) {
    throw new SynologyConfigError("Requested Synology folder is outside the allowed folder prefix.");
  }
  const parent = posix.dirname(folder);
  const parentFolder = folder !== parent && isAllowedSynologyPath(parent, config.allowedFolderPrefix) ? parent : null;
  return withSynologySession(config, async (sid) => {
    let entries: SynologyEntry[];
    let toLocalPath: (path: string) => string;
    if (folder === "/" || /^\/volume\d+$/.test(folder)) {
      entries = await listSynologyShares(config, sid);
      toLocalPath = (path) => normalizeSynologyPath(path);
    } else {
      const resolved = await resolveFileStationPath(folder, config, sid);
      toLocalPath = resolved.toLocalPath;
      const listParams = new URLSearchParams({
        api: "SYNO.FileStation.List",
        version: "2",
        method: "list",
        folder_path: resolved.apiPath,
        filetype: "dir",
        sort_by: "name",
        sort_direction: "asc",
        _sid: sid,
      });
      const result = await synologyJsonRequest<SynologyListResponse>(
        config,
        "/webapi/entry.cgi",
        listParams,
        SYNOLOGY_LIST_TIMEOUT_MS,
      );
      entries = result.data?.files ?? [];
    }
    const folders = entries
      .filter((entry) => entry.isdir && entry.name && entry.path)
      .map((entry) => ({name: entry.name!, path: toLocalPath(/^\/volume\d+$/.test(folder) ? entry.additional?.real_path || entry.path! : entry.path!)}))
      .filter((entry) => posix.dirname(entry.path) === folder && isAllowedSynologyPath(entry.path, config.allowedFolderPrefix))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {folder, parentFolder, folders};
  });
}

export async function listSynologyImages(folderPath: string, limit = 300, offset = 0) {
  const config = getSynologyConfig();
  const folder = normalizeSynologyPath(folderPath || config.defaultFolder);
  if (!isAllowedSynologyPath(folder, config.allowedFolderPrefix)) {
    throw new SynologyConfigError("Requested Synology folder is outside the allowed folder prefix.");
  }

  return withSynologySession(config, async (sid) => {
    const resolved = await resolveFileStationPath(folder, config, sid);
    const params = new URLSearchParams({
      api: "SYNO.FileStation.List",
      version: "2",
      method: "list",
      folder_path: resolved.apiPath,
      filetype: "file",
      pattern: "*.jpg,*.jpeg,*.png,*.webp",
      offset: String(offset),
      limit: String(limit),
      additional: "size,time",
      sort_by: "name",
      sort_direction: "asc",
      _sid: sid,
  });
  const result = await synologyJsonRequest<SynologyListResponse>(
    config,
    "/webapi/entry.cgi",
    params,
    SYNOLOGY_LIST_TIMEOUT_MS,
  );
  const files = result.data?.files ?? [];

  const images: SynologyImage[] = files
    .filter((file) => file.name && file.path && isImageName(file.name) && isAllowedSynologyPath(resolved.toLocalPath(file.path), config.allowedFolderPrefix))
    .map((file) => ({
      name: file.name ?? "image",
      path: resolved.toLocalPath(file.path ?? ""),
      size: file.additional?.size ?? 0,
      lastModified: (file.additional?.time?.mtime ?? 0) * 1000,
      url: `/api/synology/image?path=${encodeURIComponent(resolved.toLocalPath(file.path ?? ""))}&v=${file.additional?.time?.mtime ?? 0}`,
      thumbnailUrl: `/api/synology/image?path=${encodeURIComponent(resolved.toLocalPath(file.path ?? ""))}&thumbnail=1&v=${file.additional?.time?.mtime ?? 0}`,
    }));
  const total = result.data?.total ?? offset + files.length;
  return { images, total, nextOffset: offset + files.length < total ? offset + files.length : null };
  });
}

export async function downloadSynologyImage(path: string, thumbnail = false) {
  const config = getSynologyConfig();
  const normalizedPath = normalizeSynologyPath(path);
  if (!isAllowedSynologyPath(normalizedPath, config.allowedFolderPrefix)) {
    throw new SynologyConfigError("Requested Synology image is outside the allowed folder prefix.");
  }

  return withSynologySession(config, async (sid) => {
    const resolved = await resolveFileStationPath(normalizedPath, config, sid);
    const params = new URLSearchParams({
      api: thumbnail ? "SYNO.FileStation.Thumb" : "SYNO.FileStation.Download",
      version: "2",
      method: thumbnail ? "get" : "download",
      path: JSON.stringify(thumbnail ? resolved.apiPath : [resolved.apiPath]),
      ...(thumbnail ? {size: "small"} : {mode: "open"}),
      _sid: sid,
  });
  maybeAllowInsecureTls(config);
  const response = await fetch(`${config.baseUrl}/webapi/entry.cgi?${params.toString()}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(SYNOLOGY_REQUEST_TIMEOUT_MS),
  });

  if (response.headers.get("Content-Type")?.includes("application/json")) {
    const result = await response.json();
    throw new SynologyApiError(Number(result.error?.code ?? response.status));
  }
  if (!response.ok || !response.body) throw new SynologyApiError(response.status);

  return response;
  });
}
