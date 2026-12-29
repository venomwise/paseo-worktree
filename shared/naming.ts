export const DEFAULT_FOLDER_TEMPLATE = "{branch}";
/** Pre-v0.3.2 default; stored settings carrying it are treated as unset. */
export const LEGACY_FOLDER_TEMPLATE = "{repo}.{branch}";

export function slugifyBranch(branch: string): string {
  return branch
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
}

export function sanitizeFolderName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error("生成的 worktree 文件夹名为空");
  }
  return cleaned;
}

export function folderNameFromTemplate(
  template: string,
  repoName: string,
  branch: string,
): string {
  const branchSlug = slugifyBranch(branch);
  if (!branchSlug) throw new Error("新分支名为空，无法生成文件夹名");
  const effective =
    !template || template === LEGACY_FOLDER_TEMPLATE ? DEFAULT_FOLDER_TEMPLATE : template;
  const rendered = effective
    .replaceAll("{repo}", repoName)
    .replaceAll("{branch}", branchSlug)
    .replaceAll("{branchSlug}", branchSlug);
  return sanitizeFolderName(rendered);
}

export function isAbsolutePathLike(value: string): boolean {
  const path = value.trim();
  return path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("\\\\");
}

export function joinPreview(parentDirectory: string, folderName: string): string {
  const parent = parentDirectory.trim().replace(/[\\/]+$/, "");
  if (!parent) return folderName;
  const separator = parent.includes("\\") || /^[A-Za-z]:/.test(parent) ? "\\" : "/";
  return `${parent}${separator}${folderName}`;
}

export function remoteFromBaseRef(baseRef: string, remotes: string[]): string | null {
  const ref = baseRef.trim();
  const remoteTracking = ref.match(/^refs\/remotes\/([^/]+)\//);
  if (remoteTracking) return remoteTracking[1];
  const sorted = [...remotes].sort((a, b) => b.length - a.length);
  for (const remote of sorted) {
    if (ref.startsWith(`${remote}/`)) return remote;
  }
  return null;
}

/** Parent of a Windows or POSIX path; null at a root. */
export function parentDirectoryOf(path: string): string | null {
  const trimmed = path.trim().replace(/[\\/]+$/, "");
  if (!trimmed) return null;
  const idx = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
  if (idx < 0) return null;
  if (idx === 0) return trimmed.slice(0, 1);
  const parent = trimmed.slice(0, idx);
  // "D:" alone is drive-relative; the drive root is "D:\".
  if (/^[A-Za-z]:$/.test(parent)) return `${parent}\\`;
  return parent;
}

/**
 * Host worktree slug: lowercase alphanumeric, hyphens and slashes only
 * (validateBranchSlug upstream). The folder name keeps its dot; the slug
 * is derived from the branch, not the folder.
 */
export function worktreeSlug(branch: string): string {
  const slug = branch
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-/]+|[-/]+$/g, "")
    .slice(0, 100)
    .replace(/[-/]+$/, "");
  if (!slug) throw new Error("新分支名无法生成有效的 worktree slug");
  return slug;
}

/** Conservative git branch-name check for UI validation. */
export function isValidBranchName(branch: string): boolean {
  const name = branch.trim();
  if (!name || name.length > 200) return false;
  if (/[\s~^:?*[\\]/.test(name)) return false;
  if (name.includes("..") || name.includes("@{") || name === "@") return false;
  if (name.startsWith("-") || name.startsWith("/") || name.endsWith("/") || name.endsWith(".")) return false;
  if (name.split("/").some((part) => !part || part.startsWith(".") || part.endsWith(".lock"))) return false;
  return true;
}

/** Comparison key for directory paths: case-insensitive, no trailing slash. */
export function directoryKey(path: string): string {
  return path.trim().replace(/[\\/]+$/, "").toLowerCase();
}
