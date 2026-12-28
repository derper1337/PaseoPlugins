import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** Bumped on every user-visible iteration so the loaded bundle can be identified in the app. */
export const BUILD = "v26";

/** Workspace metadata key that stores the assigned section id ("null" removes it). */
export const SECTION_METADATA_KEY = "workspaceSection";

/** Settings key of the synthetic always-last "Unsorted" group. */
export const UNSORTED_KEY = "__unsorted";

export const sectionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  /** Optional Lucide icon name; unknown names render nothing. */
  icon: z.string().min(1).optional(),
});

export const layout = defineSettings({
  id: "layout",
  scope: "device",
  version: 1,
  schema: z.object({
    sections: z.array(sectionSchema).default([]),
    /** Collapsed group keys: section ids plus UNSORTED_KEY. */
    collapsed: z.array(z.string()).default([]),
    /** Manual session order as workspace keys; sessions absent from it keep name order after these. */
    order: z.array(z.string()).default([]),
  }),
});

export type Section = z.output<typeof sectionSchema>;
export type LayoutValues = z.output<typeof layout.schema>;
