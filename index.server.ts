import type { PluginServerContext } from "@getpaseo/plugin/server";
import { worktreeSettings } from "./shared/intent.ts";
import { listDirectoriesRpc, pickDirectoryNativeRpc } from "./shared/rpc.ts";
import { listDirectories, pickDirectoryNative } from "./server/directories.ts";
import {
  workspaceCreateBefore,
  worktreeCreateAfter,
  worktreeCreateBefore,
} from "./server/worktree.ts";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(worktreeSettings);
  server.handle(listDirectoriesRpc, async (input) => listDirectories(input.path));
  server.handle(pickDirectoryNativeRpc, async (input) => pickDirectoryNative(input.initialPath));
  const removeWorkspace = server.addHook("workspace.create.before", workspaceCreateBefore);
  const removeBefore = server.addHook("worktree.create.before", worktreeCreateBefore);
  const removeAfter = server.addHook("worktree.create.after", worktreeCreateAfter);
  return () => {
    removeAfter();
    removeBefore();
    removeWorkspace();
  };
}
