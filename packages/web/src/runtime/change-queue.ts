// The change queue: one delivery per write, and never a nested one.
//
// A property setter and an attribute callback are the same event seen twice. A
// setter reflects its value onto the attribute (so CSS and markup agree), and
// the attribute callback that follows would deliver a second update for one
// write; a component that writes its own host element from inside `update`
// would deliver an update from inside an update.
//
// So writes ask for a delivery instead of performing one. The first ask drains
// immediately — the adapter keeps the synchronous contract the existing tests
// and a host's `el.label = "x"; read()` sequence rely on — and an ask that
// arrives while a delivery is running only marks the queue dirty, which the
// running drain picks up on its next round. Re-entrancy is therefore impossible
// by construction rather than by a flag at each call site. The rejected
// alternative is a microtask batch: it would make a setter asynchronous, and
// every test that writes a property and reads the DOM in the next line would
// have to await a tick that is not part of the element's contract.
//
// @experimental — the web distribution's shape may change in any minor release.

export interface ChangeQueue {
  /** Ask for a delivery: now, unless one is already running. */
  request(): void;
  /** Whether a delivery is running, so a caller can tell folded writes apart. */
  readonly delivering: boolean;
}

/**
 * Creates the queue around `deliver`.
 *
 * `limit` bounds the rounds one drain may take. A component that answers every
 * update by writing its host element back is a loop, not a slow path; throwing
 * names the component's bug at the write that closed the cycle instead of
 * hanging the page.
 */
export function createChangeQueue(deliver: () => void, limit = 100): ChangeQueue {
  let delivering = false;
  let dirty = false;
  return {
    get delivering(): boolean {
      return delivering;
    },
    request(): void {
      if (delivering) {
        dirty = true;
        return;
      }
      delivering = true;
      try {
        let rounds = 0;
        dirty = true;
        while (dirty) {
          if (rounds >= limit) {
            throw new Error(
              `[ui-kit] an element kept writing props while delivering them (${String(rounds)} rounds): a write during ` +
                "update() that writes again is a loop the component owns.",
            );
          }
          rounds += 1;
          dirty = false;
          deliver();
        }
      } finally {
        delivering = false;
        dirty = false;
      }
    },
  };
}
