import type { PluginClientContext } from "@getpaseo/plugin/client";
import { VenomWorktreeField } from "./client/new-workspace.tsx";

export default function contribute(client: PluginClientContext) {
  const remove = client.addNewWorkspaceItem({
    id: "venom-worktree",
    Component: VenomWorktreeField,
  });
  return () => remove();
}
