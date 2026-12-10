// A trigger menu's session in a text field: the levels it collects, what the
// list shows for the current one, and what a chosen item writes back.
//
// The state machine is editor-independent. The editor owns text, caret,
// geometry, composition state and undo grouping; this module owns trigger and
// argument levels, dismissal memory, loading order, keyboard highlight and the
// edit a choice asks the editor to write. Creation installs nothing: attach()
// is what subscribes to the editor.
//
// Internal module: not a public subpath.

import { createDetails } from "../kernel/details";
import type { ChangeDetails } from "../kernel/details";
import { filterTriggerItems, normalizeTriggerItems } from "../primitives/trigger-menu-logic";
import type { TriggerDefinition, TriggerMenuArgument, TriggerMenuDataItem } from "../primitives/trigger-menu-logic";
import {
  findTriggerMatch,
  mapDismissedMatch,
  triggerArgumentHints,
  triggerLookBehind,
} from "../foundation/text-trigger";
import type { DismissedMatch, TextOffsetRange, TriggerTextMatch } from "../foundation/text-trigger";

/** A field edit or caret move the session follows. */
export type TriggerEditorChange =
  | {
      readonly type: "input";
      /** The range the edit replaced, in offsets from before the edit. */
      readonly range: TextOffsetRange;
      readonly inserted: string;
      /** Whether a person typed, pasted or dictated it. */
      readonly user: boolean;
    }
  | { readonly type: "selection" };

/** What a trigger menu reads and writes through. */
export interface TriggerSessionEditor {
  readonly element: HTMLElement | undefined;
  /** Up to `length` characters before the caret, and where they start. Null while unfocused. */
  textBefore(length: number): { readonly text: string; readonly offset: number } | null;
  /** The caret, or null while the field is unfocused or holds a selection. */
  caret(): number | null;
  /** The box at a text offset, in viewport coordinates. */
  rectAt(offset: number): { readonly x: number; readonly y: number; readonly height: number } | null;
  /** Replaces a range as one undoable step and leaves the caret after it. */
  replace(range: TextOffsetRange, text: string): void;
  subscribe(listener: (change: TriggerEditorChange) => void): () => void;
  composing(): boolean;
  /** Sends what is typed, for an item whose `after` is `"submit"`. */
  submit(): void;
  focus(): void;
}

/** Whether an editor object implements the rich trigger-session seam. */
export function isTriggerSessionEditor(editor: unknown): editor is TriggerSessionEditor {
  if (typeof editor !== "object" || editor === null) return false;
  const candidate = editor as Partial<TriggerSessionEditor>;
  return (
    typeof candidate.textBefore === "function" &&
    typeof candidate.caret === "function" &&
    typeof candidate.rectAt === "function" &&
    typeof candidate.replace === "function" &&
    typeof candidate.subscribe === "function" &&
    typeof candidate.composing === "function" &&
    typeof candidate.submit === "function" &&
    typeof candidate.focus === "function"
  );
}

/** A token a trigger menu's choice becomes, when its host takes tokens. */
export interface TriggerChosenToken {
  readonly type: string | undefined;
  readonly value: string;
  readonly label: string;
  /** The trigger character the choice was made under. */
  readonly trigger: string;
}

/** Writes a chosen token over the match's range. `resolve` settles a pending choice. */
export type TriggerTokenSink = (
  token: TriggerChosenToken,
  options: { readonly range: TextOffsetRange; readonly resolve?: Promise<unknown> | undefined },
) => void;

/** Why a trigger menu opened or closed. */
export type TriggerOpenReason =
  | "input-change"
  | "item-press"
  | "escape-key"
  | "caret-move"
  | "outside-press"
  | "shortcut"
  | "imperative";

/** What the list is loading, if anything. */
export type TriggerLoadStatus = "idle" | "loading" | "error";

/** Where a session stands, as a renderer reads it. */
export interface TriggerSessionState {
  /** Whether the list is on screen. */
  readonly open: boolean;
  /** Whether a level is collecting a query, open or not. */
  readonly active: boolean;
  /** The active trigger's character. */
  readonly char: string | null;
  readonly query: string;
  readonly items: readonly TriggerMenuDataItem[];
  readonly status: TriggerLoadStatus;
  /** The argument being typed, if the session is in one. */
  readonly argument: string | null;
  /** The hints for the arguments still to type, like `"<model> <effort>"`. */
  readonly hint: string;
  readonly inArguments: boolean;
  /** The highlighted item's value. */
  readonly highlighted: string | null;
  /** Whether an arrow key moved the highlight since the last edit. */
  readonly navigated: boolean;
  /** The offset the list anchors to: the trigger, or an argument's start. */
  readonly anchor: number;
}

/** The details a trigger menu's `onSelect` receives. */
export interface TriggerSelectDetails {
  readonly trigger?: string | undefined;
  readonly arguments: Record<string, string>;
  /** Replaces the match with this text now, instead of the default insertion. */
  readonly insert: (text: string) => void;
}

export interface TriggerSessionOptions {
  triggers(): readonly TriggerDefinition[];
  editor(): TriggerSessionEditor | undefined;
  /** Whether the first match is highlighted as the query changes. Defaults to true. */
  autoHighlight?(): boolean;
  /** The keys that reopen a dismissed match. `false` turns the shortcut off. */
  shortcut?(): string | false;
  /** Reports the state after every change. */
  onState(state: TriggerSessionState): void;
  onOpenChange?(open: boolean, details: ChangeDetails<TriggerOpenReason>): void;
  onQueryChange?(
    query: string,
    details: { readonly trigger?: string | undefined; readonly argument?: string | undefined },
  ): void;
  /** Reports the choice. A returned promise marks the choice as pending when the host inserts it as a token. */
  onSelect?(value: string, details: TriggerSelectDetails): unknown;
  /** The token sink when the host takes tokens for choices. Read at each choice. */
  tokenSink?(): TriggerTokenSink | undefined;
  /** Reports the polite status message, a moment after typing pauses. */
  onStatus?(message: string): void;
}

/** One level of a session: the query it collects and, in an argument, what is collected so far. */
interface TriggerLevel {
  readonly rule: number;
  readonly char: string;
  /** Where the trigger's character sits. */
  readonly start: number;
  /** Where the level's own query starts. */
  readonly queryStart: number;
  /** The item whose arguments are being typed. */
  readonly item?: TriggerMenuDataItem | undefined;
  /** Where each argument's text started. */
  readonly starts: readonly number[];
  readonly values: Readonly<Record<string, string>>;
}

export interface TriggerSession {
  /** Follows an editor's edits and caret. Returns the unbind; the host forwards keys to `onKeyDown`. */
  attach(): () => void;
  /** Handles the field's keys: the arrows, Enter, Tab, Escape and the shortcut. */
  onKeyDown(event: KeyboardEvent): void;
  /** Chooses an item by value, as a press on its row does. */
  choose(value: string, event?: Event): void;
  /** Moves the highlight to an item, as a pointer over its row does. */
  highlight(value: string): void;
  /** Ends the session and closes the list. */
  close(reason?: TriggerOpenReason, event?: Event): void;
  /** Opens the match at the caret, even one that was dismissed. */
  reopen(reason?: TriggerOpenReason, event?: Event): boolean;
  /** Types a trigger character at the caret, unless its match is already there, and opens it. */
  openAt(char?: string): boolean;
  /** Writes text at the caret, replacing the active match if there is one. */
  insert(text: string): void;
  /** Remembers that an empty part is rendered, which keeps the list open with no matches. */
  notifyEmptyPart(): void;
  state(): TriggerSessionState;
  /** The offset the list anchors to, or null without a session. */
  anchorOffset(): number | null;
  dispose(): void;
}

/** The state a session reports while nothing is active. */
export const closedTriggerSession: TriggerSessionState = {
  open: false,
  active: false,
  char: null,
  query: "",
  items: [],
  status: "idle",
  argument: null,
  hint: "",
  inArguments: false,
  highlighted: null,
  navigated: false,
  anchor: 0,
};

/** How long a query waits before a loader runs, in milliseconds. */
const LOAD_DEBOUNCE = 150;

/** How long typing pauses before the polite status says the count, in milliseconds. */
const STATUS_DELAY = 350;

const argumentAt = (level: TriggerLevel | null): TriggerMenuArgument | undefined =>
  level?.item?.arguments?.[level.starts.length - 1];

const levelFromMatch = (match: TriggerTextMatch): TriggerLevel => ({
  rule: match.rule,
  char: match.trigger.char,
  start: match.start,
  queryStart: match.start + match.trigger.char.length,
  starts: [],
  values: {},
});

const sameLevel = (a: TriggerLevel | null, b: TriggerLevel): boolean =>
  a !== null && a.rule === b.rule && a.item === b.item && a.starts.length === b.starts.length && a.queryStart === b.queryStart;

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof value === "object" && value !== null && typeof (value as { then?: unknown }).then === "function";
}

/** The text a chosen item writes over its match: the trigger, the label, the collected values, a space. */
function insertionFor(item: TriggerMenuDataItem, level: TriggerLevel, trigger: TriggerDefinition | undefined): string {
  const label = item.label ?? item.value;
  if (trigger?.insert !== undefined) {
    return trigger.insert({ value: item.value, label });
  }
  const values = Object.values(level.values);
  return `${[`${level.char}${label}`, ...values].join(" ")} `;
}

/**
 * Creates an editor-independent trigger session. Creation installs nothing;
 * `attach()` subscribes to the editor, and the host forwards the field's keydown
 * events so the field keeps focus while the session owns the virtual highlight.
 */
export function createTriggerSession(options: TriggerSessionOptions): TriggerSession {
  let level: TriggerLevel | null = null;
  let dismissed: DismissedMatch[] = [];
  let shown: TriggerLevel | null = null;
  let open = false;
  let items: readonly TriggerMenuDataItem[] = [];
  let status: TriggerLoadStatus = "idle";
  let query = "";
  let hint = "";
  let highlighted: string | null = null;
  let navigated = false;
  let sawEmpty = false;
  let writing = false;
  let published: TriggerSessionState = closedTriggerSession;
  let depth = 0;
  let loadTimer: ReturnType<typeof setTimeout> | undefined;
  let loading: AbortController | undefined;
  let requested: string | null = null;
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  let lastStatus = "";

  const triggers = (): readonly TriggerDefinition[] => options.triggers();
  const editor = (): TriggerSessionEditor | undefined => options.editor();
  const autoHighlight = (): boolean => options.autoHighlight?.() ?? true;

  const caret = (): number | null => editor()?.caret() ?? null;

  const textFrom = (start: number): string | null => {
    const at = caret();
    if (at === null || at < start) return null;
    const before = editor()?.textBefore(at - start);
    return before !== null && before !== undefined && before.offset === start ? before.text : null;
  };

  const matchAtCaret = (): TriggerTextMatch | undefined => {
    if (caret() === null) return undefined;
    const rules = triggers();
    const before = editor()?.textBefore(triggerLookBehind(rules));
    return before === null || before === undefined ? undefined : findTriggerMatch(before.text, before.offset, rules);
  };

  /** The items the current level lists: an argument's, else the trigger's. */
  const levelSource = (): TriggerDefinition["items"] | TriggerMenuArgument["items"] => {
    if (level === null) return undefined;
    return level.item === undefined ? triggers()[level.rule]?.items : argumentAt(level)?.items;
  };

  /** Whether the current level takes free text, which shows no list. */
  const isFreeText = (): boolean => level?.item !== undefined && argumentAt(level)?.items === undefined;

  const anchorOffset = (): number | null => (level === null ? null : level.item === undefined ? level.start : level.queryStart);

  function buildState(): TriggerSessionState {
    if (level === null) return closedTriggerSession;
    return {
      open,
      active: true,
      char: level.char,
      query,
      items,
      status,
      argument: argumentAt(level)?.name ?? null,
      hint,
      inArguments: level.item !== undefined,
      highlighted,
      navigated,
      anchor: anchorOffset() ?? 0,
    };
  }

  function publish(): void {
    const next = buildState();
    if (
      next.open === published.open &&
      next.active === published.active &&
      next.char === published.char &&
      next.query === published.query &&
      next.items === published.items &&
      next.status === published.status &&
      next.argument === published.argument &&
      next.hint === published.hint &&
      next.inArguments === published.inArguments &&
      next.highlighted === published.highlighted &&
      next.navigated === published.navigated &&
      next.anchor === published.anchor
    ) {
      return;
    }
    published = next;
    options.onState(next);
  }

  /** Runs one step and publishes once, so a renderer never sees a half-applied change. */
  function run<T>(step: () => T): T {
    depth += 1;
    try {
      return step();
    } finally {
      depth -= 1;
      if (depth === 0) publish();
    }
  }

  function reportOpen(next: boolean, reason: TriggerOpenReason, event?: Event): void {
    if (open === next) return;
    open = next;
    options.onOpenChange?.(next, createDetails<TriggerOpenReason>({ reason, ...(event === undefined ? {} : { event }) }));
  }

  function setQuery(next: string): void {
    if (query === next) return;
    query = next;
    if (level !== null) {
      options.onQueryChange?.(next, { trigger: level.char, argument: argumentAt(level)?.name });
    }
  }

  // The items a level lists. A fixed list shows at once; a loader runs a moment
  // after typing stops, and a newer query aborts the one in flight.
  function loadLevel(next: string, levelChanged: boolean): void {
    const source = levelSource();
    if (typeof source !== "function") {
      cancelLoad();
      requested = null;
      const list = isFreeText() ? [] : normalizeTriggerItems(source as readonly (string | TriggerMenuDataItem)[] | undefined);
      const rule = level === null ? undefined : triggers()[level.rule];
      items = level?.item === undefined ? filterTriggerItems(list, next, rule?.filter) : filterTriggerItems(list, next, "contains");
      status = "idle";
      return;
    }
    cancelLoad();
    if (levelChanged) items = [];
    requested = next;
    status = "loading";
    const loader = source;
    loadTimer = setTimeout(() => {
      loadTimer = undefined;
      const request = new AbortController();
      loading = request;
      loader(next, { signal: request.signal }).then(
        (loaded) => {
          if (request.signal.aborted || requested !== next) return;
          run(() => {
            items = normalizeTriggerItems(loaded);
            status = "idle";
            settle("input-change");
          });
        },
        () => {
          if (request.signal.aborted || requested !== next) return;
          run(() => {
            status = "error";
            settle("input-change");
          });
        },
      );
    }, LOAD_DEBOUNCE);
  }

  function cancelLoad(): void {
    if (loadTimer !== undefined) {
      clearTimeout(loadTimer);
      loadTimer = undefined;
    }
    loading?.abort();
    loading = undefined;
  }

  function enter(next: TriggerLevel, levelQuery: string, openReason: TriggerOpenReason, event?: Event): void {
    const changed = !sameLevel(shown, next);
    level = next;
    shown = next;
    navigated = false;
    hint = triggerArgumentHints(next.item?.arguments, next.starts.length - 1, levelQuery !== "");
    setQuery(levelQuery);
    loadLevel(levelQuery, changed);
    settle(openReason, event);
  }

  function end(reason: TriggerOpenReason, event?: Event, dismiss = false): void {
    if (dismiss && level !== null) {
      const at = caret() ?? level.queryStart;
      dismissed.push({ char: level.char, start: level.start, end: Math.max(at, level.queryStart) });
    }
    level = null;
    shown = null;
    requested = null;
    cancelLoad();
    reportOpen(false, reason, event);
    items = [];
    status = "idle";
    query = "";
    hint = "";
    highlighted = null;
    navigated = false;
    announce();
  }

  /** The list shows while items match, while they load, or while an empty part can say there are none. */
  const visible = (): boolean => level !== null && !isFreeText() && (items.length > 0 || status === "loading" || sawEmpty);

  function settle(reason: TriggerOpenReason, event?: Event): void {
    reportOpen(visible(), reason, event);
    settleHighlight();
    announce();
  }

  function settleHighlight(): void {
    const present = highlighted !== null && items.some((item) => item.value === highlighted);
    if (autoHighlight() && items.length > 0) {
      if (present && navigated) return;
      const first = items.find((item) => item.disabled !== true) ?? items[0]!;
      highlighted = first.value;
      return;
    }
    if (!present) highlighted = null;
  }

  function statusMessage(): string {
    if (level === null) return "";
    if (status === "loading") return "Loading";
    const argument = argumentAt(level)?.name;
    if (!open) return argument === undefined ? "" : `${argument}. ${hint}`.trim();
    if (items.length === 0) return "No matches";
    const next = level.item === undefined ? "" : ", Tab for the next";
    const count = `${items.length} ${items.length === 1 ? "suggestion" : "suggestions"}`;
    return `${count}. Up and Down to choose, Enter to insert${next}`;
  }

  function announce(): void {
    const report = options.onStatus;
    if (report === undefined) return;
    const message = statusMessage();
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      // The same message again is changed a little, so it is said again.
      const said = message !== "" && lastStatus === message ? `${message} ` : message;
      lastStatus = said;
      report(said);
    }, STATUS_DELAY);
  }

  // An edit moves dismissed matches, then finds the match at the caret. A match
  // opens only when a person's edit touched it.
  function onInput(change: Extract<TriggerEditorChange, { type: "input" }>): void {
    dismissed = dismissed.flatMap((entry) => mapDismissedMatch(entry, change.range, change.inserted.length) ?? []);
    if (writing || editor()?.composing() === true) return;
    if (level?.item !== undefined) {
      followLevel(change.user);
      return;
    }
    const found = matchAtCaret();
    const wasDismissed =
      found !== undefined &&
      dismissed.some((entry) => entry.start === found.start && entry.char === found.trigger.char);
    const editEnd = change.range.start + change.inserted.length;
    const touched = found !== undefined && change.range.start <= found.end && editEnd >= found.start;
    const same = found !== undefined && level?.start === found.start && level.char === found.trigger.char;
    if (found === undefined || wasDismissed || (!same && !(change.user && touched))) {
      if (level !== null) end("input-change");
      return;
    }
    enter(levelFromMatch(found), found.query, "input-change");
  }

  // An argument level follows the caret from where its text started.
  function followLevel(user: boolean): void {
    const current = level!;
    const at = caret();
    if (at === null) {
      end("input-change");
      return;
    }
    if (at < current.queryStart) {
      if (user) stepBack();
      else end("input-change");
      return;
    }
    const text = textFrom(current.queryStart) ?? "";
    if (text.includes("\n")) {
      end("input-change");
      return;
    }
    enter(current, text, "input-change");
  }

  // Backspace past an argument's start goes back to the previous argument, or to the trigger.
  function stepBack(): void {
    const current = level!;
    if (current.starts.length > 1) {
      const starts = current.starts.slice(0, -1);
      const values = { ...current.values };
      delete values[current.item!.arguments![starts.length - 1]!.name];
      const queryStart = starts[starts.length - 1]!;
      enter({ ...current, starts, values, queryStart }, textFrom(queryStart) ?? "", "input-change");
      return;
    }
    level = null;
    const found = matchAtCaret();
    if (found === undefined) {
      end("input-change");
      return;
    }
    enter(levelFromMatch(found), found.query, "input-change");
  }

  // The caret left the match, so the session ends. A caret still inside it stays.
  function onSelection(): void {
    if (level === null || writing) return;
    const at = caret();
    if (at === null || at < level.queryStart) {
      end("caret-move");
      return;
    }
    if (level.item !== undefined) return;
    if (matchAtCaret()?.start !== level.start) end("caret-move");
  }

  function write(range: TextOffsetRange, text: string): void {
    const target = editor();
    if (target === undefined) return;
    writing = true;
    try {
      target.replace(range, text);
    } finally {
      writing = false;
    }
  }

  const itemFor = (value: string): TriggerMenuDataItem | undefined => items.find((item) => item.value === value);

  // Choosing an item. One with arguments asks for them first.
  function choose(value: string, event?: Event, tab = false): void {
    const current = level;
    if (current === null) return;
    if (current.item !== undefined) {
      accept(event, tab);
      return;
    }
    const item = itemFor(value);
    const at = caret();
    if (item === undefined || item.disabled === true || at === null) return;
    if (item.arguments === undefined || item.arguments.length === 0) {
      complete(item, current, at, event, tab);
      return;
    }
    const text = `${current.char}${item.label ?? item.value} `;
    write({ start: current.start, end: at }, text);
    const start = current.start + text.length;
    enter({ ...current, item, starts: [start], values: {}, queryStart: start }, "", "item-press", event);
  }

  // Accepting the current argument: the highlighted suggestion, else the typed text.
  function accept(event?: Event, tab = false): void {
    const current = level!;
    const argument = argumentAt(current);
    const at = caret();
    if (argument === undefined || at === null) return;
    const typed = (textFrom(current.queryStart) ?? "").trim();
    const chosen = highlighted === null || !open ? undefined : itemFor(highlighted);
    const value = chosen !== undefined ? chosen.value : argument.allowCustomValue === false ? "" : typed;
    if (value === "" && argument.required === true) return;
    const values = { ...current.values, ...(value === "" ? {} : { [argument.name]: value }) };
    const label = chosen !== undefined ? (chosen.label ?? chosen.value) : typed;
    const index = current.starts.length - 1;
    const rest = current.item!.arguments!.slice(index + 1);
    // Enter finishes once only optional arguments are left; Tab moves to the next one.
    const finish = rest.length === 0 || (!tab && rest.every((next) => next.required !== true));
    const text = label === "" ? "" : `${label} `;
    if (text !== "") write({ start: current.queryStart, end: at }, text);
    const next = current.queryStart + text.length;
    if (finish) {
      complete(current.item!, { ...current, values }, next, event, tab);
      return;
    }
    enter({ ...current, values, starts: [...current.starts, next], queryStart: next }, "", "item-press", event);
  }

  // Reports the choice, writes it over the match, then does what `after` says.
  function complete(
    item: TriggerMenuDataItem,
    current: TriggerLevel,
    at: number,
    event?: Event,
    tab = false,
  ): void {
    const range = { start: current.start, end: at };
    const trigger = triggers()[current.rule];
    const sink = options.tokenSink?.();
    let inserted = false;
    const returned = options.onSelect?.(item.value, {
      trigger: current.char,
      arguments: current.values,
      insert: (text: string) => {
        inserted = true;
        write(range, text);
      },
    });
    if (inserted) {
      // The handler already replaced the match, so its range no longer holds it.
    } else if (sink === undefined) {
      write(range, insertionFor(item, current, trigger));
    } else {
      const label = [item.label ?? item.value, ...Object.values(current.values)].join(" ");
      writing = true;
      try {
        sink(
          { type: trigger?.type, value: item.value, label, trigger: current.char },
          { range, resolve: isThenable(returned) ? Promise.resolve(returned) : undefined },
        );
      } finally {
        writing = false;
      }
    }
    end("item-press", event);
    if (item.after === "submit" && !tab) editor()?.submit();
  }

  function move(step: number): void {
    if (items.length === 0) return;
    const index = items.findIndex((item) => item.value === highlighted);
    const from = index === -1 ? (step > 0 ? -1 : 0) : index;
    for (let tried = 1; tried <= items.length; tried += 1) {
      const at = (((from + step * tried) % items.length) + items.length) % items.length;
      const candidate = items[at]!;
      if (candidate.disabled !== true || tried === items.length) {
        highlighted = candidate.value;
        navigated = true;
        break;
      }
    }
    announce();
  }

  function matchesShortcut(event: KeyboardEvent): boolean {
    const shortcut = options.shortcut?.() ?? "ctrl+space";
    if (shortcut === false) return false;
    const parts = shortcut.toLowerCase().split("+");
    const key = parts[parts.length - 1] ?? "";
    const wanted = key === "space" ? " " : key;
    if (event.key.toLowerCase() !== wanted) return false;
    return parts.includes("ctrl") === event.ctrlKey && parts.includes("shift") === event.shiftKey;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) return;
    run(() => {
      if (matchesShortcut(event)) {
        if (reopenAt("shortcut", event)) event.preventDefault();
        return;
      }
      if (level === null) return;
      const inArguments = level.item !== undefined;
      switch (event.key) {
        case "ArrowDown":
        case "ArrowUp": {
          if (!open || event.altKey || event.metaKey) return;
          event.preventDefault();
          move(event.key === "ArrowDown" ? 1 : -1);
          return;
        }
        case "Enter": {
          if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
          if (!open && !inArguments) return;
          event.preventDefault();
          if (inArguments) {
            accept(event, false);
            return;
          }
          if (highlighted !== null) choose(highlighted, event, false);
          return;
        }
        case "Tab": {
          if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
          if (inArguments) {
            event.preventDefault();
            accept(event, true);
            return;
          }
          if (open && highlighted !== null) {
            event.preventDefault();
            choose(highlighted, event, true);
          }
          return;
        }
        case "Escape": {
          event.preventDefault();
          end("escape-key", event, true);
          return;
        }
        case "Home":
        case "End": {
          end("caret-move", event);
          return;
        }
        default:
          return;
      }
    });
  }

  // Opens the match at the caret, even a dismissed one.
  function reopenAt(reason: TriggerOpenReason, event?: Event): boolean {
    const found = matchAtCaret();
    if (found === undefined) return false;
    dismissed = dismissed.filter((entry) => entry.start !== found.start);
    enter(levelFromMatch(found), found.query, reason, event);
    return true;
  }

  return {
    attach() {
      const target = editor();
      if (target === undefined) return () => {};
      return target.subscribe((change) =>
        run(() => {
          if (change.type === "input") onInput(change);
          else onSelection();
        }),
      );
    },
    onKeyDown,
    choose: (value, event) => run(() => choose(value, event, false)),
    highlight: (value) =>
      run(() => {
        if (!open || highlighted === value) return;
        const item = itemFor(value);
        if (item === undefined) return;
        highlighted = value;
        navigated = true;
      }),
    close: (reason = "imperative", event) =>
      run(() => {
        if (level !== null) end(reason, event);
      }),
    reopen: (reason = "imperative", event) => run(() => reopenAt(reason, event)),
    openAt: (char) =>
      run(() => {
        const target = editor();
        const want = char ?? triggers()[0]?.char;
        if (target === undefined || want === undefined) return false;
        if (caret() === null) target.focus();
        if (matchAtCaret()?.trigger.char !== want) {
          const at = caret();
          if (at === null) return false;
          write({ start: at, end: at }, want);
        }
        return reopenAt("imperative");
      }),
    insert: (text) =>
      run(() => {
        const at = caret();
        if (at === null) return;
        write({ start: level === null ? at : level.start, end: at }, text);
        if (level !== null) end("item-press");
      }),
    notifyEmptyPart: () =>
      run(() => {
        if (sawEmpty) return;
        sawEmpty = true;
        if (level !== null) settle("input-change");
      }),
    state: () => published,
    anchorOffset,
    dispose: () => {
      cancelLoad();
      clearTimeout(statusTimer);
    },
  };
}
