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
    title: "Workspaces + sections",
    description: "Workspace list with custom named, collapsible dividers.",
    Component: SectionsView,
  });
  const screen = client.addScreen({
    id: "manage",
    title: "Workspace sections",
    Component: SectionsManagerScreen,
  });
  const item = client.addSidebarFooterItem({ id: "manage", title: "Manage sections", Component: ManageItem });
  const command = client.addCommandCenterItem({
    id: "manage-sections",
    title: "Manage workspace sections",
    icon: "Rows3",
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "manage" });
    },
  });
  return () => {
    command();
    item();
    screen();
    view();
  };
}
