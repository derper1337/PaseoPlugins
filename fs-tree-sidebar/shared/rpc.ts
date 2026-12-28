import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const FsEntrySchema = z.object({
  /** Base name of the entry. */
  name: z.string(),
  /** Absolute path on the host. */
  path: z.string(),
  kind: z.enum(["directory", "file"]),
});

export const ListDirOutputSchema = z.object({
  /** The directory actually listed: the input with `~` expanded, `.` and `..` resolved away. */
  path: z.string(),
  entries: z.array(FsEntrySchema),
  /** True when the directory holds more entries than the server is willing to return. */
  truncated: z.boolean(),
  /** Set instead of throwing when the directory could not be read (ENOENT, EACCES, …). */
  error: z.string().nullable(),
});

/** Lists one directory of the host file system. Paths may be absolute or `~/`-relative. */
export const listDirRpc = defineRpc({
  name: "fs.list",
  input: z.object({ path: z.string().min(1) }),
  output: ListDirOutputSchema,
});

/** Well-known starting points: the host home directory and `~/projects` when it exists. */
export const fsRootsRpc = defineRpc({
  name: "fs.roots",
  input: z.object({}),
  output: z.object({
    home: z.string(),
    /** `~/projects` when that directory exists, else null. */
    projects: z.string().nullable(),
    hostname: z.string(),
  }),
});

export type FsEntry = z.infer<typeof FsEntrySchema>;
export type ListDirOutput = z.infer<typeof ListDirOutputSchema>;
