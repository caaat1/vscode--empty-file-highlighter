# Changelog

All notable changes to Empty File & Folder Highlighter (Empty File Highlighter Plus until 0.2.0), and to Empty File Highlighter before it. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Fixed

- In remote windows (WSL, SSH) of VS Code 1.101 to 1.122, an error is written to the log. Writing it used to fail there.

## [0.3.3] - 2026-12-29

### Changed

- The readme's Known Issues say that a fix for the hidden folder badge is proposed to VS Code, and that marked files can hide the badge too. The readme links to the author's extensions on Open VSX. Nothing else has changed.

## [0.3.2] - 2026-12-27

### Added

- The README links to the author's other extensions. Nothing else has changed.

## [0.3.1] - 2026-12-25

### Changed

- The readme's Known Issues link to the request asking VS Code to show a folder's own badge beside its dot.

## [0.3.0] - 2026-12-25

### Added

- Empty folders are marked too, with `∅`. A folder counts as empty when nothing at all is in it, hidden files included.
- A section in the Explorer, Empty Files and Folders, lists them all. It also shows what a folder's `∋` can't while Git changes or problems below the folder make VS Code put its own dot there.

### Changed

- The extension is now called Empty File & Folder Highlighter (was Empty File Highlighter Plus). Its ID and settings stay the same; the Output channel and the settings heading take the new name.
- `∋` also marks a folder that holds empty folders, and its tooltip counts them.
- `emptyFiles.folders` turns the new marks and the section on and off as well.

## [0.2.0] - 2026-12-24

### Changed

- Needs VS Code 1.101 or later (it was 1.80).
- The Marketplace names KGolov as the author, with Teodor Daraktchiev among the contributors.
- Rewritten in TypeScript and shipped as one bundled file. The settings and badges stay as they were.

### Fixed

- A `files.exclude` or `search.exclude` pattern with many wildcards, such as `*a*a*a*a*a*b`, could freeze the extension and others running beside it, even from the settings of an untrusted folder. Patterns now match in a short time, however they are written.
- A reversed range in a pattern, such as `[z-a]`, stopped the folder scan, so no folder was marked. It now matches nothing.
- A set holding a bracket, such as `[][a-c]`, matched nothing. It now matches the characters it lists.

## [0.1.1] - 2026-12-23

### Changed

- The readme is plain: no emoji in the title and headings, no promotional lines, and a settings section giving each setting's key and default.

## [0.1.0] - 2026-12-23

### Changed

- Published as Empty File Highlighter Plus (`fibber.empty-file-highlighter-plus`), a fork of Empty File Highlighter by Teodor Daraktchiev. The settings keep their names (`emptyFiles.`); the Output channel and the settings heading take the new name.

## [0.0.5] - 2026-12-23

### Changed

- The icon is 256 px, for Retina screens, instead of 128 px. It looks the same: `∅` in Segoe UI Symbol, weighted and placed as before, on the same tile.

## [0.0.4] - 2026-11-14

### Added

- Folder marks: a folder holding empty files, at any depth, shows `∋`, even while collapsed; the tooltip gives the count. Paths in `files.exclude` and `search.exclude` are skipped. Option `emptyFiles.folders` (on by default).
- Option `emptyFiles.whitespaceOnly` (off by default): also mark files holding only whitespace, such as a single empty line (files up to 64 KiB).
- Output → Empty File Highlighter: errors, and what each folder scan found and how long it took.
- Badges in Restricted Mode: they show before the workspace is trusted.

### Changed

- Badges no longer tint the file name grey. The tint could hide Git's colour on an empty file, as an item shows one colour only, and it looked like Git's dimming of ignored files.
- The settings sit right under the extension's heading in the Settings editor, titled with its name.
- Declares support for virtual workspaces (tested with GitHub Repositories).

## [0.0.3] - 2026-11-12

### Fixed

- Badges update live when files are created, changed or deleted; no reload needed.

### Changed

- File events are batched into one refresh.
- File sizes are read asynchronously through VS Code's file system API, so remote and virtual workspaces are supported.

## [0.0.2]

- The marketplace release by the original author, Teodor Daraktchiev, that these versions build on: a badge on 0-byte files, in one of five styles.

[Unreleased]: https://github.com/caaat1/vscode--empty-file-highlighter/compare/v0.3.3...HEAD
[0.3.3]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/15
[0.3.2]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/12
[0.3.1]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/10
[0.3.0]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/9
[0.2.0]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/8
[0.1.1]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/6
[0.1.0]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/5
[0.0.5]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/4
[0.0.4]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/3
[0.0.3]: https://github.com/caaat1/vscode--empty-file-highlighter/pull/2
[0.0.2]: https://marketplace.visualstudio.com/items?itemName=TeodorDaraktchiev.empty-file-highlighter

<!-- Keep a Changelog repeats "Added", "Changed"… under each version. -->
<!-- markdownlint-configure-file { "MD024": { "siblings_only": true } } -->
