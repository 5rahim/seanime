# Soranime Desktop project handoff

Verified on December 12, 2026. T3 project name is **Soranime Desktop**. Start in the current checkout to pick up the existing Antigravity work.

## Source and runtime folders

| Folder | Purpose |
| --- | --- |
| `C:\Users\Reiwa\Documents\Codex\2026-11-26\i-5\soranime` | Primary Git checkout. `seanime-web` is the UI, `internal` is the Go backend, and `seanime-denshi` is the Electron desktop shell and MPV integration. |
| `C:\Users\Reiwa\.gemini\antigravity\scratch\OPED-Lyric-MPVmerger` | Separate Git checkout for the companion lyric application. Antigravity edited this source and integrated it with Soranime. Use it for tasks that touch the companion executable, MPV Lua script, or lyric rendering. |
| `C:\Users\Reiwa\Documents\Codex\2026-11-26\i-5\outputs\Soranime-Desktop` | Running desktop installation. The launcher is `Soranime-Desktop.exe`. Primary deploy artifacts are `resources\app.asar` and `resources\binaries\seanime-server-windows.exe`. |
| `%APPDATA%\Soranime Desktop` | Live desktop profile. The running Go process points at its `server` subfolder. `server\extensions` contains Search Filter+ and the Lyric-MPVmerger extension. `mpvcore\mpv.conf` is the profile's MPV configuration. |
| `C:\Users\Reiwa\Documents\Codex\2026-11-26\i-5\outputs\Soranime-Desktop-backup` | Previous desktop builds for deployment rollback. Confirmed folders include `pre-perf-2026-12-06`, `pre-mpv-overlay-2026-12-08`, `pre-recently-watched-2026-12-09`, and `pre-scroll-perf-2026-12-11`. |

The sibling `i-5\soranime-data` and `i-5\soranime-desktop-data` folders are separate development/test profiles. Use the live process arguments to confirm the active profile before making a runtime change. Keep user data, extension preferences, and binary backups outside source commits.

## Preserve the existing work

- The Soranime checkout was on branch `soranime` at `8663ceb1`, with 110 modified tracked files and 38 untracked files before this handoff. Those changes include already-deployed work. Inspect `git status` and the relevant diffs first. A fresh worktree from this commit would omit those changes.
- The companion checkout was on `main` at `bfb4196`, with five modified files before this handoff. Relevant source lives in `lyric_mpvmerger/`, `mpv/`, and `tests/`. Compare the active companion build and config only when a task involves deployment or playback behavior.
- Use the existing checkout or explicitly carry forward the relevant uncommitted baseline before creating a worktree. Keep any patch focused on the new request.

## What Antigravity worked on

| Conversation | Handoff |
| --- | --- |
| **Improving Soranime Filter Performance** (`2dd7f31f-d83e-4ce5-9e83-341077300a36`) | Not Interested filtering during Anime Search pagination, Search Filter+ and its saved filters, Search series/season and watched controls, MPV resume-at-end protection, and the Lyric-MPVmerger tray extension. For code, start with `internal/plugin/not_interested.go`, `internal/handlers/not_interested.go`, and the corresponding frontend features. |
| **Improving Soranime Filter Performance** (`e81b93eb-8fb6-4cfe-8d53-96e80463d944`) | Discover Studios polish, AniList custom list management including empty lists, and Search/Discover title behavior. Typing filters within the active filters. Enter runs a broader title search. The final repair updated `web-denshi/` in the installed ASAR while preserving Electron main-process changes from the performance thread. Also includes companion lyric rendering/build work. |
| **Optimizing Soranime App Performance** (`ee3b3334-f107-41b2-8126-b1af256690a5`) | Library and metadata caching, renderer/grid and scroll performance, Recently Watched on Home, and MPV/DirectComposition playback changes. The December 11 report records passing tests and improved synthetic scroll results, with some real-world hitching still possible. The separate BetterDiscord changes in that conversation belong in the BetterDiscord Plugins project. |

The Antigravity session records have empty workspace fields. Their transcripts are under `%USERPROFILE%\.gemini\antigravity\brain\<conversation-id>\.system_generated\logs\transcript.jsonl`. The table above summarizes the relevant work so a new T3 thread can start from this file.

### Earlier Discover and Search decisions

- Discover resumes on the last selected tab. Studios preserves sort, filters, and its directory state when returning from a studio catalog. It includes logos with fallbacks, title links, ranking, and filters for mostly Chinese and mostly adult catalogs, based on a majority of known credits or adult flags respectively.
- Search supports origin, studio, and multiple format selections. Preserve the Search Filter+ preset and installed extension configuration when testing or packaging.

## Build and verify

1. Start with the scripts in `seanime-web/package.json` and `seanime-denshi/package.json`, and follow `DEVELOPMENT_AND_BUILD.md` for the Go server. Relevant commands include frontend `npm run test` and `npm run build:denshi`, the Electron `npm run build:main`, and targeted `go test` packages for backend changes.
2. The Electron shell loads the renderer from **`web-denshi/`** inside `app.asar`. Verify that exact directory in a staged package, and preserve unrelated Electron `dist/` or renderer changes when updating one part of the app.
3. Build and check staged artifacts before any deployment. Back up the installed files being replaced. Confirm timing with the user before interrupting an active Soranime instance or playback.
4. The running installation, repo paths, revisions, and source locations were checked while preparing this note. Feature and benchmark results above are from earlier sessions. No new build, deployment, or playback test was run for this handoff.

## First T3 prompt

> Read `HANDOFF.md` and inspect the current changes related to [task]. Work from the existing source, preserve changes from the other Antigravity sessions, and report which focused checks passed. Stage any new desktop build for review before deploying it.
