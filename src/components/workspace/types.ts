import { cameraZone, projectTime } from "@/lib/capture-time";
import { ANNOTATION_COLUMNS, type AnnotationRecord } from "@/lib/annotation-data";

export type LocalImage = {
  id: string;
  name: string;
  url: string;
  size: number;
  file?: File;
  lastModified: number;
  source: "local" | "synology";
  path?: string;
  thumbnailUrl?: string;
};

export type AnnotationDraft = {
  cameraLocation: string;
  cameraUnit: string;
  retrievalDate: string;
  category: string;
  species: string;
  age: string;
  banded: string;
  behavior: string;
  quality: string;
  reviewerName: string;
  notes: string;
};

export type SyncStatus = "idle" | "syncing" | "success" | "error";

export type AnnotationSyncState = "pending" | "syncing" | "synced" | "error";

export type SessionAnnotation = AnnotationRecord & {
  id: string;
  syncState: AnnotationSyncState;
  hasSynced: boolean;
  revision: number;
  syncError?: string;
  // Local undo needs to distinguish manual Empty annotations from bulk sequences.
  fromNoActivity?: true;
};

export type PendingDelete = {
  id: string;
  startFilename: string;
  endFilename: string;
  reviewerName: string;
  oldData: Record<string, unknown>;
  syncState: "pending" | "error";
  syncError?: string;
};

export type SynologyListResponse = {
  configured: boolean;
  missing?: string[];
  defaultFolder?: string;
  total?: number;
  nextOffset?: number | null;
  images: Array<{
    name: string;
    path: string;
    size: number;
    lastModified: number;
    url: string;
    thumbnailUrl?: string;
  }>;
  message?: string;
  workarounds?: string[];
};

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

export type ThumbnailFilter = "all" | "unreviewed" | "marked";

export type ImageAdjustments = {
  brightness: number;
  contrast: number;
};

export type ImportProgress = {
  source: "local" | "synology";
  loaded: number;
  total: number;
  label: string;
};

export const DRAFT_STORAGE_KEY = "seabird-nestcam-draft-v1";
export const ANNOTATIONS_STORAGE_KEY = "seabird-nestcam-annotations-v1";
export const PENDING_DELETES_STORAGE_KEY = "seabird-nestcam-pending-deletes-v1";
export const MAX_SYNCED_SESSION_ROWS = 50;
export const THUMBNAIL_WINDOW_SIZE = 48;
export const LOCAL_IMPORT_CHUNK_THRESHOLD = 250;
export const LOCAL_IMPORT_CHUNK_SIZE = 500;
export const PREFERRED_CATEGORY_ORDER = ["seabird", "native_bird", "predator"];
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const val = char === "x" ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

export function annotationToDbRow(anno: SessionAnnotation) {
  return {
    id: anno.id,
    start_filename: anno["Start Filename"],
    end_filename: anno["End Filename"],
    camera_location: anno["Camera Location"],
    camera_unit: anno["Camera Unit"],
    retrieval_date: anno["Retrieval Date"],
    category: anno.Category,
    species: anno.Species,
    age: anno.Age,
    banded: anno.Banded,
    behavior: anno.Behavior,
    quality: anno.Quality || null,
    sequence_start_time: anno["Sequence Start Time"] || null,
    sequence_end_time: anno["Sequence End Time"] || null,
    is_single_image: anno["Is Single Image"],
    reviewer_name: anno["Reviewer Name"],
    notes: anno.Notes || null,
  };
}

export function pruneSyncedAnnotations(
  items: SessionAnnotation[],
  keepId?: string | null,
  maxSynced = MAX_SYNCED_SESSION_ROWS,
): SessionAnnotation[] {
  let syncedCount = 0;
  for (const item of items) {
    if (item.syncState === "synced" && item.id !== keepId) {
      syncedCount++;
    }
  }
  if (syncedCount <= maxSynced) {
    return items;
  }
  let toDrop = syncedCount - maxSynced;
  return items.filter((item) => {
    if (item.syncState !== "synced" || item.id === keepId || toDrop <= 0) {
      return true;
    }
    toDrop--;
    return false;
  });
}

export function todayInputValue() {
  return projectTime(Date.now(), cameraZone()).slice(0, 10);
}

export function createDefaultDraft(defaults?: Partial<AnnotationDraft>): AnnotationDraft {
  return {
    cameraLocation: "",
    cameraUnit: "",
    retrievalDate: todayInputValue(),
    category: "seabird",
    species: "",
    age: defaults?.age ?? "",
    banded: defaults?.banded ?? "no",
    behavior: "",
    quality: defaults?.quality ?? "",
    reviewerName: "",
    notes: "",
  };
}

export function normalizeDraft(raw: unknown): AnnotationDraft {
  const defaults = createDefaultDraft();
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Record<string, unknown>;
  const rawCategory = String(obj.category ?? obj.type ?? defaults.category);
  return {
    cameraLocation: String(obj.cameraLocation ?? obj.site ?? ""),
    cameraUnit: String(obj.cameraUnit ?? obj.camera ?? ""),
    retrievalDate: String(obj.retrievalDate ?? defaults.retrievalDate),
    category: rawCategory ? rawCategory.toLowerCase() : defaults.category,
    species: String(obj.species ?? ""),
    age: String(obj.age ?? defaults.age),
    banded: obj.banded === undefined ? defaults.banded : String(obj.banded ?? ""),
    behavior: String(obj.behavior ?? ""),
    quality: String(obj.quality ?? defaults.quality),
    reviewerName: String(obj.reviewerName ?? ""),
    notes: String(obj.notes ?? ""),
  };
}

export function normalizeAnnotationRecord(raw: unknown): SessionAnnotation | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const syncState = obj.syncState === "synced" ? "synced" : "pending";
  return {
    id: isValidUuid(obj.id) ? obj.id : createUuid(),
    ...(obj.fromNoActivity === true ? { fromNoActivity: true } : {}),
    syncState,
    hasSynced: typeof obj.hasSynced === "boolean" ? obj.hasSynced : syncState === "synced",
    revision: typeof obj.revision === "number" && obj.revision > 0 ? obj.revision : 1,
    ...(typeof obj.syncError === "string" && obj.syncError && syncState !== "synced" ? { syncError: obj.syncError } : {}),
    "Start Filename": String(obj["Start Filename"] ?? ""),
    "End Filename": String(obj["End Filename"] ?? ""),
    "Camera Location": String(obj["Camera Location"] ?? obj.Site ?? ""),
    "Camera Unit": String(obj["Camera Unit"] ?? obj.Camera ?? ""),
    "Retrieval Date": String(obj["Retrieval Date"] ?? ""),
    Category: String(obj.Category ?? obj.Type ?? ""),
    Species: String(obj.Species ?? ""),
    Age: String(obj.Age ?? ""),
    Banded: String(obj.Banded ?? ""),
    Behavior: String(obj.Behavior ?? ""),
    Quality: String(obj.Quality ?? ""),
    "Sequence Start Time": String(obj["Sequence Start Time"] ?? ""),
    "Sequence End Time": String(obj["Sequence End Time"] ?? ""),
    "Is Single Image": String(obj["Is Single Image"] ?? "false"),
    "Reviewer Name": String(obj["Reviewer Name"] ?? ""),
    Notes: String(obj.Notes ?? ""),
  };
}

export function readStoredDraft(defaults?: Partial<AnnotationDraft>): AnnotationDraft {
  if (typeof window === "undefined") return createDefaultDraft();
  try {
    const storedValue = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!storedValue) return createDefaultDraft(defaults);
    const stored = JSON.parse(storedValue);
    return normalizeDraft({ ...defaults, ...stored, banded: stored.banded || defaults?.banded || "no" });
  } catch {
    return createDefaultDraft();
  }
}

export function readStoredAnnotations(): SessionAnnotation[] {
  if (typeof window === "undefined") return [];
  try {
    const storedValue = window.localStorage.getItem(ANNOTATIONS_STORAGE_KEY);
    if (!storedValue) return [];
    const parsed = JSON.parse(storedValue);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeAnnotationRecord)
      .filter((item): item is SessionAnnotation => item !== null);
  } catch {
    return [];
  }
}

export function readPendingDeletes(): PendingDelete[] {
  if (typeof window === "undefined") return [];
  try {
    const storedValue = window.localStorage.getItem(PENDING_DELETES_STORAGE_KEY);
    if (!storedValue) return [];
    const parsed = JSON.parse(storedValue);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && isValidUuid((item as Record<string, unknown>).id)))
      .map((item) => ({
        id: String(item.id),
        startFilename: String(item.startFilename ?? ""),
        endFilename: String(item.endFilename ?? ""),
        reviewerName: String(item.reviewerName ?? ""),
        oldData: item.oldData && typeof item.oldData === "object" ? (item.oldData as Record<string, unknown>) : {},
        syncState: "pending" as const,
      }));
  } catch {
    return [];
  }
}

export function writeStoredJson(key: string, value: unknown) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function isImageFile(file: File) {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name);
}

export function isTypingTarget(target: EventTarget | null) {
  if (!target || typeof target !== "object") return false;
  const element = target as { nodeType?: number; isContentEditable?: boolean; tagName?: string };
  return (
    element.nodeType === 1 &&
    (Boolean(element.isContentEditable) || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName ?? ""))
  );
}

function csvEscape(value: string) {
  if (!/[",\r\n]/.test(value)) {
    return value;
  }

  return `"${value.replace(/"/g, '""')}"`;
}

export function makeCsv(records: AnnotationRecord[]) {
  const header = ANNOTATION_COLUMNS.join(",");
  const rows = records.map((record) =>
    ANNOTATION_COLUMNS.map((column) => csvEscape(record[column] ?? "")).join(","),
  );
  return [header, ...rows].join("\n");
}

export function compactFileName(fileName: string, maxLength = 36) {
  if (fileName.length <= maxLength) {
    return fileName;
  }

  const extensionIndex = fileName.lastIndexOf(".");
  const extension = extensionIndex > 0 ? fileName.slice(extensionIndex) : "";
  const baseName = extensionIndex > 0 ? fileName.slice(0, extensionIndex) : fileName;
  const availableLength = Math.max(0, maxLength - extension.length - 3);
  return `${baseName.slice(0, availableLength)}...${extension}`;
}

export function getMissingFields(draft: AnnotationDraft) {
  const requiredFields: Array<[string, string]> = [
    ["Camera Location", draft.cameraLocation],
    ["Camera Unit", draft.cameraUnit],
    ["Retrieval Date", draft.retrievalDate],
    ["Reviewer Name", draft.reviewerName],
  ];

  const quality = draft.quality.trim();
  if (draft.category !== "empty" && (!quality || quality === "good_placement")) {
    requiredFields.push(["Species", draft.species], ["Behavior", draft.behavior]);
  }

  return requiredFields
    .filter(([, fieldValue]) => !fieldValue.trim())
    .map(([fieldName]) => fieldName);
}

export function recordToDraft(record: AnnotationRecord): AnnotationDraft {
  return {
    cameraLocation: record["Camera Location"],
    cameraUnit: record["Camera Unit"],
    retrievalDate: record["Retrieval Date"],
    category: record.Category && record.Category !== "quality" ? record.Category : "seabird",
    species: record.Species,
    age: record.Age,
    banded: record.Banded,
    behavior: record.Behavior,
    quality: record.Quality,
    reviewerName: record["Reviewer Name"],
    notes: record.Notes,
  };
}
