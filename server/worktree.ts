import { existsSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { METADATA_KEY, parseIntent, type WorktreeIntent } from "../shared/intent-core.ts";
import { folderNameFromTemplate, remoteFromBaseRef, worktreeSlug } from "../shared/naming.ts";
import { git, gitOrThrow } from "./git.ts";

interface PendingIntent {
  intent: WorktreeIntent;
  createdAt: number;
}

interface AppliedIntent {
  path: string;
  branch: string;
  createdAt: number;
}

const pending: PendingIntent[] = [];
const applied: AppliedIntent[] = [];
const TTL_MS = 10 * 60 * 1000;

function prune() {
  const cutoff = Date.now() - TTL_MS;
  for (let i = pending.length - 1; i >= 0; i -= 1) {
    if (pending[i].createdAt < cutoff) pending.splice(i, 1);
  }
  for (let i = applied.length - 1; i >= 0; i -= 1) {
    if (applied[i].createdAt < cutoff) applied.splice(i, 1);
  }
}

export async function workspaceCreateBefore({ request }: { request: any }) {
  const intent = parseIntent(request?.metadata?.[METADATA_KEY]);
  if (!intent) return request;
  // Local directory, existing worktree and checkout flows ignore the
  // intent instead of being blocked by a stale specified directory.
  if (request?.source?.kind !== "worktree") return request;
  const action = request?.source?.action;
  if (action && action !== "branch-off") return request;
  prune();
  pending.push({ intent, createdAt: Date.now() });
  return request;
}

function takePending(branch: string): WorktreeIntent | null {
  prune();
  const exact = pending.findIndex(
    (item) => item.intent.newBranch !== "" && item.intent.newBranch === branch,
  );
  const auto = pending.findIndex((item) => item.intent.newBranch === "");
  const index = exact >= 0 ? exact : auto >= 0 ? auto : pending.length === 1 ? 0 : -1;
  if (index < 0) return null;
  return pending.splice(index, 1)[0].intent;
}

export async function worktreeCreateBefore({ request }: { request: any }) {
  // A checkout must not consume a pending branch-off intent.
  if (request.kind !== "branch-off") return undefined;
  const intent = takePending(String(request?.branch ?? ""));
  if (!intent) return undefined;

  const repoRoot = String(request.repoRoot || request.sourceCheckout);
  const sourceCheckout = String(request.sourceCheckout || repoRoot);
  const parent = resolve(intent.parentDirectory);
  if (!existsSync(parent) || !statSync(parent).isDirectory()) {
    throw new Error(`Venom Worktree：父目录不存在或不是目录：${parent}`);
  }

  const branch = intent.newBranch || String(request.branch ?? "").trim();
  if (!branch) {
    throw new Error("Venom Worktree：没有新分支名（插件和 Paseo 都未提供）");
  }
  const folder = folderNameFromTemplate(intent.folderTemplate, basename(sourceCheckout), branch);
  const targetPath = join(parent, folder);
  if (existsSync(targetPath)) {
    throw new Error(`Venom Worktree：目标目录已存在：${targetPath}`);
  }

  await gitOrThrow(repoRoot, ["check-ref-format", "--branch", branch], "新分支名校验");
  const existingBranch = await git(repoRoot, [
    "show-ref",
    "--verify",
    "--quiet",
    `refs/heads/${branch}`,
  ]);
  if (existingBranch.code === 0) {
    throw new Error(`Venom Worktree：分支已存在，不会重置它：${branch}`);
  }

  const baseRef = String(request.baseRef ?? "");
  if (!baseRef) throw new Error("Venom Worktree：没有选择源分支");
  if (intent.fetchRemote) {
    const remotes = (await gitOrThrow(repoRoot, ["remote"], "读取远程仓库"))
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    const remote = remoteFromBaseRef(baseRef, remotes);
    if (remote) {
      await gitOrThrow(repoRoot, ["fetch", remote], `fetch ${remote}`, 25_000);
    }
  }
  await gitOrThrow(
    repoRoot,
    ["rev-parse", "--verify", "--quiet", `${baseRef}^{commit}`],
    "源分支校验",
  );

  applied.push({ path: targetPath, branch, createdAt: Date.now() });
  return {
    ...request,
    kind: "branch-off",
    branch,
    baseRef,
    slug: worktreeSlug(branch),
    path: targetPath,
  };
}

async function upstreamValue(cwd: string, branch: string, key: "remote" | "merge") {
  const result = await git(cwd, ["config", "--get", `branch.${branch}.${key}`]);
  return result.code === 0 ? result.stdout.trim() : "";
}

export async function worktreeCreateAfter({ worktree }: { worktree: any }) {
  prune();
  const norm = (value: unknown) =>
    String(value ?? "").replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
  const index = applied.findIndex(
    (item) => norm(item.path) === norm(worktree.path) && item.branch === worktree.branch,
  );
  if (index < 0) return;
  applied.splice(index, 1);

  const branch = String(worktree.branch);
  const remote = await upstreamValue(worktree.path, branch, "remote");
  const merge = await upstreamValue(worktree.path, branch, "merge");
  if (remote || merge) {
    await gitOrThrow(worktree.path, ["branch", "--unset-upstream", branch], "取消新分支 upstream");
  }
  const remoteAfter = await upstreamValue(worktree.path, branch, "remote");
  const mergeAfter = await upstreamValue(worktree.path, branch, "merge");
  if (remoteAfter || mergeAfter) {
    throw new Error(`Venom Worktree：新分支仍有 upstream，已中止创建：${branch}`);
  }

  const list = await gitOrThrow(worktree.path, ["worktree", "list", "--porcelain"], "worktree 注册校验");
  const normalized = list.replaceAll("\\", "/");
  const expectedPath = String(worktree.path).replaceAll("\\", "/");
  if (!normalized.includes(`worktree ${expectedPath}`) || !normalized.includes(`branch refs/heads/${branch}`)) {
    throw new Error("Venom Worktree：worktree 注册校验失败，已中止创建");
  }
}
