// @effect-diagnostics nodeBuiltinImport:off -- a short file read in an IPC handler, outside Effect.
// CC3: the name Claude Code shows for a session. Claude writes it into the session transcript
// (`aiTitle`, or `customTitle` after /rename); the chat in the sidebar takes it from there.
import * as Electron from "electron";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const CC3_CLAUDE_SESSION_CHANNEL = "cc3:claude-session";

const SESSION_ID = /^[0-9a-f-]{36}$/i;
// Titles sit near the end of a long transcript; a tail keeps the read small.
const TAIL_BYTES = 512 * 1024;

function claudeTranscriptFile(input: { readonly cwd: string; readonly sessionId: string }) {
  const configDir = process.env.CLAUDE_CONFIG_DIR ?? NodePath.join(NodeOS.homedir(), ".claude");
  const project = input.cwd.replace(/[^a-zA-Z0-9]/g, "-");
  return NodePath.join(configDir, "projects", project, `${input.sessionId}.jsonl`);
}

/** The newest custom title, else the newest AI title, or null while the session has none. */
function readClaudeSessionTitle(input: {
  readonly cwd: string;
  readonly sessionId: string;
}): string | null {
  if (!SESSION_ID.test(input.sessionId)) return null;
  let text: string;
  try {
    const file = claudeTranscriptFile(input);
    const size = NodeFS.statSync(file).size;
    const length = Math.min(size, TAIL_BYTES);
    const buffer = Buffer.alloc(length);
    const fd = NodeFS.openSync(file, "r");
    try {
      NodeFS.readSync(fd, buffer, 0, length, size - length);
    } finally {
      NodeFS.closeSync(fd);
    }
    text = buffer.toString("utf8");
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
}
