import { DEFAULT_FOLDER_TEMPLATE, isAbsolutePathLike } from "./naming.ts";

export const METADATA_KEY = "venom.worktree";

export interface WorktreeIntent {
  enabled: true;
  parentDirectory: string;
  newBranch: string;
  folderTemplate: string;
  fetchRemote: boolean;
}

export function parseIntent(value: unknown): WorktreeIntent | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.enabled !== true) return null;
  const parentDirectory = typeof raw.parentDirectory === "string" ? raw.parentDirectory.trim() : "";
  const newBranch = typeof raw.newBranch === "string" ? raw.newBranch.trim() : "";
  if (!parentDirectory || !isAbsolutePathLike(parentDirectory)) {
    throw new Error("Venom Worktree：请选择绝对路径的父目录");
  }
  // newBranch may be empty: Paseo picks the branch name and the server
  // derives the folder from the branch creation actually uses.
  return {
    enabled: true,
    parentDirectory,
    newBranch,
    folderTemplate:
      typeof raw.folderTemplate === "string" && raw.folderTemplate.trim()
        ? raw.folderTemplate.trim()
        : DEFAULT_FOLDER_TEMPLATE,
    fetchRemote: raw.fetchRemote !== false,
  };
}
