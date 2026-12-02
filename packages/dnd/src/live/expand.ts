// Hover-to-expand for tree zones, opt-in: the coordinator reports the row the preview rests
// on, and this turns a long enough rest into an expand.

/**
 * A tree zone's `expand`: calls `onExpand` once the preview has rested on the same row for
 * `afterMs`. Any other row, or none, restarts the wait.
 */
export function expandAfter(afterMs: number, onExpand: (key: string) => void): (key: string | null) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (key) => {
    clearTimeout(timer);
    if (key !== null) timer = setTimeout(() => onExpand(key), afterMs);
  };
}
