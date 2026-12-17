import { execFile } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, parse } from "node:path";

const MAX_ENTRIES = 500;

export interface DirectoryListing {
  path: string;
  parent: string | null;
  entries: { name: string; path: string }[];
  error?: string;
}

/** Subdirectories of `path` on the daemon; empty path lists roots/drives. */
export function listDirectories(path: string, platform: string = process.platform): DirectoryListing {
  const target = path.trim();
  if (!target) {
    if (platform === "win32") {
      const drives: { name: string; path: string }[] = [];
      for (let code = 65; code <= 90; code += 1) {
        const drive = `${String.fromCharCode(code)}:\\`;
        if (existsSync(drive)) drives.push({ name: drive, path: drive });
      }
      return { path: "", parent: null, entries: drives };
    }
    return listDirectories(homedir(), platform);
  }
  try {
    if (!statSync(target).isDirectory()) {
      return { path: target, parent: dirname(target), entries: [], error: "不是目录" };
    }
    const entries = readdirSync(target, { withFileTypes: true })
      .filter((entry) => {
        if (entry.isDirectory()) return true;
        // Junctions/symlinks to directories report as links, not directories.
        if (!entry.isSymbolicLink()) return false;
        try {
          return statSync(join(target, entry.name)).isDirectory();
        } catch {
          return false;
        }
      })
      .map((entry) => ({ name: entry.name, path: join(target, entry.name) }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, MAX_ENTRIES);
    const root = parse(target).root;
    const parent = target === root ? (platform === "win32" ? "" : null) : dirname(target);
    return { path: target, parent, entries };
  } catch (error) {
    return {
      path: target,
      parent: dirname(target),
      entries: [],
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export interface NativePickResult {
  status: "selected" | "cancelled" | "unsupported" | "error";
  path: string | null;
  message?: string;
}

function run(command: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: timeoutMs, windowsHide: false }, (error, stdout) => {
      if (error) reject(error);
      else resolve(stdout.trim());
    });
  });
}

/**
 * PowerShell script for the Windows folder dialog. The dialog is owned by
 * a TopMost form: without an owner, a dialog spawned by the daemon process
 * can open behind the Paseo window and look like nothing happened.
 */
export function windowsPickScript(initialPath: string): string {
  const initial = initialPath.replace(/'/g, "''");
  return [
    "Add-Type -AssemblyName System.Windows.Forms",
    "$owner = New-Object System.Windows.Forms.Form",
    "$owner.TopMost = $true",
    "$owner.ShowInTaskbar = $false",
    "$dialog = New-Object System.Windows.Forms.FolderBrowserDialog",
    "$dialog.Description = '选择 worktree 父目录'",
    initial ? `$dialog.SelectedPath = '${initial}'` : "",
    "if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { $dialog.SelectedPath }",
    "$owner.Dispose()",
  ]
    .filter(Boolean)
    .join("; ");
}

/**
 * OS folder dialog on the daemon machine. The dialog appears on that
 * machine's screen, so a remote client may not see it; callers fall back
 * to the in-app browser on unsupported/error/timeout.
 */
export async function pickDirectoryNative(
  initialPath: string,
  platform: string = process.platform,
): Promise<NativePickResult> {
  try {
    if (platform === "win32") {
      const out = await run(
        "powershell.exe",
        ["-STA", "-NoProfile", "-Command", windowsPickScript(initialPath)],
        120_000,
      );
      return out ? { status: "selected", path: out } : { status: "cancelled", path: null };
    }
    if (platform === "darwin") {
      const out = await run(
        "osascript",
        ["-e", 'POSIX path of (choose folder with prompt "选择 worktree 父目录")'],
        120_000,
      );
      return out
        ? { status: "selected", path: out.replace(/\/$/, "") }
        : { status: "cancelled", path: null };
    }
    return { status: "unsupported", path: null, message: `平台 ${platform} 无原生目录对话框` };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // osascript exits non-zero when the user cancels.
    if (platform === "darwin" && /User canceled|-128/.test(message)) {
      return { status: "cancelled", path: null };
    }
    return { status: "error", path: null, message };
  }
}
