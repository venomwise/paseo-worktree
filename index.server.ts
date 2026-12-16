import type { PluginServerContext } from "@getpaseo/plugin/server";
import { worktreeSettings } from "./shared/intent.ts";
import {
  workspaceCreateBefore,
  worktreeCreateAfter,
  worktreeCreateBefore,
} from "./server/worktree.ts";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(worktreeSettings);
  const removeWorkspace = server.addHook("workspace.create.before", workspaceCreateBefore);
  const removeBefore = server.addHook("worktree.create.before", worktreeCreateBefore);
  const removeAfter = server.addHook("worktree.create.after", worktreeCreateAfter);
  return () => {
    removeAfter();
    removeBefore();
    removeWorkspace();
  };
}
