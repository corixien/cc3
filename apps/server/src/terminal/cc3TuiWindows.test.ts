// @effect-diagnostics nodeBuiltinImport:off -- Git Bash helper and its tests run plain Node code outside Effect.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vitest";

import { resolveGitBashPath } from "./cc3TuiWindows.ts";

describe("resolveGitBashPath", () => {
  it("uses CLAUDE_CODE_GIT_BASH_PATH when it points at an existing file", () => {
    const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "cc3-bash-"));
    const bash = NodePath.join(dir, "bash.exe");
    NodeFS.writeFileSync(bash, "");
    expect(resolveGitBashPath({ CLAUDE_CODE_GIT_BASH_PATH: bash })).toBe(bash);
  });

  // oxlint-disable-next-line t3code/no-global-process-runtime -- a plain Node test that picks the local shell, not Effect code
  it.skipIf(process.platform !== "win32")(
    "finds bash next to git on PATH (<git>\\cmd\\git.exe -> <git>\\bin\\bash.exe)",
    () => {
      const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "cc3-git-"));
      NodeFS.mkdirSync(NodePath.join(root, "cmd"));
      NodeFS.mkdirSync(NodePath.join(root, "bin"));
      NodeFS.writeFileSync(NodePath.join(root, "cmd", "git.exe"), "");
      NodeFS.writeFileSync(NodePath.join(root, "bin", "bash.exe"), "");
      const found = resolveGitBashPath({ PATH: NodePath.join(root, "cmd") });
      expect(found?.toLowerCase()).toBe(NodePath.join(root, "bin", "bash.exe").toLowerCase());
    },
  );

  it("returns null when Git is not installed", () => {
    expect(resolveGitBashPath({ PATH: "", LOCALAPPDATA: "", ProgramFiles: "" })).toBeNull();
  });
});
