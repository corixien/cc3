// CC3: Claude asks once per folder whether to trust it, and its default answer is "No, exit".
// The TUI is CC3's chat, so CC3 answers that dialog itself when it shows up in the terminal output.
import { ScreenBuffer, answerClaudeStartupDialog } from "../wrapper/ScreenBuffer.ts";

// The TUI drops keys sent while it is still drawing the dialog, so CC3 waits and checks again.
const ANSWER_DELAY_MS = 1_500;
const MAX_ANSWERS = 3;

export interface TuiStartupDialogAnswerer {
  readonly push: (data: string) => Promise<void>;
  readonly dispose: () => void;
}

export function makeTuiStartupDialogAnswerer(
  write: (data: string) => void,
  options: { readonly answerDelayMs?: number } = {},
): TuiStartupDialogAnswerer {
  const answerDelayMs = options.answerDelayMs ?? ANSWER_DELAY_MS;
  const screen = new ScreenBuffer();
  let answers = 0;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<void> = Promise.resolve();

  const answerIfShown = () => {
    timer = undefined;
    if (disposed || answers >= MAX_ANSWERS) return;
    const answer = answerClaudeStartupDialog(screen.tail);
    if (answer === undefined) return;
    answers += 1;
    write(answer);
    timer = setTimeout(answerIfShown, answerDelayMs);
  };

  return {
    push(data) {
      queue = queue.then(async () => {
        if (disposed) return;
        await screen.settle(data);
        if (timer === undefined && answerClaudeStartupDialog(screen.tail) !== undefined) {
          timer = setTimeout(answerIfShown, answerDelayMs);
        }
      });
      return queue;
    },
    dispose() {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      screen.dispose();
    },
  };
}
