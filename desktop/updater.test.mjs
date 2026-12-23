import { beforeEach, describe, expect, test, vi } from "vitest";
import updaterModule from "./updater.cjs";

const { initAutoUpdater } = updaterModule;

describe("desktop updater", () => {
  let listeners;
  let mockAutoUpdater;
  let mockApp;
  let mockDialog;
  let mockShell;
  let mockElectron;

  beforeEach(() => {
    listeners = new Map();
    mockAutoUpdater = {
      autoDownload: true,
      autoInstallOnAppQuit: false,
      logger: null,
      on: vi.fn((event, handler) => {
        listeners.set(event, handler);
        return mockAutoUpdater;
      }),
      checkForUpdates: vi.fn().mockResolvedValue({}),
      downloadUpdate: vi.fn().mockResolvedValue([]),
      quitAndInstall: vi.fn(),
    };

    mockApp = {
      isPackaged: false,
      getVersion: vi.fn().mockReturnValue("0.2.12"),
    };

    mockDialog = {
      showMessageBox: vi.fn().mockResolvedValue({ response: 0 }),
    };

    mockShell = {
      openExternal: vi.fn(),
    };

    mockElectron = {
      app: mockApp,
      dialog: mockDialog,
      shell: mockShell,
    };
  });

  test("handles development mode without checking remote updates", () => {
    const logger = { info: vi.fn(), error: vi.fn() };
    const updater = initAutoUpdater({
      logger,
      electron: mockElectron,
      updaterInstance: mockAutoUpdater,
    });

    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("dev mode"));

    updater.checkForUpdates({ manual: true });
    expect(mockDialog.showMessageBox).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ title: "Development Mode" })
    );
    expect(mockAutoUpdater.checkForUpdates).not.toHaveBeenCalled();
  });

  test("initializes listeners and checks for updates when packaged", async () => {
    mockApp.isPackaged = true;
    const logger = { info: vi.fn(), error: vi.fn() };
    const onBeforeQuitAndInstall = vi.fn().mockResolvedValue(undefined);

    const updater = initAutoUpdater({
      logger,
      onBeforeQuitAndInstall,
      electron: mockElectron,
      updaterInstance: mockAutoUpdater,
    });

    expect(mockAutoUpdater.autoDownload).toBe(false);
    expect(mockAutoUpdater.on).toHaveBeenCalledWith("update-available", expect.any(Function));
    expect(mockAutoUpdater.on).toHaveBeenCalledWith("update-downloaded", expect.any(Function));

    updater.checkForUpdates({ manual: true });
    expect(mockAutoUpdater.checkForUpdates).toHaveBeenCalled();

    const onUpdateAvailable = listeners.get("update-available");
    mockDialog.showMessageBox.mockResolvedValueOnce({ response: 0 });
    await onUpdateAvailable({ version: "0.3.0", releaseNotes: "New features" });

    expect(mockAutoUpdater.downloadUpdate).toHaveBeenCalled();

    const onUpdateDownloaded = listeners.get("update-downloaded");
    mockDialog.showMessageBox.mockResolvedValueOnce({ response: 0 });
    await onUpdateDownloaded({ version: "0.3.0" });

    expect(onBeforeQuitAndInstall).toHaveBeenCalled();
    expect(mockAutoUpdater.quitAndInstall).toHaveBeenCalled();
  });

  test("shows no update message when manually checked and none available", () => {
    mockApp.isPackaged = true;
    const updater = initAutoUpdater({
      electron: mockElectron,
      updaterInstance: mockAutoUpdater,
    });
    updater.checkForUpdates({ manual: true });

    const onNotAvailable = listeners.get("update-not-available");
    onNotAvailable({ version: "0.2.12" });

    expect(mockDialog.showMessageBox).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ title: "No Updates Available" })
    );
  });

  test("configures release channels appropriately", () => {
    mockApp.isPackaged = true;
    initAutoUpdater({
      electron: mockElectron,
      updaterInstance: mockAutoUpdater,
      channel: "beta",
    });

    expect(mockAutoUpdater.channel).toBe("beta");
    expect(mockAutoUpdater.allowPrerelease).toBe(true);
  });

  test("resets state when user cancels download with Later", async () => {
    mockApp.isPackaged = true;
    const updater = initAutoUpdater({
      electron: mockElectron,
      updaterInstance: mockAutoUpdater,
    });
    updater.checkForUpdates({ manual: true });

    const onUpdateAvailable = listeners.get("update-available");
    mockDialog.showMessageBox.mockResolvedValueOnce({ response: 1 });
    await onUpdateAvailable({ version: "0.4.0" });

    expect(updater.getStatus()).toEqual({ isDownloading: false, isManualCheck: false });
  });

  test("updates taskbar progress and sends IPC during download", () => {
    mockApp.isPackaged = true;
    const mockWin = {
      isDestroyed: () => false,
      setProgressBar: vi.fn(),
      webContents: { send: vi.fn() },
    };

    initAutoUpdater({
      electron: mockElectron,
      updaterInstance: mockAutoUpdater,
      getMainWindow: () => mockWin,
    });

    const onProgress = listeners.get("download-progress");
    onProgress({ percent: 45.2, bytesPerSecond: 1000, transferred: 452, total: 1000 });

    expect(mockWin.setProgressBar).toHaveBeenCalledWith(expect.closeTo(0.452, 2));
    expect(mockWin.webContents.send).toHaveBeenCalledWith(
      "desktop-updater:progress",
      expect.objectContaining({ percent: 45.2 })
    );
  });

  test("clears progress bar and resets state on error", () => {
    mockApp.isPackaged = true;
    const mockWin = {
      isDestroyed: () => false,
      setProgressBar: vi.fn(),
    };

    const updater = initAutoUpdater({
      electron: mockElectron,
      updaterInstance: mockAutoUpdater,
      getMainWindow: () => mockWin,
    });
    updater.checkForUpdates({ manual: true });

    const onError = listeners.get("error");
    onError(new Error("Network failed"));

    expect(mockWin.setProgressBar).toHaveBeenCalledWith(-1);
    expect(mockDialog.showMessageBox).toHaveBeenCalledWith(
      mockWin,
      expect.objectContaining({ type: "error", title: "Update Check Failed" })
    );
    expect(updater.getStatus()).toEqual({ isDownloading: false, isManualCheck: false });
  });

  test("does not show error dialog on automatic background update check failures", () => {
    mockApp.isPackaged = true;
    const updater = initAutoUpdater({
      electron: mockElectron,
      updaterInstance: mockAutoUpdater,
    });
    updater.checkForUpdates({ manual: false });

    const onError = listeners.get("error");
    onError(new Error("Offline"));

    expect(mockDialog.showMessageBox).not.toHaveBeenCalled();
    expect(updater.getStatus()).toEqual({ isDownloading: false, isManualCheck: false });
  });

  test("clears progress bar and resets state when downloadUpdate rejects", async () => {
    mockApp.isPackaged = true;
    const mockWin = {
      isDestroyed: () => false,
      setProgressBar: vi.fn(),
      webContents: { send: vi.fn() },
    };
    mockAutoUpdater.downloadUpdate.mockRejectedValueOnce(new Error("Network timeout"));

    const updater = initAutoUpdater({
      electron: mockElectron,
      updaterInstance: mockAutoUpdater,
      getMainWindow: () => mockWin,
    });

    const onUpdateAvailable = listeners.get("update-available");
    await onUpdateAvailable({ version: "1.0.0" });

    expect(mockWin.setProgressBar).toHaveBeenCalledWith(-1);
    expect(updater.getStatus()).toEqual({ isDownloading: false, isManualCheck: false });
  });
});
