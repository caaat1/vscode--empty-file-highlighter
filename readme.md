# Empty File Highlighter Plus

**Empty File Highlighter Plus** marks empty files in the Explorer with a badge, and the folders that hold them, so they can be found without opening them. It is a fork of [Empty File Highlighter](https://marketplace.visualstudio.com/items?itemName=TeodorDaraktchiev.empty-file-highlighter) by Teodor Daraktchiev, adding folder marks, a whitespace-only option and live updates.

## Coming from Empty File Highlighter

- The settings keep their names (`emptyFiles.`), so your choices carry over.
- Disable or uninstall Empty File Highlighter, so empty files don't get two badges.

## Features

- A file of 0 bytes shows a badge, `∅` unless another is chosen. Its tooltip says the file is empty.
- A folder holding empty files, at any depth, shows `∋` ("contains"), even while collapsed. Its tooltip gives the count.
- Files that only look empty can be marked too: a single empty line, spaces, tabs, a byte order mark. Their tooltip says the file holds only whitespace and gives its size.
- Badges update as files are created, changed or deleted, with no reload.
- Badges carry no colour of their own, so Git's colours, and any other extension's, stay as they are: a new or untracked empty file keeps Git's green beside its badge, and an empty file never looks git-ignored.

## Extension Settings

Open the Settings editor (`Ctrl+,`, or `Cmd+,` on macOS) and search for `emptyFiles`.

- `emptyFiles.badgeStyle`: the badge on an empty file: `∅` (empty set, the default), `0B` (zero bytes), `0b` (zero bytes, lowercase), `◎` (bullseye) or `🔹` (blue diamond).
- `emptyFiles.folders`: marks the folders that hold empty files with `∋`; on by default. It counts what the Explorer shows and is worth searching: paths in `files.exclude` and `search.exclude`, such as `node_modules`, are skipped. The workspace is scanned once at startup and kept up to date as files change; the Output panel's Empty File Highlighter Plus channel tells how long each scan took. On a very large workspace, turn it off if the scan is slow.
- `emptyFiles.whitespaceOnly`: also marks the files that hold only whitespace; off by default. Files over 64 KiB are not read for this check.

## Requirements

- VS Code 1.101.0 or later.
- Works in untrusted workspaces (Restricted Mode), remote ones (WSL) and virtual ones (GitHub Repositories).

## Known Issues

- A folder that also holds Git changes or problems (errors, warnings) below it shows VS Code's own faded dot, "Contains emphasized items", in place of `∋`: VS Code replaces every badge of such a folder with it. The empty files inside still show their own badge.

Found another? Report it in the [issues](https://github.com/caaat1/vscode--empty-file-highlighter/issues).

## Release Notes

See [changelog.md](changelog.md).
