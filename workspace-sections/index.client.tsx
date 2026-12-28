import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { SectionsView } from "./client/view";
import { SectionsManagerScreen } from "./client/manager";

function ManageItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="Rows3"
      label="Manage sections"
      active={currentScreen?.screenId === "manage"}
      onPress={() => openScreen({ screenId: "manage" })}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  const view = client.addSidebarView({
    id: "sections",
    title: "Sections",
    description: "Default-style workspace list with draggable, collapsible dividers.",
    Component: SectionsView,
  });

  const screen = client.addScreen({
    id: "manage",
    title: "Workspace sections",
    Component: SectionsManagerScreen,
  });
  const footer = client.addSidebarFooterItem({
    id: "manage",
    title: "Manage sections",
    Component: ManageItem,
  });
  const command = client.addCommandCenterItem({
    id: "manage-sections",
    title: "Manage workspace sections",
    icon: "Rows3",
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "manage" });
    },
  });

  // Activate the sections view on startup while the stock view is active, so it fully
  // replaces the default workspace list without a manual trip to Settings. Another view
  // (for example "Files") means the user chose it, so it is left alone. Disabling the
  // plugin makes Paseo fall back to the stock view on its own.
  let cancelled = false;
  const timer = setTimeout(() => {
    if (cancelled) return;
    if (client.sidebarView.isActive("sections")) return;
    if (!client.sidebarView.isActive("default")) return;
    void client.sidebarView.select("sections").catch(() => {
      // Selection failed (older host or race); stay on the current view.
    });
  }, 500);

  return () => {
    cancelled = true;
    clearTimeout(timer);
    command();
    footer();
    screen();
    view();
  };
}
