import { useSyncExternalStore } from "react";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { SidebarFooterIcon } from "@getpaseo/plugin/client/ui";
import { createFilesView } from "./client/files-view";

/** Footer icon reflecting whether the Files view is the sidebar's active view. */
function createToggleIcon(client: PluginClientContext) {
  const subscribe = (listener: () => void) => client.sidebarView.subscribe(listener);
  const getSnapshot = () => client.sidebarView.isActive("files");

  return function FilesToggleIcon() {
    const active = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    return (
      <SidebarFooterIcon
        icon="FolderTree"
        label="Files"
        active={active}
        onPress={() => {
          void client.sidebarView.toggle("files");
        }}
      />
    );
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

  const stopFooterIcon = client.addSidebarFooterIcon({
    id: "open",
    title: "Files",
    Component: createToggleIcon(client),
  });

  return () => {
    stopView();
    stopToggleAction();
    stopKeybinding();
    stopCommandItem();
    stopFooterIcon();
  };
}
