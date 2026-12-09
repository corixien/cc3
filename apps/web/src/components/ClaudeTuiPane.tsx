// CC3 experiment: the chat area of a Claude thread is the real Claude Code TUI in a terminal.
// The thread still exists on the server, so the sidebar, project, files and browser work as before.
import {
  type EnvironmentId,
  type ModelSelection,
  type ProjectId,
  type ResolvedKeybindingsConfig,
  type RuntimeMode,
  type ThreadId,
} from "@t3tools/contracts";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { openCommandPalette } from "../commandPaletteBus";
import { bumpGitActivity } from "../githubActivity";
import { getClaudeCwd, normalizeCwd, setClaudeCwd } from "../claudeCwd";
import { useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import {
  CLAUDE_TUI_TERMINAL_ID,
  DEFAULT_INTERACTION_MODE,
  DEFAULT_THREAD_TERMINAL_ID,
} from "../types";
import { selectThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";
import { revealThreadTerminal } from "../lib/revealThreadTerminal";
import { terminalEnvironment } from "../state/terminal";
import { useAtomCommand } from "../state/use-atom-command";
import { finalizePromotedDraftThreadByRef } from "../composerDraftStore";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { useStableCallback } from "../hooks/useStableCallback";

const SESSION_TITLE_POLL_MS = 3_000;
import { useClientSettings } from "../hooks/useSettings";
import { Button } from "./ui/button";
import { TerminalViewport } from "./ThreadTerminalDrawer";
import { ClaudeStartingIndicator } from "./ClaudeStartingIndicator";

export interface ClaudeTuiPaneProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
  readonly isDraft: boolean;
  readonly cwd: string;
  readonly worktreePath: string | null;
  readonly branch: string | null;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly onNewChat: () => void;
}

const THEME_VARIABLES = {
  "--terminal-background": "#000000",
  "--terminal-foreground": "#e8e8e8",
  "--terminal-cursor": "#e8e8e8",
} as React.CSSProperties;

export function ClaudeTuiPane(props: ClaudeTuiPaneProps) {
  const gt = useGT();
  const { environmentId, threadId, isDraft } = props;
  const createThread = useOrchestrationCommand(threadEnvironment.create, {
    reportFailure: true,
  });
  const skipPermissions = useClientSettings((settings) => settings.claudeSkipPermissions);
  const updateMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const lastTitleRef = useRef<string | null>(null);
  const [fontReady, setFontReady] = useState(false);
  const [threadReady, setThreadReady] = useState(!isDraft);
  const [exited, setExited] = useState(false);
  const [claudeReady, setClaudeReady] = useState(false);
  const [restarts, setRestarts] = useState(0);
  const createdRef = useRef(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the terminal measures its cells, so the font must be loaded first.
  useEffect(() => {
    void Promise.all([
      document.fonts.load('16px "CC3 Mono"'),
      document.fonts.load('bold 16px "CC3 Mono"'),
    ])
      .catch(() => undefined)
      .then(() => setFontReady(true));
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a draft needs its server thread before the TUI starts, so the chat shows up in the sidebar.
  useEffect(() => {
    // The provider list may still be loading, when the default selection has no model yet.
    if (!isDraft || createdRef.current || !props.modelSelection.model) return;
    createdRef.current = true;
    void createThread({
      environmentId,
      input: {
        threadId,
        projectId: props.projectId,
        title: gt("Claude"),
        modelSelection: props.modelSelection,
        runtimeMode: props.runtimeMode,
        interactionMode: DEFAULT_INTERACTION_MODE,
        branch: props.branch,
        worktreePath: props.worktreePath,
      },
    }).then((result) => {
      if (result._tag === "Success") {
        setThreadReady(true);
        finalizePromotedDraftThreadByRef(scopeThreadRef(environmentId, threadId));
      } else {
        createdRef.current = false;
      }
    });
  });

  // Claude sets the terminal title to its session summary; the chat list shows it.
  // The welcome box names Claude; the cells around the name can move, so the match is loose.
  const handleOutput = useStableCallback((data: string) => {
    if (!claudeReady && /Claude[\s\S]{0,200}?Code/.test(data)) setClaudeReady(true);
  });
  const giveUpWaiting = useStableCallback(() => setClaudeReady(true));
  // CC3: the sidebar shows the name Claude Code gives the session. Claude sets it after the first
  // turns and on /rename, so the transcript is read again every few seconds.
  const syncSessionTitle = useStableCallback(() => {
    void window.desktopBridge
      ?.claudeSessionTitle({ cwd: props.cwd, sessionId: threadId })
      .then((title) => {
        if (!title || title === lastTitleRef.current) return;
        lastTitleRef.current = title;
        void updateMetadata({ environmentId, input: { threadId, title } });
      });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls the session file while the chat is open
  useEffect(() => {
    if (!threadReady) return;
    syncSessionTitle();
    const timer = setInterval(syncSessionTitle, SESSION_TITLE_POLL_MS);
    return () => clearInterval(timer);
  }, [threadReady, syncSessionTitle]);
  const handleTitle = useStableCallback((raw: string) => {
    const title = raw
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .trim()
      .slice(0, 80);
    // The shell sets its own path as the title before Claude starts; that is not a chat title.
    if (
      !threadReady ||
      title.length === 0 ||
      /^claude( code)?$/i.test(title) ||
      /^[A-Za-z]:[\\/]|\.exe$/i.test(title)
    )
      return;
    if (title === lastTitleRef.current) return;
    lastTitleRef.current = title;
    void updateMetadata({ environmentId, input: { threadId, title } });
  });
  // `cc3-terminal` (run by Claude) types a command into the thread's terminal drawer for the user.
  const writeTerminal = useAtomCommand(terminalEnvironment.write, { reportFailure: false });
  const handleTerminalCommand = useStableCallback((command: string) => {
    revealThreadTerminal(scopeThreadRef(environmentId, threadId), DEFAULT_THREAD_TERMINAL_ID);
    // The drawer's shell may still be starting; retry the write briefly.
    const attempt = (remaining: number) => {
      void writeTerminal({
        environmentId,
        input: { threadId, terminalId: DEFAULT_THREAD_TERMINAL_ID, data: command },
      }).then((result) => {
        if (result._tag === "Failure" && remaining > 0) {
          window.setTimeout(() => attempt(remaining - 1), 400);
        }
      });
    };
    window.setTimeout(() => attempt(6), 300);
  });
  // `cc3-open-file` (run by Claude) shows a file in the right panel's file viewer.
  const handleOpenFile = useStableCallback((path: string) => {
    const root = props.cwd.replace(/\/+$/, "");
    const relative = path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
    useRightPanelStore.getState().openFile(scopeThreadRef(environmentId, threadId), relative);
  });
  // Claude's `cd` (reported by the launch script's watcher and hook) moves the file tree. A file panel
  // opened later starts in the folder Claude is in.
  const threadRef = scopeThreadRef(environmentId, threadId);
  const threadKey = scopedThreadKey(threadRef);
  const root = normalizeCwd(props.cwd);
  const showClaudeCwd = (target: string) =>
    useRightPanelStore.getState().openFile(threadRef, target === root ? "." : target);
  const handleCwdChange = useStableCallback((cwd: string) => {
    const target = normalizeCwd(cwd);
    if ((getClaudeCwd(threadKey) ?? root) === target) return;
    setClaudeCwd(threadKey, target);
    const panel = useRightPanelStore.getState();
    const hasFiles = selectThreadRightPanelState(panel.byThreadKey, threadRef).surfaces.some(
      (surface) => surface.kind === "files" || surface.kind === "file",
    );
    if (hasFiles) showClaudeCwd(target);
  });
  const hasPlainFiles = useRightPanelStore((state) =>
    selectThreadRightPanelState(state.byThreadKey, threadRef).surfaces.some(
      (surface) => surface.kind === "files",
    ),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a newly opened file panel shows Claude's current folder instead of the project root
  useEffect(() => {
    const target = getClaudeCwd(threadKey);
    if (hasPlainFiles && target !== undefined && target !== root) showClaudeCwd(target);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- only the panel appearing matters
  }, [hasPlainFiles]);
  const handleSubmitLine = useStableCallback((line: string) => {
    if (line === "/new" || line === "/clear") {
      props.onNewChat();
      return true;
    }
    // Every Claude session is a chat, so the chat search replaces Claude's own picker.
    const resume = /^\/resume(?:\s+(.*))?$/.exec(line.trim());
    if (resume) {
      openCommandPalette({ query: resume[1]?.trim() ?? "" });
      return true;
    }
    // A typed `!cd dir` or `/cd dir` runs without a hook, so move the file tree from the line itself.
    const typed = /^(?:!\s*|\/)cd\s+(\S.*)$/.exec(line.trim());
    if (typed) {
      const dest = typed[1]!.replace(/^["']|["']$/g, "");
      const home = /^\/home\/[^/]+/.exec(props.cwd)?.[0];
      const absolute = dest.startsWith("/")
        ? dest
        : dest.startsWith("~") && home
          ? `${home}${dest.slice(1)}`
          : `${getClaudeCwd(threadKey) ?? root}/${dest}`;
      const parts: string[] = [];
      for (const part of absolute.split("/")) {
        if (part === "..") parts.pop();
        else if (part !== "" && part !== ".") parts.push(part);
      }
      handleCwdChange(`/${parts.join("/")}`);
    }
    return false;
  });

  return (
    <div
      className="relative min-h-0 flex-1 bg-black p-2 pl-3"
      style={THEME_VARIABLES}
      data-claude-tui-pane
    >
      {fontReady && threadReady ? (
        <TerminalViewport
          key={restarts}
          advancedTypography
          threadRef={scopeThreadRef(environmentId, threadId)}
          threadId={threadId}
          terminalId={CLAUDE_TUI_TERMINAL_ID}
          terminalLabel="Claude"
          cwd={props.cwd}
          worktreePath={props.worktreePath}
          runtimeEnv={{
            CC3_TUI_SESSION: threadId,
            ...(skipPermissions ? { CC3_TUI_SKIP_PERMISSIONS: "1" } : {}),
          }}
          providerInstanceId={props.modelSelection.instanceId}
          onSessionExited={() => setExited(true)}
          onTitleChange={handleTitle}
          onOutput={handleOutput}
          onTerminalCommand={handleTerminalCommand}
          onOpenFile={handleOpenFile}
          onCwdChange={handleCwdChange}
          onGitActivity={bumpGitActivity}
          onSubmitLine={handleSubmitLine}
          autoFocus
          visible
          keybindings={props.keybindings}
        />
      ) : null}
      {fontReady && threadReady && !claudeReady && !exited ? (
        <ClaudeStartingIndicator onTimeout={giveUpWaiting} />
      ) : null}
      {exited ? (
        <div className="absolute inset-x-0 bottom-3 flex justify-center">
          <Button
            size="sm"
            onClick={() => {
              setExited(false);
              setClaudeReady(false);
              setRestarts((count) => count + 1);
            }}
          >
            {gt("Restart Claude")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
