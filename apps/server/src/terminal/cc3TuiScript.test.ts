// @effect-diagnostics nodeBuiltinImport:off -- Git Bash helper and its tests run plain Node code outside Effect.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vitest";

import { CC3_CLAUDE_TUI_SCRIPT } from "./Manager.ts";
import { resolveGitBashPath } from "./cc3TuiWindows.ts";

// Windows runs the same script in Git Bash, the shell the TUI uses there.
const SHELL =
  // oxlint-disable-next-line t3code/no-global-process-runtime -- a plain Node test that picks the local shell, not Effect code
  process.platform === "win32" ? (resolveGitBashPath(process.env) ?? "bash") : "/bin/sh";

function runScript(env: Record<string, string>) {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "cc3-tui-"));
  const bin = NodePath.join(dir, "fake-claude");
  NodeFS.writeFileSync(bin, '#!/bin/sh\nfor a in "$@"; do printf "%s\\n" "$a"; done\n', {
    mode: 0o755,
  });
  const out = NodeChildProcess.execFileSync(SHELL, ["-c", CC3_CLAUDE_TUI_SCRIPT], {
    env: {
      PATH: "/usr/bin:/bin",
      HOME: dir,
      XDG_RUNTIME_DIR: dir,
      CLAUDE_CONFIG_DIR: dir,
      CC3_TUI_BIN: bin,
      CC3_TUI_SESSION: "abc",
      ...env,
    },
    encoding: "utf8",
  });
  return { dir, args: out.split("\n") };
}

describe("CC3 Claude TUI launch script", () => {
  it("passes flags as separate arguments and writes the helper commands", () => {
    const { dir, args } = runScript({
      CC3_TUI_SKIP_PERMISSIONS: "1",
      CC3_TUI_MCP_CONFIG: '{"mcpServers":{"cc3":{"headers":{"Authorization":"Bearer x y"}}}}',
    });
    expect(args).toContain("--dangerously-skip-permissions");
    expect(args).toContain('{"mcpServers":{"cc3":{"headers":{"Authorization":"Bearer x y"}}}}');
    expect(args).toContain("--append-system-prompt");
    expect(args.join("\n")).toContain("cc3-terminal");
    expect(args).toContain("--session-id");
    // NTFS has no Unix mode bits; Git Bash runs the shims it made executable with chmod.
    // oxlint-disable-next-line t3code/no-global-process-runtime -- a plain Node test that picks the local shell, not Effect code
    if (process.platform !== "win32") {
      for (const name of ["xdg-open", "cc3-terminal", "cc3-terminal-output"]) {
        expect(NodeFS.statSync(NodePath.join(dir, "cc3-bin", name)).mode & 0o111).not.toBe(0);
      }
    }
  });
});
