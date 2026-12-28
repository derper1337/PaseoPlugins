# Workspace sections

Replaces the sidebar content with a "Workspaces + sections" view: the usual workspace list (pinned, project grouping, New workspace) plus custom named dividers.

## How it works

- Select **Settings → Sidebar → Sidebar view → Workspaces + sections**.
- Each divider has a title, an optional Lucide icon, a workspace count, and collapses on tap.
- Inside a divider, workspaces keep the default grouping behavior: grouped by project, with project headings and "New workspace" actions. Workspaces without a project sit under "No project".
- Workspaces that belong to no divider land in the collapsible "Unsorted" group; deleting a divider returns its workspaces there.
- Long-press a workspace row in the sidebar to move it between dividers.
- Open **Manage sections** (sidebar footer row or Command Center) to add, rename, retitle, give icons to, reorder, and delete dividers, and to assign workspaces with a picker.

## Setup

No accounts or external services. Requires Paseo 0.22.4 or newer. Enable the view once in Settings → Sidebar.

## Capabilities and data

- Divider layout (titles, icons, collapse state) is stored in a device-scoped plugin settings document and never leaves the machine.
- Workspace → divider assignment is stored in each workspace's metadata on the daemon (`workspaceSection` key) and syncs with the workspace.
- The plugin reads workspace, project, and host state through Paseo's public client APIs and writes only workspace metadata and its own settings.
