import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { createFilesView } from "./client/files-view";
import { createViewSwitchChips } from "./client/switch-chips";

/**
 * The always-visible `Workspaces | Files` chips. Rendered as a sidebar header item, which the app
 * draws in the sidebar's nav area on every view — the stock workspaces list included.
 */
function createSwitchItem(client: PluginClientContext) {
  const Chips = createViewSwitchChips(client.sidebarView);
  return function SwitchItem(props: PluginSidebarItemProps) {
    return <Chips theme={props.theme} />;
  };
}

export default function contribute(client: PluginClientContext) {
  const FilesView = createFilesView(client.sidebarView);

  const stopView = client.addSidebarView({
    id: "files",
    title: "Files",
    description: "File-system tree with a selectable root; opens files in the active workspace",
    Component: FilesView,
  });

  const stopSwitchChips = client.addSidebarHeaderItem({
    id: "switch",
    title: "Workspaces or Files",
    Component: createSwitchItem(client),
  });

  const stopToggleAction = client.addAction({
    id: "toggle",
    title: "Files: toggle file-tree sidebar",
    icon: "FolderTree",
    context: "global",
    run: () => {
      void client.sidebarView.toggle("files");
    },
  });
  const stopKeybinding = client.addKeybinding({ action: "toggle", combo: "Mod+Alt+F" });
  const stopCommandItem = client.addCommandCenterItem({
    id: "cc-files",
    action: "toggle",
    keywords: ["files", "tree", "explorer", "файлы", "дерево", "fs"],
  });

  return () => {
    stopView();
    stopSwitchChips();
    stopToggleAction();
    stopKeybinding();
    stopCommandItem();
  };
}
