// CC3: keeps the chat list in step with Claude Code. Every session on this machine becomes a chat whose
// id is the session id, so the TUI resumes that session. Chats CC3 started already use their session id.
import { useEffect } from "react";
import {
  DEFAULT_MODEL_BY_PROVIDER,
  ProviderDriverKind,
  ProviderInstanceId,
  ThreadId,
  type ModelSelection,
  type ProjectId,
} from "@t3tools/contracts";
import { findProjectByPath } from "@t3tools/client-runtime/state/projects";

import { useStableCallback } from "../hooks/useStableCallback";
import { newProjectId } from "../lib/utils";
import { DEFAULT_INTERACTION_MODE, DEFAULT_RUNTIME_MODE } from "../types";
import { useProjects, useThreadShells } from "../state/entities";
import { usePrimaryEnvironmentId } from "../state/environments";
import { projectEnvironment } from "../state/projects";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";

const SYNC_INTERVAL_MS = 60_000;
const SESSIONS_PER_SYNC = 300;
const NEW_CHATS_PER_SYNC = 50;
const SYNCED_STORAGE_KEY = "cc3:synced-claude-sessions";
const CLAUDE_DRIVER = ProviderDriverKind.make("claudeAgent");
const CLAUDE_INSTANCE = ProviderInstanceId.make("claudeAgent");
const MAX_TITLE_LENGTH = 80;

/** Sessions already turned into chats, so a chat the user deleted does not come back. */
function readSynced(): Set<string> {
  try {
    const parsed: unknown = JSON.parse(
      globalThis.localStorage?.getItem(SYNCED_STORAGE_KEY) ?? "[]",
    );
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function writeSynced(ids: ReadonlySet<string>) {
  try {
    globalThis.localStorage?.setItem(SYNCED_STORAGE_KEY, JSON.stringify([...ids].slice(-5000)));
  } catch {
    // storage unavailable: the sync simply runs again next time
  }
}

const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

export function Cc3ClaudeSessionSync() {
  const environmentId = usePrimaryEnvironmentId();
  const projects = useProjects();
  const shells = useThreadShells();
  const createProject = useAtomCommand(projectEnvironment.create, { reportFailure: false });
  const createThread = useAtomCommand(threadEnvironment.create, { reportFailure: false });

  const sync = useStableCallback(async () => {
    const bridge = window.desktopBridge;
    if (!bridge || environmentId === null) return;
    const sessions = await bridge.claudeSessions({ limit: SESSIONS_PER_SYNC });
    const known = new Set(shells.map((shell) => shell.id as string));
    const synced = readSynced();
    const projectIds = new Map<string, ProjectId>();
    let created = 0;

    for (const session of sessions) {
      if (created >= NEW_CHATS_PER_SYNC) break;
      if (known.has(session.sessionId) || synced.has(session.sessionId)) continue;

      let projectId = projectIds.get(session.cwd);
      if (projectId === undefined) {
        const existing = findProjectByPath(projects, session.cwd);
        if (existing !== undefined) {
          projectId = existing.id;
        } else {
          const nextProjectId = newProjectId();
          const result = await createProject({
            environmentId,
            input: {
              projectId: nextProjectId,
              title: folderName(session.cwd),
              workspaceRoot: session.cwd,
              createWorkspaceRootIfMissing: false,
              defaultModelSelection: null,
            },
          });
          if (result._tag !== "Success") continue;
          projectId = nextProjectId;
        }
        projectIds.set(session.cwd, projectId);
      }

      const modelSelection: ModelSelection = {
        instanceId: CLAUDE_INSTANCE,
        model: DEFAULT_MODEL_BY_PROVIDER[CLAUDE_DRIVER] ?? "claude-opus-5-5",
      };
      const result = await createThread({
        environmentId,
        input: {
          threadId: ThreadId.make(session.sessionId),
          projectId,
          title: (session.title ?? folderName(session.cwd)).slice(0, MAX_TITLE_LENGTH),
          modelSelection,
          runtimeMode: DEFAULT_RUNTIME_MODE,
          interactionMode: DEFAULT_INTERACTION_MODE,
          branch: null,
          worktreePath: null,
        },
      });
      if (result._tag !== "Success") continue;
      synced.add(session.sessionId);
      created += 1;
    }
    if (created > 0) writeSynced(synced);
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the chat list follows Claude's session files on this machine
  useEffect(() => {
    void sync();
    const timer = setInterval(() => void sync(), SYNC_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [sync]);

  return null;
}
