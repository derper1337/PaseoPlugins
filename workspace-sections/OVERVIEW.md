# Workspace sections

Adds a "Sections" sidebar view: the default-style workspace list (pinned, project grouping with icons, New workspace, status dots) plus draggable divider lines with captions.

## How it works

- The view activates on its own when the plugin starts and the stock view is active, so it fully replaces the default workspace list without a trip to Settings. Disabling the plugin makes Paseo fall back to the stock view automatically. Another plugin view the user picked (for example a file tree) is left alone. You can always switch back via the other view's chips or Settings → Sidebar.
- Each divider is a full-width line with a caption: chevron, optional Lucide icon, title, and workspace count. Click toggles collapse.
- Inside a divider, workspaces keep the default grouping: by project, with project headings and New workspace actions; workspaces without a project sit under "No project".
- Each workspace shows its agent sessions nested underneath, with live status: a spinner while running, a pulsing dot when input is needed, green when idle, red on error; click opens the session.
- Drag with the mouse: drag a divider onto another divider to reorder (a line marks the drop position); drag a workspace onto any point inside a divider to move it there, or onto "Unsorted" to clear it. A ghost chip follows the pointer while dragging. Dragging is disabled on compact (phone) layouts; assignment is still possible on the manage screen.
- Workspaces outside any divider stay in the collapsible "Unsorted" group; deleting a divider returns its workspaces there.
- The sidebar footer row "Manage sections" (or Command Center) opens a screen to add, rename, retitle, icon, reorder, and delete dividers, and to assign workspaces with a picker.

## Setup

No accounts or external services. Requires Paseo 0.22.4 or newer. Use the `Workspaces | Sections` chips in the sidebar header, or select the view once in Settings → Sidebar.

## Capabilities and data

- Divider layout (titles, icons, collapse state) is stored in a device-scoped plugin settings document and never leaves the machine.
- Workspace → divider assignment is stored in each workspace's metadata on the daemon (`workspaceSection` key) and syncs with the workspace.
- The plugin reads workspace, project, and host state through Paseo's public client APIs and writes only workspace metadata and its own settings.
