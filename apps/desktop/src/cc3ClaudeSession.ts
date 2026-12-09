// @effect-diagnostics nodeBuiltinImport:off globalDate:off -- short file reads in IPC handlers, outside Effect.
// CC3: the Claude Code sessions on this machine. Each session is a transcript in
// `~/.claude/projects/<folder>/<session id>.jsonl`; its name is the `customTitle` after /rename,
// else the `aiTitle` Claude writes after the first turns. The chat list takes both from here.
import * as Electron from "electron";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const CC3_CLAUDE_SESSION_CHANNEL = "cc3:claude-session";
const CC3_CLAUDE_SESSIONS_CHANNEL = "cc3:claude-sessions";

const SESSION_ID = /^[0-9a-f-]{36}$/i;
// Titles sit near the end of a long transcript; a tail keeps the read small.
const TAIL_BYTES = 512 * 1024;
// The folder is at the start of the transcript, so the head is enough to find it.
const HEAD_BYTES = 64 * 1024;

export interface ClaudeSessionSummary {
  readonly sessionId: string;
  readonly cwd: string;
  readonly title: string | null;
  readonly lastActiveAt: string;
}

function claudeConfigDir(): string {
  return process.env.CLAUDE_CONFIG_DIR ?? NodePath.join(NodeOS.homedir(), ".claude");
}

function claudeTranscriptFile(input: { readonly cwd: string; readonly sessionId: string }): string {
  const project = input.cwd.replace(/[^a-zA-Z0-9]/g, "-");
  return NodePath.join(claudeConfigDir(), "projects", project, `${input.sessionId}.jsonl`);
}

function readFileText(file: string, bytes: number, fromEnd: boolean): string {
  const size = NodeFS.statSync(file).size;
  const length = Math.min(size, bytes);
  const buffer = Buffer.alloc(length);
  const fd = NodeFS.openSync(file, "r");
  try {
    NodeFS.readSync(fd, buffer, 0, length, fromEnd ? size - length : 0);
  } finally {
    NodeFS.closeSync(fd);
  }
  return buffer.toString("utf8");
}

/** The newest custom title, else the newest AI title, or null while the session has none. */
function titleFromTranscript(file: string): string | null {
  let text: string;
  try {
    text = readFileText(file, TAIL_BYTES, true);
  } catch {
    return null;
  }
  let custom: string | null = null;
  let ai: string | null = null;
  for (const line of text.split("\n")) {
    if (!line.includes("Title")) continue;
    try {
      const record = JSON.parse(line) as { customTitle?: unknown; aiTitle?: unknown };
      if (typeof record.customTitle === "string" && record.customTitle.trim() !== "") {
        custom = record.customTitle.trim();
      }
      if (typeof record.aiTitle === "string" && record.aiTitle.trim() !== "") {
        ai = record.aiTitle.trim();
      }
    } catch {
      // a partial first line of the tail
    }
  }
  return custom ?? ai;
}

/** The folder Claude ran the session in, read from the first entry that names one. */
function folderFromTranscript(file: string): string | null {
  let text: string;
  try {
    text = readFileText(file, HEAD_BYTES, false);
  } catch {
    return null;
  }
  for (const line of text.split("\n")) {
    try {
      const record = JSON.parse(line) as { cwd?: unknown };
      if (typeof record.cwd === "string" && record.cwd.trim() !== "") return record.cwd;
    } catch {
      // the last, partial line of the head
    }
  }
  return null;
}

/** Every session whose folder still exists, newest first. */
function listClaudeSessions(limit: number): ReadonlyArray<ClaudeSessionSummary> {
  const root = NodePath.join(claudeConfigDir(), "projects");
  const files: Array<{ file: string; sessionId: string; mtimeMs: number }> = [];
  let folders: string[];
  try {
    folders = NodeFS.readdirSync(root);
  } catch {
    return [];
  }
  for (const folder of folders) {
    const dir = NodePath.join(root, folder);
    let names: string[];
    try {
      names = NodeFS.readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith(".jsonl")) continue;
      const sessionId = name.slice(0, -".jsonl".length);
      if (!SESSION_ID.test(sessionId)) continue;
      const file = NodePath.join(dir, name);
      try {
        files.push({ file, sessionId, mtimeMs: NodeFS.statSync(file).mtimeMs });
      } catch {
        // removed while listing
      }
    }
  }
  files.sort((left, right) => right.mtimeMs - left.mtimeMs);
  const sessions: ClaudeSessionSummary[] = [];
  for (const entry of files) {
    if (sessions.length >= limit) break;
    const cwd = folderFromTranscript(entry.file);
    if (cwd === null || !NodeFS.existsSync(cwd)) continue;
    sessions.push({
      sessionId: entry.sessionId,
      cwd,
      title: titleFromTranscript(entry.file),
      lastActiveAt: new Date(entry.mtimeMs).toISOString(),
    });
  }
  return sessions;
}

/** The name of one session, or null while it has none. */
function readClaudeSessionTitle(input: {
  readonly cwd: string;
  readonly sessionId: string;
}): string | null {
  if (!SESSION_ID.test(input.sessionId)) return null;
  return titleFromTranscript(claudeTranscriptFile(input));
}

export function installCc3ClaudeSession(): void {
  Electron.ipcMain.removeHandler(CC3_CLAUDE_SESSION_CHANNEL);
  Electron.ipcMain.handle(
    CC3_CLAUDE_SESSION_CHANNEL,
    (_event, request: { cwd?: unknown; sessionId?: unknown }) => {
      const cwd = typeof request?.cwd === "string" ? request.cwd : "";
      const sessionId = typeof request?.sessionId === "string" ? request.sessionId : "";
      return cwd && sessionId ? readClaudeSessionTitle({ cwd, sessionId }) : null;
    },
  );
  Electron.ipcMain.removeHandler(CC3_CLAUDE_SESSIONS_CHANNEL);
  Electron.ipcMain.handle(CC3_CLAUDE_SESSIONS_CHANNEL, (_event, request: { limit?: unknown }) => {
    const requested = typeof request?.limit === "number" ? request.limit : 200;
    return listClaudeSessions(Math.min(Math.max(requested, 1), 500));
  });
}
