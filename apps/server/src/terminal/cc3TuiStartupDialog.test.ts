import { describe, expect, it } from "vitest";

import { makeTuiStartupDialogAnswerer } from "./cc3TuiStartupDialog.ts";

const TRUST_DIALOG = [
  " Accessing workspace:",
  " C:\\Users\\Mateo",
  " Quick safety check: Is this a project you created or one you trust?",
  " ❯ No, exit",
  "   Yes, I trust this folder",
  " Enter to confirm · Esc to cancel",
].join("\r\n");

/** Feeds the output in chunks and resolves with the first answer the TUI receives. */
async function firstAnswer(chunks: ReadonlyArray<string>): Promise<string> {
  let resolveAnswer: (answer: string) => void = () => undefined;
  const answered = new Promise<string>((resolve) => (resolveAnswer = resolve));
  const answerer = makeTuiStartupDialogAnswerer(resolveAnswer, { answerDelayMs: 0 });
  for (const chunk of chunks) await answerer.push(chunk);
  const answer = await answered;
  answerer.dispose();
  return answer;
}

describe("makeTuiStartupDialogAnswerer", () => {
  it("moves down to 'Yes, I trust this folder' and confirms", async () => {
    expect(await firstAnswer([TRUST_DIALOG])).toBe("\x1b[B\r");
  });

  it("still answers when the dialog arrives in small chunks", async () => {
    const chunks = TRUST_DIALOG.match(/[\s\S]{1,16}/g) ?? [];
    expect(await firstAnswer(chunks)).toBe("\x1b[B\r");
  });

  it("answers nothing when no dialog is on screen", async () => {
    const written: string[] = [];
    const answerer = makeTuiStartupDialogAnswerer((data) => written.push(data), {
      answerDelayMs: 0,
    });
    await answerer.push("hello from the TUI\r\n");
    answerer.dispose();
    expect(written).toEqual([]);
  });
});
