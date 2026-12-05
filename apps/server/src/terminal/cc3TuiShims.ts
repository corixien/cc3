// CC3: helper commands the Claude TUI gets on its PATH, plus the instructions that tell Claude about them.
// They talk to CC3 through an OSC sequence on the TTY (client side) or the terminal history files.
// Git Bash on Windows (ConPTY) has /dev/cons* instead of /dev/pts/*, and paths must be native there.
const NATIVE_PATH = String.raw`native() { cygpath -w "$1" 2>/dev/null || printf %s "$1"; }`;

export const CC3_TUI_SHIMS: Readonly<Record<string, string>> = {
  "cc3-tty": String.raw`#!/bin/sh
p=$PPID
while [ -n "$p" ] && [ "$p" -gt 1 ]; do
  for fd in 0 1 2; do
    t=$(readlink "/proc/$p/fd/$fd" 2>/dev/null)
    case "$t" in /dev/pts/*|/dev/cons*) echo "$t"; exit 0 ;; esac
  done
  p=$(awk '{print $4}' "/proc/$p/stat" 2>/dev/null)
done
echo /dev/tty
`,
  "cc3-cwd": String.raw`#!/bin/sh
${NATIVE_PATH}
in=$(cat)
cwd=$(printf %s "$in" | sed -n 's/.*"cwd" *: *"\([^"]*\)".*/\1/p' | head -n 1 | sed 's#\\\\#/#g')
cmd=$(printf %s "$in" | sed -n 's/.*"command" *: *"\(\([^"\\]\|\\.\)*\)".*/\1/p' | head -n 1)
c="$cwd"
if printf %s "$cmd" | grep -qE '(^|[;&| ])cd( |$|;|&|[|])'; then
  dest=$(printf %s "$cmd" | grep -oE '(^|[;&| ])cd( +[^;&|]*)?' | tail -n 1 | sed -E 's/^[;&| ]*cd *//' | tr -d "\"'\\\\" | sed -E 's/ +$//')
  case "$dest" in
    "") d="$HOME" ;;
    "~"*) d="$HOME$(printf %s "$dest" | cut -c2-)" ;;
    /*) d="$dest" ;;
    *) d="$cwd/$dest" ;;
  esac
  [ -d "$d" ] && c=$(cd "$d" && pwd -P)
fi
if printf %s "$cmd" | grep -qE '(^|[;&|( ])(git|gh)( |$)'; then
  printf '\033]777;cc3-git;1\007' > "$(cc3-tty)"
fi
[ -n "$c" ] || exit 0
c=$(native "$c")
printf '\033]777;cc3-cwd;%s\007' "$(printf %s "$c" | base64 -w0)" > "$(cc3-tty)"
`,
  "cc3-cwd-watch": String.raw`#!/bin/sh
${NATIVE_PATH}
pid="$1"; tty="$2"; last=
while [ -d "/proc/$pid" ]; do
  c=$(native "$(readlink "/proc/$pid/cwd")")
  if [ "$c" != "$last" ]; then
    last="$c"
    printf '\033]777;cc3-cwd;%s\007' "$(printf %s "$c" | base64 -w0)" > "$tty"
  fi
  sleep 1
done
`,
  "xdg-open": String.raw`#!/bin/sh
printf '\033]777;cc3-open;%s\007' "$1" > "$(cc3-tty)"
`,
  "cc3-terminal": String.raw`#!/bin/sh
[ $# -gt 0 ] || { echo "usage: cc3-terminal <command>" >&2; exit 2; }
printf '\033]777;cc3-term;%s\007' "$(printf %s "$*" | base64 -w0)" > "$(cc3-tty)"
echo "Command typed into CC3's terminal. It is not run until the user presses Enter. Read the result with cc3-terminal-output."
`,
  "cc3-open-file": String.raw`#!/bin/sh
${NATIVE_PATH}
[ $# -gt 0 ] || { echo "usage: cc3-open-file <path>[:line]" >&2; exit 2; }
case "$1" in /*) p="$1" ;; *) p="$PWD/$1" ;; esac
p=$(native "$p")
printf '\033]777;cc3-file;%s\007' "$(printf %s "$p" | base64 -w0)" > "$(cc3-tty)"
echo "Opened in CC3's file viewer."
`,
  "cc3-terminal-output": String.raw`#!/bin/sh
b64() { printf %s "$1" | base64 -w0 | tr '+/' '-_' | tr -d '='; }
h="$HOME/.t3"; [ -n "$T3CODE_HOME" ] && h="$T3CODE_HOME"
n=60; [ -n "$1" ] && n="$1"
f=$(ls -t "$h"/*/logs/terminals/terminal_$(b64 "$CC3_TUI_SESSION")_$(b64 term-1).log 2>/dev/null | head -1)
[ -n "$f" ] || { echo "CC3's terminal has no output yet."; exit 1; }
tail -c 30000 "$f" | LC_ALL=C sed -e 's/\x1b\[[0-9;?<>=]*[ -\/]*[@-~]//g' -e 's/\x1b\][^\x07]*\x07//g' | tr -d '\r' | tail -n "$n"
`,
};

export const CC3_TUI_SYSTEM_PROMPT = `You are running inside CC3, a desktop app that shows you as a terminal next to a built-in browser, file browser and a separate terminal drawer. Cooperate with it:
- To show a website or open a URL, use the built-in browser: the mcp__cc3__preview_open tool with \`open: true\` (so the browser panel comes to the front), then preview_navigate/snapshot as needed. Never launch an external browser.
- When a command needs the user (sudo, passwords, interactive prompts), do not run it yourself: run \`cc3-terminal "<command>"\`, which types it into CC3's terminal drawer without running it, and ask the user to press Enter. Afterwards read what happened with \`cc3-terminal-output [lines]\`.
- To show the user a file (code, document, image, video, PDF, presentation), run \`cc3-open-file <path>\`: it opens in CC3's file viewer. Do this whenever you want the user to look at a file.
- Everything else you run through your normal shell tools.`;
