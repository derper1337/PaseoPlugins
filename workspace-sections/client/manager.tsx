import { useCallback, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";
import {
  usePaseo,
  useProject,
  useProjects,
  useSettings,
  useWorkspace,
  useWorkspaces,
  type PluginScreenProps,
  type ProjectRef,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import {
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import { SECTION_METADATA_KEY, UNSORTED_KEY, type LayoutValues, type Section, layout } from "../shared/layout";

function newId(): string {
  return `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function SectionEditor({
  section,
  theme,
  onSave,
  onMove,
  onDelete,
  first,
  last,
}: {
  section: Section;
  theme: PluginScreenProps["theme"];
  onSave: (next: Section) => void;
  onMove: (direction: -1 | 1) => void;
  onDelete: () => void;
  first: boolean;
  last: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(section.title);
  const [icon, setIcon] = useState(section.icon ?? "");
  const commit = useCallback(() => {
    const trimmed = title.trim();
    if (!trimmed) return;
    onSave({ ...section, title: trimmed, icon: icon.trim() ? icon.trim() : undefined });
    setEditing(false);
  }, [icon, onSave, section, title]);
  const hintStyle = useMemo(
    () => ({ color: theme.colors.foregroundMuted, fontSize: 12 }),
    [theme],
  );
  if (!editing) {
    return (
      <SettingsRow
        label={section.title}
        hint={section.icon ? `Icon: ${section.icon}` : "No icon"}
        error={undefined}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
          <Pressable accessibilityRole="button" onPress={() => setEditing(true)}>
            <Text style={hintStyle}>Edit</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={first} onPress={() => onMove(-1)}>
            <Text style={[hintStyle, first ? { opacity: 0.4 } : null]}>Up</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={last} onPress={() => onMove(1)}>
            <Text style={[hintStyle, last ? { opacity: 0.4 } : null]}>Down</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onDelete}>
            <Text style={[hintStyle, { color: theme.colors.statusDanger }]}>Delete</Text>
          </Pressable>
        </View>
      </SettingsRow>
    );
  }
  return (
    <SettingsCard>
      <SettingsInput
        label="Title"
        initialValue={section.title}
        onChangeText={setTitle}
        placeholder="Section name"
      />
      <SettingsInput
        label="Icon (Lucide name, optional)"
        initialValue={section.icon ?? ""}
        onChangeText={setIcon}
        placeholder="Folder, Rocket, Wrench…"
      />
      <SettingsRow label="Done editing" error={undefined}>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <Pressable accessibilityRole="button" onPress={commit}>
            <Text style={{ color: theme.colors.accent, fontSize: 12 }}>Save</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setEditing(false)}>
            <Text style={hintStyle}>Cancel</Text>
          </Pressable>
        </View>
      </SettingsRow>
    </SettingsCard>
  );
}

function ProjectVisibilityRow({
  reference,
  hidden,
  onChange,
}: {
  reference: ProjectRef;
  hidden: boolean;
  onChange(hidden: boolean): void;
}) {
  const project = useProject(reference);
  return (
    <SettingsSwitch
      label={project?.displayName ?? reference.id}
      hint={hidden ? "Hidden in the sidebar" : undefined}
      value={!hidden}
      onValueChange={(value) => onChange(!value)}
    />
  );
}

function AssignRow({
  reference,
  options,
  pending,
  onPick,
}: {
  reference: WorkspaceRef;
  options: readonly { label: string; value: string }[];
  pending: boolean;
  onPick: (to: string) => void;
}) {
  const workspace = useWorkspace(reference);
  const assigned = useMemo(() => {
    const value = workspace ? String(workspace.metadata[SECTION_METADATA_KEY] ?? "") : "";
    return value || UNSORTED_KEY;
  }, [workspace]);
  return (
    <SettingsSelect
      label={workspace ? workspace.title ?? workspace.name : reference.id}
      value={assigned}
      options={[...options]}
      disabled={pending}
      onValueChange={onPick}
    />
  );
}

export function SectionsManagerScreen(view: PluginScreenProps) {
  const paseo = usePaseo();
  const settings = useSettings(layout);
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState("");

  const references = useWorkspaces({ orderBy: "name" });
  const projects = useProjects({ orderBy: "displayName" });

  const save = useCallback(
    (values: LayoutValues): boolean => {
      if (settings.status !== "ready") return false;
      void settings.save(values, settings.revision);
      return true;
    },
    [settings],
  );

  const addSection = useCallback(() => {
    const trimmed = title.trim();
    if (!trimmed || settings.status !== "ready") return;
    const section: Section = {
      id: newId(),
      title: trimmed,
      ...(icon.trim() ? { icon: icon.trim() } : {}),
    };
    if (save({ ...settings.values, sections: [...settings.values.sections, section] })) {
      setTitle("");
      setIcon("");
    }
  }, [icon, save, settings, title]);

  const hiddenProjects: readonly string[] = settings.status === "ready" ? settings.values.hiddenProjects ?? [] : [];
  const setHidden = useCallback(
    (projectKey: string, hidden: boolean) => {
      if (settings.status !== "ready") return;
      const next = hidden ? [...hiddenProjects, projectKey] : hiddenProjects.filter((key) => key !== projectKey);
      void settings.save({ ...settings.values, hiddenProjects: next }, settings.revision);
    },
    [settings, hiddenProjects],
  );

  const assign = useMutation({
    mutationFn: async ({ reference, to }: { reference: WorkspaceRef; to: string | null }) => {
      await paseo.workspaces.ref(reference).setMetadata({ [SECTION_METADATA_KEY]: to });
    },
  });

  const sectionOptions = useMemo(() => {
    if (settings.status !== "ready") return [];
    return [
      { label: "Unsorted", value: UNSORTED_KEY },
      ...settings.values.sections.map((section) => ({ label: section.title, value: section.id })),
    ];
  }, [settings]);

  const theme = view.theme;
  const bodyStyle = useMemo(() => ({ color: theme.colors.foreground }), [theme]);
  const mutedStyle = useMemo(
    () => ({ color: theme.colors.foregroundMuted, fontSize: 12 }),
    [theme],
  );

  if (settings.status === "loading") return <Text style={bodyStyle}>Loading…</Text>;
  if (settings.status !== "ready")
    return (
      <View style={{ gap: 12 }}>
        <Text style={bodyStyle}>{settings.error}</Text>
        <SettingsSection title="Recover">
          <SettingsCard>
            <SettingsAction
              label="Reload"
              actionLabel="Reload"
              onPress={() => void settings.reload()}
            />
            {settings.status === "invalid" ? (
              <SettingsAction
                label="Reset to defaults"
                actionLabel="Reset"
                onPress={() => void settings.reset()}
              />
            ) : null}
          </SettingsCard>
        </SettingsSection>
      </View>
    );

  const sections = settings.values.sections;

  const updateSection = (index: number, next: Section | null) => {
    const list = sections.filter((_, i) => i !== index);
    if (next) list.splice(index, 0, next);
    save({ ...settings.values, sections: list });
  };
  const moveSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    const list = [...sections];
    [list[index], list[target]] = [list[target], list[index]];
    save({ ...settings.values, sections: list });
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
      <SettingsSection title="Sections" info="Divider lines with captions shown in the sidebar Sections view. Reorder them by dragging in the sidebar.">
        <SettingsCard>
          {sections.length === 0 ? (
            <SettingsRow
              label="No sections yet"
              hint="Add the first divider below."
              error={undefined}
            />
          ) : (
            sections.map((section, index) => (
              <SectionEditor
                key={section.id}
                section={section}
                theme={theme}
                first={index === 0}
                last={index === sections.length - 1}
                onSave={(next) => updateSection(index, next)}
                onMove={(direction) => moveSection(index, direction)}
                onDelete={() => updateSection(index, null)}
              />
            ))
          )}
        </SettingsCard>
        <SettingsCard>
          <SettingsInput
            label="New section title"
            onChangeText={setTitle}
            placeholder="For example: Work"
          />
          <SettingsInput
            label="Icon (optional)"
            onChangeText={setIcon}
            placeholder="Folder, Rocket, Wrench…"
          />
          <SettingsAction
            label="Add section"
            actionLabel="Add"
            disabled={!title.trim()}
            onPress={addSection}
          />
        </SettingsCard>
        {settings.saveError ? <Text style={mutedStyle}>{settings.saveError}</Text> : null}
      </SettingsSection>

      <SettingsSection title="Projects" info="Hidden projects stay in the sidebar data but are not listed. Turn one back on to restore it.">
        <SettingsCard>
          {projects.length === 0 ? (
            <SettingsRow label="No projects" error={undefined} />
          ) : (
            projects.map((reference) => (
              <ProjectVisibilityRow
                key={reference.key}
                reference={reference}
                hidden={hiddenProjects.includes(reference.key)}
                onChange={(hidden) => setHidden(reference.key, hidden)}
              />
            ))
          )}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title="Workspaces"
        info="Choose the divider each workspace belongs to, or drag a workspace onto a divider in the sidebar."
      >
        <SettingsCard>
          {assign.error ? <Text style={mutedStyle}>{assign.error.message}</Text> : null}
          {references.map((reference) => (
            <AssignRow
              key={reference.key}
              reference={reference}
              options={sectionOptions}
              pending={assign.isPending}
              onPick={(to) => assign.mutate({ reference, to: to === UNSORTED_KEY ? null : to })}
            />
          ))}
        </SettingsCard>
      </SettingsSection>
    </ScrollView>
  );
}
