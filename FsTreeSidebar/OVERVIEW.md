# FS Tree Sidebar

A Paseo sidebar plugin that adds a **Files** view: a lazily expanded file-system tree over the
whole host, with a freely selectable root. It complements the default Workspaces sidebar instead
of replacing it — the view's header carries a **Workspaces / Files** tab strip, a footer icon
toggles the two, and `Mod+Alt+F` (configurable in Settings → Shortcuts) works from anywhere.

## What it does

- **Second sidebar tab**: registers a sidebar view (`Files`) with a small tab strip on top.
  *Workspaces* returns to the stock sidebar; *Files* is this tree.
- **Whole file system**: the tree starts at the host home directory and can be re-rooted anywhere
  — the daemon's own explorer is not involved, so nothing is scoped to a project or workspace.
- **Selectable root, inside the view**: a root bar holds quick locations (Home, File system,
  `~/projects`, the active workspace's directory and its project root) plus a free-form path
  input. `ArrowUp` moves to the parent directory, and holding a folder row makes that folder the
  root. The chosen root persists per device (web clients).
- **Open any file**: pressing a file opens it in the active workspace's editor through Paseo's own
  file panel, which accepts absolute and `~/…` paths — files outside the workspace included.
  Without an active workspace the plugin says so instead of failing silently.
- **Compact and lazy**: directories load on expand (2 000 entries per directory, cut-off says so),
  the list is virtualized, and a refresh button re-reads everything currently expanded.

## How it works

The UI is a React client contribution (`addSidebarView` + `addSidebarFooterIcon`). Listing runs in
the plugin's server part on the daemon host: two small RPCs (`fs.list`, `fs.roots`) over
`node:fs` `readdir`, read-only, sorted directories-first. Opening files reuses Paseo's built-in
`paseo/file` panel via the workspace layout API, so rendering, saving and permissions stay the
app's own. Nothing is written to the file system, nothing leaves the machine.

## Setup

Enable plugins on the host, install the directory as a plugin, then either pick **Files** in
Settings → Appearance → Sidebar → View, press the folder-tree footer icon, or hit `Mod+Alt+F`.

## Capabilities and limits

- The tree reads directories only; it never creates, moves or deletes anything.
- Entries the daemon considers its own state are not special-cased here: everything visible to the
  host user account is listed, including dotfiles.
- On phones the same view is used; opening a file dismisses the sidebar so the file is visible.
