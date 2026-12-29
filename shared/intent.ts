import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { DEFAULT_FOLDER_TEMPLATE } from "./naming.ts";

export { METADATA_KEY, parseIntent, type WorktreeIntent } from "./intent-core.ts";

export const worktreeSettings = defineSettings({
  id: "worktree",
  scope: "host",
  version: 1,
  schema: z.object({
    parentDirectories: z.array(z.string()).default([]),
    folderTemplate: z.string().default(DEFAULT_FOLDER_TEMPLATE),
    fetchRemote: z.boolean().default(true),
    rememberParent: z.boolean().default(true),
    lastParentDirectory: z.string().nullable().default(null),
  }),
});
