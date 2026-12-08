export const APP_USER_MODEL_ID = "MathStudyLog.Desktop";

function normalizeWindowsPath(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (/^[A-Za-z]:[\\/]+$/u.test(text)) return `${text.slice(0, 2)}\\`;
  return text.replace(/[\\/]+$/u, "");
}

function quoteWindowsArgument(value) {
  const cleaned = normalizeWindowsPath(value).replaceAll('"', "");
  const safe = cleaned.replace(/\\+$/u, (slashes) => slashes + slashes);
  return `"${safe}"`;
}

/**
 * Builds Windows taskbar button metadata (`BrowserWindow#setAppDetails`) so
 * pinning an unpackaged Electron launch remembers the app directory, icon, and
 * display name instead of pinning bare `electron.exe`.
 */
export function buildTaskbarAppDetails({
  isPackaged = false,
  execPath,
  appPath,
  iconPath,
  appId = APP_USER_MODEL_ID,
  displayName,
}) {
  const normalizedExec = normalizeWindowsPath(execPath);
  const normalizedApp = normalizeWindowsPath(appPath);
  const normalizedIcon = normalizeWindowsPath(iconPath);
  const normalizedId = String(appId ?? "").trim();
  const normalizedName = String(displayName ?? "").trim();
  if (!normalizedExec || !normalizedId || !normalizedName) return null;
  if (!isPackaged && !normalizedApp) return null;

  const relaunchCommand = isPackaged
    ? quoteWindowsArgument(normalizedExec)
    : `${quoteWindowsArgument(normalizedExec)} ${quoteWindowsArgument(normalizedApp)}`;

  const details = {
    appId: normalizedId,
    relaunchCommand,
    relaunchDisplayName: normalizedName,
  };
  if (normalizedIcon) {
    details.appIconPath = normalizedIcon;
    details.appIconIndex = 0;
  }
  return Object.freeze(details);
}

export function applyTaskbarAppDetails(window, options, { platform = process.platform } = {}) {
  if (platform !== "win32" || typeof window?.setAppDetails !== "function") return null;
  const details = buildTaskbarAppDetails(options);
  if (!details) return null;
  window.setAppDetails(details);
  return details;
}
