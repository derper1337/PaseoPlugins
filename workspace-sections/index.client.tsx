import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { SectionsView } from "./client/view";
import { SectionsManagerScreen } from "./client/manager";
import { suppressNativeContextMenuOnRows } from "./client/web";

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
  const stopContextMenu = suppressNativeContextMenuOnRows();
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

  // Activate the sections view on startup while the stock view is active, so it fully replaces
  // the default workspace list without a manual trip to Settings. Disabling the plugin makes
  // Paseo fall back to the stock view on its own. Another plugin view the user picked (for
  // example "Files") is left alone.
  let cancelled = false;
  const timer = setTimeout(() => {
    if (cancelled) return;
    if (client.sidebarView.isActive("sections")) return;
    if (!client.sidebarView.isActive("default")) return;
    void client.sidebarView.select("sections").catch(() => {
      // Selection failed (older host or race); stay on the current view.
    });
  }, 500);

  // Other plugins' views (e.g. "Files") return to the stock view through `selectDefault()`, which
  // would land the user on the stock list instead of this one. Track where the user came from: when
  // the stock view becomes active straight after another plugin's view, bring sections back. A
  // deliberate switch from sections to the stock view is respected and left alone.
  let wasOnForeignView = false;
  const stopViewSub = client.sidebarView.subscribe(() => {
    const sections = client.sidebarView.isActive("sections");
    const stock = client.sidebarView.isActive("default");
    if (sections) {
      wasOnForeignView = false;
      return;
    }
    if (stock && wasOnForeignView) {
      wasOnForeignView = false;
      void client.sidebarView.select("sections").catch(() => {});
      return;
    }
    wasOnForeignView = !stock;
  });

  return () => {
    cancelled = true;
    clearTimeout(timer);
    stopViewSub();
    stopContextMenu.remove();
    command();
    footer();
    screen();
    view();
  };
}
