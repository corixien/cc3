// CC3: shown over the Claude TUI while Claude starts (about 10 s). The TUI takes over once Claude is on screen.
import { useEffect, useState } from "react";

// Starting Claude can be slow; after this the TUI is shown even if the welcome text was not seen.
const GIVE_UP_AFTER_MS = 30_000;
const DOT_INTERVAL_MS = 500;

export function ClaudeStartingIndicator(props: { readonly onTimeout: () => void }) {
  const [dots, setDots] = useState(1);
  const { onTimeout } = props;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the dots and the give-up timer run only while Claude starts
  useEffect(() => {
    const tick = setInterval(() => setDots((count) => (count % 3) + 1), DOT_INTERVAL_MS);
    const giveUp = setTimeout(onTimeout, GIVE_UP_AFTER_MS);
    return () => {
      clearInterval(tick);
      clearTimeout(giveUp);
    };
  }, [onTimeout]);

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black" role="status">
      <span className="font-mono text-sm text-muted-foreground">CC3{".".repeat(dots)}</span>
    </div>
  );
}
