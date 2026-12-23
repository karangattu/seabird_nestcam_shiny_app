const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron");
const { createSettingsHtml } = require("./settings-form.cjs");
const { initAutoUpdater } = require("./updater.cjs");
const {
  buildServerEnvironment,
  findAvailablePort,
  getDesktopLogPath,
  getDesktopSettingsValidationMessage,
  getServerDirectory,
  hasRequiredDesktopSettings,
  isAllowedAppNavigation,
  isAllowedPopoutWindow,
  isSafeExternalUrl,
  loadDesktopSettings,
  readEnvFile,
  rotateLogIfNeeded,
  saveDesktopSettings,
  waitForHttp,
} = require("./runtime.cjs");

let mainWindow;
let popoutWindow;
let serverProcess;
let serverUrl;
let currentDesktopSettings = {};
let activeSettingsModal;
let serverLogPath;
let appUpdater;
let isQuitting = false;
let hasAutoRestartedOnce = false;
const expectedServerStops = new WeakSet();
const recentServerLogLines = [];
const maxRecentServerLogLines = 80;

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.setName("Seabird NestCam Annotation");
  registerSettingsIpc();

  app.whenReady().then(async () => {
    serverLogPath = getDesktopLogPath(app.getPath("userData"));
    initializeServerLog();
    createWindow();
    appUpdater = initAutoUpdater({
      logger: {
        info: (msg) => appendServerLog("updater", msg),
        warn: (msg) => appendServerLog("updater", msg),
        error: (msg) => appendServerLog("updater", msg),
      },
      getMainWindow: () => mainWindow,
      onBeforeQuitAndInstall: async () => {
        await stopServer();
      },
    });
    createMenu();
    if (app.isPackaged) {
      setTimeout(() => {
        appUpdater.checkForUpdates({ manual: false });
      }, 5000);
    }
    currentDesktopSettings = await ensureDesktopSettings();
    if (!currentDesktopSettings) {
      return;
    }
    await startServer();
  });

  app.on("before-quit", async (event) => {
    if (isQuitting) {
      return;
    }
    if (serverProcess) {
      event.preventDefault();
      isQuitting = true;
      await stopServer();
      app.quit();
    }
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    icon: getWindowIconPath(),
    show: false,
    title: "Seabird NestCam Annotation",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (isAllowedPopoutWindow(details, serverUrl)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 1200,
          height: 860,
          minWidth: 480,
          minHeight: 360,
          autoHideMenuBar: true,
          resizable: true,
          movable: true,
          maximizable: true,
          fullscreenable: true,
          title: "Seabird NestCam — Image Viewer",
          icon: getWindowIconPath(),
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }

    if (isSafeExternalUrl(details.url)) {
      shell.openExternal(details.url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("did-create-window", (childWindow) => {
    if (popoutWindow && !popoutWindow.isDestroyed() && popoutWindow !== childWindow) {
      popoutWindow.close();
    }
    popoutWindow = childWindow;
    childWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    childWindow.webContents.on("will-navigate", (event, navigationUrl) => {
      if (!isAllowedAppNavigation(navigationUrl, serverUrl)) {
        event.preventDefault();
      }
    });
    childWindow.on("closed", () => {
      if (popoutWindow === childWindow) {
        popoutWindow = undefined;
      }
    });
  });

  mainWindow.on("closed", () => {
    if (popoutWindow && !popoutWindow.isDestroyed()) {
      popoutWindow.close();
    }
    popoutWindow = undefined;
  });

  mainWindow.webContents.on("will-navigate", (event, navigationUrl) => {
    if (navigationUrl.includes("action=retry-server") || navigationUrl.endsWith("#retry-server")) {
      event.preventDefault();
      retryServerStart();
      return;
    }

    if (navigationUrl.includes("action=open-log") || navigationUrl.endsWith("#open-log")) {
      event.preventDefault();
      openServerLog();
      return;
    }

    if (isAllowedAppNavigation(navigationUrl, serverUrl)) {
      return;
    }

    event.preventDefault();
    if (isSafeExternalUrl(navigationUrl)) {
      shell.openExternal(navigationUrl);
    }
  });

  showStatusPage("Starting local server", "The app is starting the bundled Next.js server.", { isLoading: true });
}

function getWindowIconPath() {
  const iconPath = path.join(__dirname, "resources", "icon.png");
  return fs.existsSync(iconPath) ? iconPath : undefined;
}

function createMenu() {
  const template = [
    ...(process.platform === "darwin"
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              {
                label: "Check for Updates...",
                click: () => appUpdater?.checkForUpdates({ manual: true }),
              },
              { type: "separator" },
              { label: "Stop Server and Quit", click: () => app.quit() },
            ],
          },
        ]
      : []),
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle" },
        { role: "delete" },
        { type: "separator" },
        { role: "selectAll" },
      ],
    },
    {
      label: "Server",
      submenu: [
        {
          label: "Settings...",
          click: () => openSettingsForRestart(),
        },
        { type: "separator" },
        {
          label: "Open App",
          click: () => {
            if (serverUrl && mainWindow) {
              mainWindow.loadURL(serverUrl);
            }
          },
        },
        {
          label: "Restart Server",
          click: async () => {
            if (!currentDesktopSettings || !hasRequiredDesktopSettings(currentDesktopSettings)) {
              return;
            }

            await stopServer();
            showStatusPage("Restarting local server", "Applying the desktop app settings.", { isLoading: true });
            await startServer();
          },
        },
        { type: "separator" },
        { label: "Open Server Log", click: () => openServerLog() },
        { label: "Open Logs Folder", click: () => openLogsFolder() },
        { type: "separator" },
        { label: "Stop Server and Quit", click: () => app.quit() },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
      ],
    },
    {
      label: "Help",
      submenu: [
        ...(process.platform !== "darwin"
          ? [
              {
                label: `About ${app.name}`,
                click: () => showAboutDialog(),
              },
              { type: "separator" },
            ]
          : []),
        {
          label: "Check for Updates...",
          click: () => appUpdater?.checkForUpdates({ manual: true }),
        },
        { type: "separator" },
        {
          label: "View Releases on GitHub",
          click: () => shell.openExternal("https://github.com/karangattu/seabird_nestcam_shiny_app/releases"),
        },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function showAboutDialog() {
  dialog.showMessageBox(mainWindow ?? null, {
    type: "info",
    title: `About ${app.name}`,
    message: `${app.name} v${app.getVersion()}`,
    detail: `Electron: ${process.versions.electron}\nNode: ${process.versions.node}\nChrome: ${process.versions.chrome}\nPlatform: ${process.platform} (${process.arch})`,
    buttons: ["OK"],
  });
}

async function ensureDesktopSettings() {
  const savedSettings = loadDesktopSettings(app.getPath("userData"));

  if (hasRequiredDesktopSettings(savedSettings)) {
    return savedSettings;
  }

  showStatusPage(
    "Settings required",
    "Enter your Synology storage settings to start the local app server.",
  );
  return openSettingsModal({ settings: savedSettings, canCancel: false });
}

async function openSettingsForRestart() {
  const nextSettings = await openSettingsModal({
    settings: currentDesktopSettings,
    canCancel: Boolean(currentDesktopSettings && hasRequiredDesktopSettings(currentDesktopSettings)),
  });

  if (!nextSettings) {
    return;
  }

  currentDesktopSettings = nextSettings;
  await stopServer();
  showStatusPage("Restarting local server", "Applying the desktop app settings.", { isLoading: true });
  await startServer();
}

async function retryServerStart() {
  if (!currentDesktopSettings || !hasRequiredDesktopSettings(currentDesktopSettings)) {
    return;
  }

  await stopServer();
  showStatusPage("Restarting local server", "Retrying the local app server start...", { isLoading: true });
  await startServer();
}

async function startServer() {
  try {
    const serverDirectory = getServerDirectory({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      cwd: process.cwd(),
    });
    const serverEntry = path.join(serverDirectory, "server.js");

    if (!fs.existsSync(serverEntry)) {
      throw new Error(`Could not find bundled server at ${serverEntry}`);
    }

    const port = await findAvailablePort(Number(process.env.SEABIRD_DESKTOP_PORT ?? 3210));
    serverUrl = `http://127.0.0.1:${port}`;

    const envValues = readEnvFile(path.join(serverDirectory, ".env"));
    const childEnv = buildServerEnvironment({
      baseEnv: process.env,
      envValues,
      desktopSettings: currentDesktopSettings,
      port,
    });

    appendServerLog("desktop", `Starting server from ${serverEntry}`);
    appendServerLog("desktop", `Server URL: ${serverUrl}`);
    appendServerLog("desktop", `Platform: ${process.platform} ${process.arch}`);

    const nodeModulesPath = path.join(serverDirectory, "node_modules");
    if (fs.existsSync(nodeModulesPath)) {
      try {
        const modules = fs.readdirSync(nodeModulesPath);
        appendServerLog("desktop", `Found node_modules: ${modules.join(", ")}`);
      } catch (err) {
        appendServerLog("desktop", `Could not read node_modules folder: ${err.message}`);
      }
    } else {
      appendServerLog("desktop", `WARNING: node_modules folder does not exist at ${nodeModulesPath}`);
    }

    const child = spawn(process.execPath, [serverEntry], {
      cwd: serverDirectory,
      env: { ...childEnv, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });

    serverProcess = child;
    child.stdout.on("data", (chunk) => appendServerLog("stdout", chunk));
    child.stderr.on("data", (chunk) => appendServerLog("stderr", chunk));
    child.once("error", (error) => appendServerLog("desktop", `Server process error: ${error.message}`));
    child.once("exit", async (code, signal) => {
      const expectedStop = expectedServerStops.has(child);
      appendServerLog(
        "desktop",
        `Server process exited with code ${code ?? "null"} and signal ${signal ?? "null"}${expectedStop ? " after an app-requested stop" : ""}.`,
      );

      if (serverProcess === child) {
        serverProcess = undefined;
      }

      if (!expectedStop && mainWindow && !mainWindow.isDestroyed()) {
        if (!hasAutoRestartedOnce) {
          hasAutoRestartedOnce = true;
          appendServerLog("desktop", "Server stopped unexpectedly. Attempting automatic one-time restart...");
          showStatusPage("Restarting local server", "The local server stopped unexpectedly. Attempting automatic restart...", { isLoading: true });
          await startServer();
          return;
        }

        showStatusPage(
          "Server stopped",
          "The local server stopped unexpectedly. Open the server log from the Server menu or retry starting the server.",
          {
            details: getRecentServerLogText(),
            logPath: serverLogPath,
            canRetry: true,
          },
        );
      }
    });

    await waitForHttp(serverUrl, 30000);
    hasAutoRestartedOnce = false;

    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(serverUrl);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    appendServerLog("desktop", `Could not start the app: ${message}`);
    showStatusPage("Could not start the app", message, {
      details: getRecentServerLogText(),
      logPath: serverLogPath,
      canRetry: true,
    });
    await dialog.showMessageBox({
      type: "error",
      title: "Could not start the app",
      message,
      detail: `Server log: ${serverLogPath}\n\nRecent log lines:\n${getRecentServerLogText()}`,
    });
  }
}

function openSettingsModal({ settings, canCancel }) {
  if (activeSettingsModal) {
    activeSettingsModal.window.focus();
    return activeSettingsModal.promise;
  }

  const settingsWindow = new BrowserWindow({
    width: 900,
    height: 840,
    minWidth: 720,
    minHeight: 620,
    parent: mainWindow,
    modal: Boolean(mainWindow),
    show: false,
    title: "App Settings",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "settings-preload.cjs"),
    },
  });

  let resolveModal;
  const promise = new Promise((resolve) => {
    resolveModal = resolve;
  });
  activeSettingsModal = { window: settingsWindow, canCancel, resolve: resolveModal, promise };

  settingsWindow.once("ready-to-show", () => {
    settingsWindow.show();
  });

  settingsWindow.webContents.on("context-menu", (event, params) => {
    const template = params.isEditable
      ? [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "pasteAndMatchStyle" },
          { role: "delete" },
          { type: "separator" },
          { role: "selectAll" },
        ]
      : [{ role: "copy" }, { role: "selectAll" }];

    Menu.buildFromTemplate(template).popup({ window: settingsWindow });
  });

  settingsWindow.on("closed", () => {
    if (activeSettingsModal?.window !== settingsWindow) {
      return;
    }

    const shouldQuit = !activeSettingsModal.canCancel;
    completeSettingsModal(null, { closeWindow: false });

    if (shouldQuit) {
      app.quit();
    }
  });

  const html = createSettingsHtml({ settings, canCancel });
  settingsWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

  return promise;
}

function registerSettingsIpc() {
  ipcMain.handle("desktop-settings:submit", async (event, payload) => {
    if (!activeSettingsModal || event.sender !== activeSettingsModal.window.webContents) {
      return { ok: false, message: "Settings window is not active." };
    }

    const settings = payload?.settings ?? {};
    const message = getDesktopSettingsValidationMessage(settings);
    if (message) {
      return { ok: false, message };
    }

    const nextSettings = payload?.saveSettings
      ? saveDesktopSettings(app.getPath("userData"), settings)
      : settings;

    setImmediate(() => completeSettingsModal(nextSettings));
    return { ok: true };
  });

  ipcMain.handle("desktop-settings:cancel", async (event) => {
    if (!activeSettingsModal || event.sender !== activeSettingsModal.window.webContents) {
      return { ok: false };
    }

    setImmediate(() => completeSettingsModal(null));
    return { ok: true };
  });
}

function completeSettingsModal(result, { closeWindow = true } = {}) {
  const modal = activeSettingsModal;
  if (!modal) {
    return;
  }

  activeSettingsModal = undefined;
  modal.resolve(result);

  if (closeWindow && !modal.window.isDestroyed()) {
    modal.window.close();
  }
}

function stopServer() {
  if (!serverProcess) {
    return Promise.resolve();
  }

  const processToStop = serverProcess;
  serverProcess = undefined;
  expectedServerStops.add(processToStop);

  return new Promise((resolve) => {
    let resolved = false;
    const cleanup = () => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timer);
        resolve();
      }
    };

    const timer = setTimeout(() => {
      if (!processToStop.killed) {
        try {
          processToStop.kill("SIGKILL");
        } catch {}
      }
      cleanup();
    }, 2000);
    timer.unref();

    processToStop.once("exit", cleanup);
    try {
      processToStop.kill();
    } catch {
      cleanup();
    }
  });
}

function showStatusPage(title, message, { details = "", logPath = "", canRetry = false, isLoading = false } = {}) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  const spinnerHtml = isLoading ? '<div class="spinner" aria-label="Loading"></div>' : "";
  const logPathHtml = logPath
    ? `<p class="log-path"><strong>Server log:</strong> <code>${escapeHtml(logPath)}</code></p>`
    : "";
  const detailsHtml = details ? `<pre>${escapeHtml(details)}</pre>` : "";
  const actionsHtml = canRetry
    ? `<div class="actions">
        <a class="btn btn-primary" href="#retry-server">Retry server start</a>
        <a class="btn btn-secondary" href="#open-log">Open server log</a>
      </div>`
    : "";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <style>
      :root {
        color-scheme: light dark;
        --surface-soft: #f4f7f6;
        --surface: #fff;
        --surface-strong: #e9f0ed;
        --ink: #172326;
        --muted: #5f6f73;
        --line: #d9e2df;
        --sea: #1f6f78;
        --btn-primary-bg: #1f6f78;
        --btn-primary-hover: #15545c;
        --shadow: 0 8px 28px rgba(23, 35, 38, 0.08);
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --surface-soft: #0c1316;
          --surface: #141f22;
          --surface-strong: #1c2b30;
          --ink: #e6eff1;
          --muted: #9cb0b5;
          --line: #28383d;
          --sea: #3ba3ae;
          --btn-primary-bg: #1d7580;
          --btn-primary-hover: #155b63;
          --shadow: 0 18px 42px rgba(0, 0, 0, 0.45);
        }
      }
      body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--surface-soft); color: var(--ink); }
      main { min-height: 100vh; display: grid; place-items: center; padding: 32px; box-sizing: border-box; }
      section { max-width: 560px; background: var(--surface); border: 1px solid var(--line); border-radius: 8px; padding: 28px; box-shadow: var(--shadow); }
      .spinner { width: 28px; height: 28px; border: 3px solid var(--line); border-top-color: var(--sea); border-radius: 50%; animation: spin 0.8s linear infinite; margin-bottom: 16px; }
      @keyframes spin { to { transform: rotate(360deg); } }
      h1 { margin: 0 0 12px; font-size: 22px; line-height: 1.2; }
      p { margin: 0; font-size: 15px; line-height: 1.5; }
      .log-path { margin-top: 14px; color: var(--muted); }
      code { word-break: break-all; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
      pre { margin: 18px 0 0; max-height: 320px; overflow: auto; white-space: pre-wrap; border: 1px solid var(--line); border-radius: 6px; background: var(--surface-soft); padding: 12px; color: var(--ink); font-size: 12px; line-height: 1.45; }
      .actions { margin-top: 20px; display: flex; gap: 12px; }
      .btn { display: inline-block; padding: 8px 16px; font-size: 14px; font-weight: 600; border-radius: 6px; text-decoration: none; cursor: pointer; text-align: center; }
      .btn-primary { background: var(--btn-primary-bg); color: #fff; border: 1px solid var(--btn-primary-bg); }
      .btn-primary:hover { background: var(--btn-primary-hover); border-color: var(--btn-primary-hover); }
      .btn-secondary { background: var(--surface); color: var(--ink); border: 1px solid var(--line); }
      .btn-secondary:hover { background: var(--surface-strong); }
    </style>
  </head>
  <body>
    <main>
      <section>
        ${spinnerHtml}
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(message)}</p>
        ${actionsHtml}
        ${logPathHtml}
        ${detailsHtml}
      </section>
    </main>
  </body>
</html>`;

  mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}

function initializeServerLog() {
  try {
    ensureServerLogFile();
    rotateLogIfNeeded(serverLogPath, { maxBytes: 2 * 1024 * 1024, maxBackups: 1 });
    fs.appendFileSync(
      serverLogPath,
      `\n[${new Date().toISOString()}] [desktop] App session started.\n`,
      "utf8",
    );
  } catch (error) {
    console.error("Could not initialize server log", error);
  }
}

function ensureServerLogFile() {
  fs.mkdirSync(path.dirname(serverLogPath), { recursive: true });

  if (!fs.existsSync(serverLogPath)) {
    fs.writeFileSync(serverLogPath, "", "utf8");
  }
}

function appendServerLog(source, chunk) {
  const text = Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const timestamp = new Date().toISOString();
  const formattedLines = lines
    .filter((line, index) => line.length > 0 || index < lines.length - 1)
    .map((line) => `[${timestamp}] [${source}] ${line}`);

  if (formattedLines.length === 0) {
    return;
  }

  for (const line of formattedLines) {
    recentServerLogLines.push(line);
  }

  while (recentServerLogLines.length > maxRecentServerLogLines) {
    recentServerLogLines.shift();
  }

  try {
    ensureServerLogFile();
    rotateLogIfNeeded(serverLogPath, { maxBytes: 2 * 1024 * 1024, maxBackups: 1 });
    fs.appendFileSync(serverLogPath, `${formattedLines.join("\n")}\n`, "utf8");
  } catch (error) {
    console.error("Could not write server log", error);
  }

  const consoleMethod = source === "stderr" ? console.error : console.log;
  consoleMethod(`[server:${source}] ${text}`);
}

function getRecentServerLogText() {
  return recentServerLogLines.length > 0 ? recentServerLogLines.join("\n") : "No server output has been captured yet.";
}

async function openServerLog() {
  try {
    ensureServerLogFile();
    const errorMessage = await shell.openPath(serverLogPath);
    if (errorMessage) {
      throw new Error(errorMessage);
    }
  } catch (error) {
    await dialog.showMessageBox({
      type: "error",
      title: "Could not open server log",
      message: error instanceof Error ? error.message : String(error),
      detail: serverLogPath,
    });
  }
}

async function openLogsFolder() {
  try {
    fs.mkdirSync(path.dirname(serverLogPath), { recursive: true });
    const errorMessage = await shell.openPath(path.dirname(serverLogPath));
    if (errorMessage) {
      throw new Error(errorMessage);
    }
  } catch (error) {
    await dialog.showMessageBox({
      type: "error",
      title: "Could not open logs folder",
      message: error instanceof Error ? error.message : String(error),
      detail: path.dirname(serverLogPath),
    });
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const replacements = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return replacements[character];
  });
}
