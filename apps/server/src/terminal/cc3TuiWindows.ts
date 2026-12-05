// @effect-diagnostics nodeBuiltinImport:off -- Git Bash helper and its tests run plain Node code outside Effect.
// CC3: Windows runs the Claude TUI in Git Bash, the shell Claude Code itself requires there.
// The launch script and shims are the POSIX ones; only the shell and the native paths differ.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const GIT_BASH_RELATIVE = NodePath.win32.join("bin", "bash.exe");

function existingFile(path: string | undefined): string | null {
  return path && NodeFS.existsSync(path) ? path : null;
}

/** The Git for Windows bash that Claude Code uses, or null when Git is not installed. */
export function resolveGitBashPath(env: NodeJS.ProcessEnv): string | null {
  const configured = existingFile(env.CLAUDE_CODE_GIT_BASH_PATH?.trim());
  if (configured !== null) return configured;

  for (const root of [
    env.ProgramFiles,
    env.ProgramW6432,
    env.LOCALAPPDATA && NodePath.win32.join(env.LOCALAPPDATA, "Programs", "Git"),
  ]) {
    const found = existingFile(root && NodePath.win32.join(root, "bin", "bash.exe"));
    if (found !== null) return found;
  }

  // Git on PATH is `<git>\cmd\git.exe` (or `<git>\mingw64\bin\git.exe`); bash sits in `<git>\bin`.
  for (const directory of (env.PATH ?? env.Path ?? "").split(";")) {
    if (
      directory.length === 0 ||
      existingFile(NodePath.win32.join(directory, "git.exe")) === null
    ) {
      continue;
    }
    const found = existingFile(NodePath.win32.join(directory, "..", GIT_BASH_RELATIVE));
    if (found !== null) return NodePath.win32.normalize(found);
  }
  return null;
}

/** Makes the launch script see the same Git Bash that the server started it with. */
export function cc3TuiWindowsScript(gitBashPath: string, script: string): string {
  return [
    `export CLAUDE_CODE_GIT_BASH_PATH='${gitBashPath.replaceAll("'", "'\\''")}'`,
    script,
  ].join("\n");
}
