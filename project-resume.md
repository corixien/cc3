# CC3 project resume

Handoff for a fresh session. Read this first, then `CLAUDE.md` and `AGENTS.md`.

## What this is

CC3 is a fork of upstream T3 Code (pingdotgg/t3code): an Electron desktop app plus a Node server, a web UI, and an Expo Android app. Each chat runs the real Claude Code TUI in a terminal. The chat list mirrors Claude Code's sessions.

Scope (CLAUDE.md): Linux and Windows desktop, Android. No iOS, macOS, marketing site.

## Repo and branches

- `origin` = github.com/corixien/cc3. `upstream` is not configured locally yet (CLAUDE.md asks for it): `git remote add upstream https://github.com/pingdotgg/t3code.git`.
- Work branch: **`cc3-windows`**. All current work is there. `main` is untouched by the Windows work. Never switch branches without being told.
- Commit and push only when asked. The pre-commit hook runs format, lint and knip; knip fails on unused exports, so remove an `export` keyword rather than keep it.
- Old branches: `cc3-GUI` (frozen GUI chat), `cc3-tauri`, `cc3-performance` (archived).

## Windows port (done, on cc3-windows)

- Claude TUI runs in Git Bash (`apps/server/src/terminal/cc3TuiWindows.ts` finds bash.exe and exports `CLAUDE_CODE_GIT_BASH_PATH`). The shims in `cc3TuiShims.ts` print native paths via `cygpath -w` and accept `/dev/cons*`.
- Folder trust dialog is answered by CC3 (`cc3TuiStartupDialog.ts`), with a retry while the dialog stays on screen. Verified.
- Window icon: `*-windows.ico` files were removed; the favicon `.ico` is used (`scripts/lib/brand-assets.ts`, `apps/desktop/src/app/DesktopAssets.ts`). Taskbar icon not visually verified.
- Chats without a project start in `C:\Users\Mateo\Documents\code` (created on first use, `ManagedProjectFolders.ts`).
- New chats: the draft hands over to its thread (`newChatLifecycle.ts`, `finalizePromotedDraftThreadByRef`). Default model/mode fallbacks until providers load.
- Starting indicator while Claude loads: white "CC3" plus a stepped braille spinner, hides when Claude's welcome text appears or after 30 s (`ClaudeStartingIndicator.tsx`, `ThreadTerminalDrawer.tsx` `onOutput` hook).
- Chat title from the shell path is ignored (`ClaudeTuiPane.tsx`).
- Chat list = Claude Code sessions: the desktop host reads `~/.claude/projects/**/<id>.jsonl` (`apps/desktop/src/cc3ClaudeSession.ts`, IPC `cc3:claude-sessions` / `cc3:claude-session`, bridge in `packages/contracts/src/ipc.ts`). `Cc3ClaudeSessionSync.tsx` turns each session into a chat whose **id is the session id**, so the TUI resumes it with `--resume`. Chats CC3 started already use the same id. Projects are created per folder. Deleted chats are remembered in localStorage and not recreated. Titles follow Claude's `customTitle` (after /rename) or `aiTitle`, polled every 3 s.
- Chat rename: sidebar context menu "Rename" (`Cc3RenameChatDialog.tsx`).
- `/clear` in the TUI behaves like `/new` (the plus button). `handleSubmitLine` in `ClaudeTuiPane.tsx` returns true, so the line is not sent to Claude.
- Sidebar: chat list scrolls; footer buttons (settings, PR, issues, usage) pinned to the bottom edge.

## Launching

- Build: `vp run --filter @t3tools/desktop --filter t3 build` (after any source change).
- Run: `cd apps\desktop; $env:T3CODE_HOME="$env:USERPROFILE\.t3\cc3"; node scripts\start-electron.mjs`.
- Start menu entry "CC3" runs `%LOCALAPPDATA%\CC3\cc3-launch.cmd` (same command, data home `%USERPROFILE%\.t3\cc3`). It was created by hand, not by a script in the repo.
- Only one instance: Electron's single-instance lock makes a second start just focus the first. Close the old window before testing a new build.
- Test data home used during development: `C:\Users\Mateo\AppData\Local\Temp\cc3-win-test-home` (scratch; not the user's real data).

## Verified in the running app

- Claude TUI opens in new chats, trust dialog answered automatically, `/rename` updates the transcript.
- Imported Claude sessions appear in the chat list and resume with their history (tested with "Oviate").
- Starting indicator shows and hides.
- Sidebar rename works.

## Open

1. **Stage 2: `/resume` in the TUI** should select or open the matching CC3 chat instead of Claude's picker. Not started. `/resume` is a TUI slash command; intercept it in `handleSubmitLine` the same way as `/clear`, and open the chat by session id (the chat exists once synced).
2. **Stage 1 follow-ups**: check that the list shows all projects after a full sync (60 s interval, max 50 new chats per run, 300 sessions scanned); folders that no longer exist are skipped.
3. **Squeezed TUI**: a render problem (TUI drawn only in the top part of the page, compressed) was seen once. Not reproduced. A PTY resize probe showed Claude redraws after a resize; the squeeze probably came from a size mismatch at start. Ask for the exact steps if it returns.
4. **Startup time**: Claude takes about 8 to 11 s to show its welcome box on this machine. CC3 does not add time (Git Bash starts in about 0.4 s). Pre-starting the session would need a bigger change.
5. **Typecheck**: `apps/web/src/components/Cc3Sidebar.tsx` uses `crypto.randomUUID()` (effect diagnostic). Pre-existing.
6. **Upstream lint debt**: several CC3 files were never linted before this branch; lint now runs on staged files and is clean for the files touched.

## Known facts that bit us

- Draft → thread: a server thread that exists but never gets `promotedTo` keeps the empty draft on screen. The TUI only mounts on the thread route.
- Thread creation fails with "Schema validation failed" when `runtimeMode`/`interactionMode` are null or `modelSelection.model` is undefined (providers still loading).
- Browser test pane has no desktop bridge: `window.desktopBridge` is undefined there, so the session sync and title sync only run in the Electron window.
- Browser pairing: a `pair` token minted with `node apps/server/src/bin.ts pair` (env `T3CODE_HOME`) works, but do not print it in chat.
- Git author: repo-local `user.name` / `user.email` were set to the user's identity from earlier commits.

## Docs status

- `CLAUDE.md`: scope updated to Linux and Windows.
- `README.md`: CC3 product text; Windows build notes added.
- `docs/cc3-wrapper-plan.md`: status of the TUI transport and the Windows port.
- `docs/cc3-android-plan.md`: plan unchanged; Android not built in this branch.
- The ~140 other Markdown files are upstream T3 Code documentation. They are left as they are so upstream merges stay clean.
