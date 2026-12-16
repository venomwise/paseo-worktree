import { execFile } from "node:child_process";

export interface GitResult {
  code: number;
  stdout: string;
  stderr: string;
}

export function git(
  cwd: string,
  args: string[],
  timeoutMs = 25_000,
): Promise<GitResult> {
  return new Promise((resolve) => {
    execFile(
      "git",
      args,
      { cwd, timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const code =
          error && typeof (error as NodeJS.ErrnoException & { code?: unknown }).code === "number"
            ? Number((error as { code: number }).code)
            : error
              ? 1
              : 0;
        resolve({ code, stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

export async function gitOrThrow(
  cwd: string,
  args: string[],
  label: string,
  timeoutMs?: number,
): Promise<string> {
  const result = await git(cwd, args, timeoutMs);
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout).trim();
    throw new Error(`Venom Worktree：${label}失败${detail ? `：${detail}` : ""}`);
  }
  return result.stdout;
}
