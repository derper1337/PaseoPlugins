import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** Bumped on every user-visible iteration so the loaded bundle can be identified in the app. */
export const BUILD = "v35";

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

/**
 * Layout document. Every field has a default so `{}` parses, and `migrate` upgrades older
 * stored shapes in place: earlier builds stored `sorting` as a single mode, and fields were
 * added over time without a version bump. Without the migration such a document reads as
 * `invalid`, which used to surface as "dividers disappeared" with a reset as the only way out.
 */
export const layout = defineSettings({
  id: "layout",
  scope: "device",
  version: 2,
  schema: z.object({
    sections: z.array(sectionSchema).default([]),
    /** Collapsed group keys: section ids plus UNSORTED_KEY. */
    collapsed: z.array(z.string()).default([]),
    /** Manual session order as workspace keys; sessions absent from it keep name order after these. */
    order: z.array(z.string()).default([]),
    /** Project keys whose session list is collapsed. */
    collapsedProjects: z.array(z.string()).default([]),
    /** Per-project session order: "manual" honours drags, "name" and "last" sort. Absent = manual. */
    sorting: z.record(z.string(), z.enum(["manual", "name", "last"])).default({}),
    /** Manual project order as "container|project" keys; projects absent keep display order. */
    projectOrder: z.array(z.string()).default([]),
    /** Project keys hidden from the sidebar; restorable from the manage screen. */
    hiddenProjects: z.array(z.string()).default([]),
  }),
  migrate(values, fromVersion) {
    const raw = (values ?? {}) as Record<string, unknown>;
    const next: Record<string, unknown> = { ...raw };
    // Fields added after v2 ship with defaults; strip a malformed hiddenProjects so it cannot
    // make the whole document invalid (that used to surface as "dividers disappeared").
    if (next.hiddenProjects !== undefined && !Array.isArray(next.hiddenProjects)) delete next.hiddenProjects;
    if (fromVersion < 2) {
      // v1 stored either no sorting or a single mode string; both mean "manual for every project".
      if (typeof next.sorting === "string") {
        if (next.sorting !== "manual") next.sorting = { __all: next.sorting };
        else delete next.sorting;
      } else if (next.sorting == null) {
        delete next.sorting;
      }
    }
    return next;
  },
});

export type Section = z.output<typeof sectionSchema>;
export type LayoutValues = z.output<typeof layout.schema>;
export type Sorting = LayoutValues["sorting"][string];
