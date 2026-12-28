import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { SectionsView } from "./client/view";
import { SectionsManagerScreen } from "./client/manager";
import { createViewSwitchChips } from "./client/switch-chips";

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

  const Chips = createViewSwitchChips(client.sidebarView);
  const chips = client.addSidebarHeaderItem({
    id: "switch",
    title: "Workspaces or Sections",
    Component: function SwitchChips(props) {
      return <Chips theme={props.theme} />;
    },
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

  return () => {
    command();
    footer();
    chips();
    screen();
    view();
  };
}
