// CC3: shown over the Claude TUI while Claude starts (about 10 s). The TUI takes over once Claude is on screen.
import { useEffect, useState } from "react";

// Starting Claude can be slow; after this the TUI is shown even if the welcome text was not seen.
const GIVE_UP_AFTER_MS = 30_000;
// The frames change in steps rather than with a running CSS animation, so the GPU stays idle.
const FRAME_INTERVAL_MS = 110;
const FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const;

export function ClaudeStartingIndicator(props: { readonly onTimeout: () => void }) {
  const [frame, setFrame] = useState(0);
  const { onTimeout } = props;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the frame and the give-up timer run only while Claude starts
  useEffect(() => {
    const tick = setInterval(
      () => setFrame((count) => (count + 1) % FRAMES.length),
      FRAME_INTERVAL_MS,
    );
    const giveUp = setTimeout(onTimeout, GIVE_UP_AFTER_MS);
    return () => {
      clearInterval(tick);
      clearTimeout(giveUp);
    };
  }, [onTimeout]);

  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black"
      role="status"
    >
      <span className="font-mono text-2xl font-semibold tracking-widest text-white">CC3</span>
      <span className="font-mono text-2xl text-white" aria-hidden="true">
        {FRAMES[frame]}
      </span>
    </div>
  );
}
