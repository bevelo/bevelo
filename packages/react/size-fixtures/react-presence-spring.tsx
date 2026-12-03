// A sheet that springs in and out through usePresence and springRunner.

import type { JSX } from "react";
import { springRunner } from "@bevelo/motion/spring-value";
import { usePresence } from "@bevelo/react/presence";

const runner = springRunner({
  spring: { stiffness: 420, damping: 32 },
  write: (el, progress) => (el as HTMLElement).style.setProperty("--p", String(progress)),
});

export function Sheet({ open }: { open: boolean }): JSX.Element | null {
  const presence = usePresence(open, { runner });
  return presence.mounted ? <div ref={presence.ref} data-state={presence.state} className="sheet" /> : null;
}
