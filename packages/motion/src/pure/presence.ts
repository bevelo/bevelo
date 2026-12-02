// Presence as a pure state machine: one element's four states, and a keyed group of
// them. No DOM and no clock. The live layer runs each phase's visuals and reports the
// end of a run as a `settled` event that names the phase it finished, so a settle that
// arrives after the state moved on is a no-op instead of a jump.
//
// @experimental — may change in any minor release.

/** Where one element is in its mount lifecycle. Every state except `closed` is mounted. */
export type PresenceState = "closed" | "entering" | "open" | "exiting";

/** What moves a presence: the host's wish (`show`, `hide`) or the end of a phase's run. */
export type PresenceEvent =
  | { readonly type: "show" }
  | { readonly type: "hide" }
  | { readonly type: "settled"; readonly phase: "entering" | "exiting" };

/**
 * The single-element transition table: closed-show->entering; entering-settled(entering)->open;
 * entering|open-hide->exiting; exiting-show->entering; exiting-settled(exiting)->closed.
 * Anything else returns `state` itself, so a stale settle or a repeated wish changes nothing.
 */
export function presenceStep(state: PresenceState, event: PresenceEvent): PresenceState {
  switch (event.type) {
    case "show":
      return state === "closed" || state === "exiting" ? "entering" : state;
    case "hide":
      return state === "entering" || state === "open" ? "exiting" : state;
    case "settled":
      if (event.phase !== state) return state;
      return state === "entering" ? "open" : "closed";
  }
}

/**
 * How a group orders exits against enters.
 * - `sync`: enters and exits run together.
 * - `wait`: a new key stays `closed` until no entry is exiting.
 * - `popLayout`: like `sync`; the live layer takes exiting elements out of flow.
 */
export type PresenceMode = "sync" | "wait" | "popLayout";

/** One keyed member of a group. */
export interface PresenceGroupEntry {
  readonly key: string;
  readonly state: PresenceState;
}

/**
 * A keyed group in render order. An entry whose exit settled is removed; a `closed`
 * entry is a new key that `wait` mode holds back.
 */
export interface PresenceGroupState {
  readonly mode: PresenceMode;
  readonly entries: readonly PresenceGroupEntry[];
}

/** What moves a group: the host's current keys, or one entry's settled run. */
export type PresenceGroupEvent =
  | { readonly type: "sync"; readonly keys: readonly string[] }
  | { readonly type: "settled"; readonly key: string; readonly phase: "entering" | "exiting" };

/**
 * The group reducer. `sync` makes the entries follow `keys`: a missing key starts its exit and
 * keeps its place after its last surviving neighbour, a returning key reverses its exit, a new key
 * enters. `wait` mode holds new keys `closed` until nothing exits. `settled` runs
 * {@link presenceStep} on one entry and drops it once its exit settled. Returns `state` itself when
 * nothing changed.
 */
export function presenceGroupStep(state: PresenceGroupState, event: PresenceGroupEvent): PresenceGroupState {
  const entries = event.type === "sync" ? syncEntries(state.entries, event.keys) : settleEntry(state.entries, event);
  return finish(state, entries);
}

function syncEntries(entries: readonly PresenceGroupEntry[], keys: readonly string[]): PresenceGroupEntry[] {
  const wanted = new Set(keys);
  const previous = new Map<string, PresenceGroupEntry>();
  for (const entry of entries) previous.set(entry.key, entry);

  // Each departing entry is pinned after the nearest earlier entry that survives, so an
  // exit animates where it was instead of jumping to the end of the list.
  const leading: PresenceGroupEntry[] = [];
  const after = new Map<string, PresenceGroupEntry[]>();
  let anchor: string | null = null;
  for (const entry of entries) {
    if (wanted.has(entry.key)) {
      anchor = entry.key;
      continue;
    }
    // A held key that never mounted has nothing to animate out.
    if (entry.state === "closed") continue;
    const leaving: PresenceGroupEntry = { key: entry.key, state: presenceStep(entry.state, { type: "hide" }) };
    if (anchor === null) {
      leading.push(leaving);
      continue;
    }
    const pinned = after.get(anchor);
    if (pinned === undefined) after.set(anchor, [leaving]);
    else pinned.push(leaving);
  }

  const next: PresenceGroupEntry[] = leading;
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    const prior = previous.get(key);
    // A new key enters; `finish` holds it back in wait mode.
    next.push(prior === undefined ? { key, state: "entering" } : { key, state: presenceStep(prior.state, { type: "show" }) });
    const pinned = after.get(key);
    if (pinned !== undefined) next.push(...pinned);
  }
  return next;
}

function settleEntry(
  entries: readonly PresenceGroupEntry[],
  event: { readonly key: string; readonly phase: "entering" | "exiting" },
): PresenceGroupEntry[] {
  const next: PresenceGroupEntry[] = [];
  for (const entry of entries) {
    if (entry.key !== event.key) {
      next.push(entry);
      continue;
    }
    const state = presenceStep(entry.state, { type: "settled", phase: event.phase });
    // A closed entry here finished its exit: it leaves the group. A held `closed` entry
    // cannot reach this branch, because presenceStep ignores a settle for another phase.
    if (state === "closed" && entry.state === "exiting") continue;
    next.push(state === entry.state ? entry : { key: entry.key, state });
  }
  return next;
}

/** Applies the wait-mode hold, then returns `state` itself when no entry changed. */
function finish(state: PresenceGroupState, candidate: PresenceGroupEntry[]): PresenceGroupState {
  const before = new Map<string, PresenceGroupEntry>();
  for (const entry of state.entries) before.set(entry.key, entry);
  let entries = candidate;
  if (state.mode === "wait") {
    const exiting = entries.some((entry) => entry.state === "exiting");
    entries = entries.map((entry) => {
      const isNew = !before.has(entry.key) || before.get(entry.key)!.state === "closed";
      if (!isNew || (entry.state !== "entering" && entry.state !== "closed")) return entry;
      const held: PresenceState = exiting ? "closed" : "entering";
      return held === entry.state ? entry : { key: entry.key, state: held };
    });
  }
  // Keep the identity of every unchanged entry, and of the whole state when nothing moved.
  let changed = entries.length !== state.entries.length;
  const reused = entries.map((entry, index) => {
    const prior = before.get(entry.key);
    if (state.entries[index]?.key !== entry.key) changed = true;
    if (prior !== undefined && prior.state === entry.state) return prior;
    changed = true;
    return entry;
  });
  return changed ? { mode: state.mode, entries: reused } : state;
}
