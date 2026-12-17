import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** List subdirectories of a path on the daemon. Empty path = roots/drives. */
export const listDirectoriesRpc = defineRpc({
  name: "venom-worktree.list-directories",
  input: z.object({ path: z.string().default("") }),
  output: z.object({
    path: z.string(),
    parent: z.string().nullable(),
    entries: z.array(z.object({ name: z.string(), path: z.string() })),
    error: z.string().optional(),
  }),
});

/** Open the OS folder dialog on the daemon machine, when it has one. */
export const pickDirectoryNativeRpc = defineRpc({
  name: "venom-worktree.pick-directory-native",
  input: z.object({ initialPath: z.string().default("") }),
  output: z.object({
    status: z.enum(["selected", "cancelled", "unsupported", "error"]),
    path: z.string().nullable(),
    message: z.string().optional(),
  }),
});
