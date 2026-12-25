# Empty File & Folder Highlighter

**Empty File & Folder Highlighter** marks empty files and empty folders in the Explorer with a badge, along with the folders that hold them, and lists them all in one place. Until 0.2.0 it was called Empty File Highlighter Plus. It is a fork of [Empty File Highlighter](https://marketplace.visualstudio.com/items?itemName=TeodorDaraktchiev.empty-file-highlighter) by Teodor Daraktchiev, adding folder marks, a list, a whitespace-only option and live updates.

## Coming from Empty File Highlighter

- The settings keep their names (`emptyFiles.`), so your choices carry over.
- Disable or uninstall Empty File Highlighter, so empty files don't get two badges.

## Features

- A file of 0 bytes shows a badge, `∅` unless another is chosen. Its tooltip says the file is empty.
- A folder with nothing in it, hidden files included, shows `∅`.
- A folder holding empty files or folders, at any depth, shows `∋` ("contains"), even while collapsed. Its tooltip gives the count.
- The Empty Files and Folders section of the Explorer lists them all, with the count in its heading. Click a file to open it, a folder to show it in the tree.
- Files that only look empty can be marked too: a single empty line, spaces, tabs, a byte order mark. Their tooltip says the file holds only whitespace and gives its size.
- Badges update as files are created, changed or deleted, with no reload.
- Badges carry no colour of their own, so Git's colours, and any other extension's, stay as they are: a new or untracked empty file keeps Git's green beside its badge, and an empty file never looks git-ignored.

## Extension Settings

Open the Settings editor (`Ctrl+,`, or `Cmd+,` on macOS) and search for `emptyFiles`.

- `emptyFiles.badgeStyle`: the badge on an empty file: `∅` (empty set, the default), `0B` (zero bytes), `0b` (zero bytes, lowercase), `◎` (bullseye) or `🔹` (blue diamond).
- `emptyFiles.folders`: marks empty folders with `∅` and the folders that hold empty files or folders with `∋`, and shows the Empty Files and Folders section; on by default. It counts what the Explorer shows and is worth searching: paths in `files.exclude` and `search.exclude`, such as `node_modules`, are skipped. The workspace is scanned once at startup and kept up to date as files change; the Output panel's Empty File & Folder Highlighter channel tells how long each scan took. On a very large workspace, turn it off if the scan is slow.
- `emptyFiles.whitespaceOnly`: also marks the files that hold only whitespace; off by default. Files over 64 KiB are not read for this check.

## Requirements

- VS Code 1.101.0 or later.
- Works in untrusted workspaces (Restricted Mode), remote ones (WSL) and virtual ones (GitHub Repositories).

## Known Issues

- A folder that also holds Git changes or problems (errors, warnings) below it shows VS Code's own faded dot, "Contains emphasized items", in place of `∋`: VS Code replaces every badge of such a folder with it. What is empty inside still shows its own badge, and the Empty Files and Folders section lists it. I've asked the VS Code team to [show both the badge and the dot](https://github.com/microsoft/vscode/issues/354854). If you'd like that too, a 👍 on the first post there helps.

Found another? Report it in the [issues](https://github.com/caaat1/vscode--empty-file-highlighter/issues).

## Release Notes

See [changelog.md](changelog.md).
