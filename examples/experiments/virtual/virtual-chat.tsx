import { useEffect, useRef, useState, type JSX } from "react";
import { useVirtualizer } from "@ui-kit/react";
import type { Experiment } from "../types";

// virtual-chat: the TanStack Virtual chat contract on this engine.
//
// The reference's chat guide is four options and three reads, and this demo is
// exactly that surface:
//
//   anchorTo: "end"        an at-end viewport stays pinned while the content grows
//   followOnAppend: true   an append carries a pinned viewport to the new end
//   scrollEndThreshold     one row of slack still counts as "at the end"
//   isAtEnd / scrollToEnd  the "jump to latest" pill reads and drives the same rule
//
// "Load older" prepends a batch. The reference keeps the visible message stable
// internally, from retained keys; this kit leaves prepend anchoring to the host
// (anchorFor/reconcileAnchor are the pure primitives). Rows here are a fixed
// height, so the adjustment is exact arithmetic — scrollTop moves by the batch's
// pixel height before the commit lands, which is the same correction the
// reference applies from its index. A list with measured rows would want the
// primitives instead: this demo's fixed height is what makes the one-liner honest.

interface ChatMessage {
  readonly id: string;
  readonly who: "you" | "them";
  readonly text: string;
}

/** Fixed row height: the estimate is exact, which is what makes prepend arithmetic honest. */
const ROW_HEIGHT = 56;
const SEED_COUNT = 42;
const OLDER_BATCH = 15;

const OPENERS: readonly string[] = [
  "morning! did the deploy land?",
  "the new shelf arrived, want first pick?",
  "reminder: retro moved to 3",
  "that bug from yesterday is fixed, finally",
  "lunch? the place on 5th does tacos again",
  "can you review my PR when you get a sec",
  "the wifi in the east wing is back",
  "shipping the fix tonight, holding off on the announcement",
];

const REPLIES: readonly string[] = [
  "yep, all green on staging",
  "nice — I'll swing by after standup",
  "sounds good, see you there",
  "on it, give me ten minutes",
  "ha, classic. fixing now",
  "thanks for the heads up",
  "works on my end, pushing it",
];

const OLDER_TEXTS: readonly string[] = [
  "...and that was the week the migrator ate the queue",
  "anyway, unrelated: coffee machine is fixed",
  "did anyone else see the aurora last night",
  "shipping freeze starts friday, plan accordingly",
  "the good ramen place closes at 9 now",
  "reminder to fill the team survey today",
  "standup notes are in the doc, skim when you can",
  "the staging deploy has the new icons now",
  "who took the last blue marker",
  "ping me when the invoice clears",
  "library book sale tomorrow, bring a tote",
  "the north stairwell light is fixed again",
  "draft of the launch email, thoughts welcome",
  "lost and found: one very judgmental mug",
  "friday demo moved to 4, calendar updated",
];

function seedMessages(): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (let index = 0; index < SEED_COUNT; index += 1) {
    out.push({
      id: `m${index}`,
      who: index % 2 === 0 ? "them" : "you",
      text: OPENERS[index % OPENERS.length] ?? "...",
    });
  }
  return out;
}

function VirtualChat(): JSX.Element {
  const [messages, setMessages] = useState<readonly ChatMessage[]>(seedMessages);
  const [draft, setDraft] = useState("");
  const [atEnd, setAtEnd] = useState(true);
  const [olderRound, setOlderRound] = useState(0);
  const nextId = useRef(SEED_COUNT);
  const timers = useRef<number[]>([]);
  const scroller = useRef<HTMLDivElement | null>(null);
  const listBox = useRef<HTMLDivElement | null>(null);

  const virtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => messages[index]?.id ?? index,
    anchorTo: "end",
    followOnAppend: true,
    scrollEndThreshold: ROW_HEIGHT,
    // The "Load older" button sits above the list inside the same scroller, so the
    // list's own offset is the margin — the documented reader form of the option.
    scrollMargin: () => listBox.current?.offsetTop ?? 0,
  });
  const items = virtualizer.getVirtualItems();

  // A chat opens on the newest message. The first commit has an empty window —
  // the engine's first range lands one render later — so the scroll waits for the
  // first items and a frame, or the browser clamps it against an empty scroller.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || items.length === 0) return;
    opened.current = true;
    const frame = requestAnimationFrame(() => {
      virtualizer.scrollToEnd();
      setAtEnd(virtualizer.isAtEnd());
    });
    return () => cancelAnimationFrame(frame);
    // The handle is stable; this fires once, when the first window exists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  useEffect(
    () => () => {
      for (const timer of timers.current) window.clearTimeout(timer);
    },
    [],
  );

  const append = (message: Omit<ChatMessage, "id">): void => {
    const id = `m${nextId.current}`;
    nextId.current += 1;
    setMessages((current) => [...current, { ...message, id }]);
  };

  const send = (): void => {
    const text = draft.trim();
    if (text === "") return;
    setDraft("");
    append({ who: "you", text });
    const reply = REPLIES[nextId.current % REPLIES.length] ?? "got it";
    timers.current.push(window.setTimeout(() => append({ who: "them", text: reply }), 700));
  };

  const stream = (): void => {
    for (let step = 0; step < 5; step += 1) {
      const text = `stream chunk ${step + 1}/5 — still typing`;
      timers.current.push(
        window.setTimeout(() => append({ who: "them", text }), 320 * (step + 1)),
      );
    }
  };

  const loadOlder = (): void => {
    const element = scroller.current;
    // The correction lands before React commits: with fixed-height rows the
    // prepended pixels are exactly OLDER_BATCH * ROW_HEIGHT, so moving scrollTop
    // now means the post-commit window already covers the same messages. Doing it
    // after the commit would measure nothing — the anchor row is outside the old
    // window until the scroll moves, which is why the reference keeps an index
    // instead of reading the DOM.
    if (element !== null) element.scrollTop += OLDER_BATCH * ROW_HEIGHT;
    const batch: ChatMessage[] = OLDER_TEXTS.map((text, index) => ({
      id: `old-${olderRound}-${index}`,
      who: index % 2 === 0 ? "them" : "you",
      text,
    }));
    setOlderRound((round) => round + 1);
    setMessages((current) => [...batch, ...current]);
  };

  return (
    <div data-example="virtual-chat">
      <div data-slot="bar">
        <button type="button" data-slot="action" onClick={loadOlder}>
          Load older
        </button>
        <button type="button" data-slot="action" onClick={stream}>
          Stream reply ×5
        </button>
        <p data-slot="readout">
          {messages.length} messages · {atEnd ? "at the latest" : "reading history"}
        </p>
      </div>
      <div
        data-slot="chat-scroll"
        ref={scroller}
        onScroll={() => setAtEnd(virtualizer.isAtEnd())}
      >
        <button type="button" data-slot="older" onClick={loadOlder}>
          ↑ Load older messages
        </button>
        <div data-slot="chat-list" ref={listBox} style={{ height: virtualizer.getTotalSize() }}>
          {items.map((item) => {
            const message = messages[item.index];
            if (message === undefined) return null;
            return (
              <div
                key={item.key}
                data-msg={item.key}
                data-slot="msg"
                data-who={message.who}
                style={{ transform: `translateY(${item.start}px)` }}
              >
                <span data-slot="msg-who">{message.who === "you" ? "You" : "Sam"}</span>
                <span data-slot="msg-text">{message.text}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div data-slot="composer">
        <input
          data-slot="draft"
          value={draft}
          placeholder="Say something…"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") send();
          }}
        />
        <button type="button" data-slot="action" onClick={send} disabled={draft.trim() === ""}>
          Send
        </button>
      </div>
      {!atEnd && items.length > 0 ? (
        <button type="button" data-slot="jump" onClick={() => virtualizer.scrollToEnd()}>
          ↓ Latest
        </button>
      ) : null}
    </div>
  );
}

export const experiment: Experiment = {
  id: "virtual-chat",
  group: "virtual",
  title: "A chat that keeps its place at the bottom",
  blurb:
    "TanStack Virtual's chat contract: append while pinned and the view follows, scroll up into history and new messages wait below, and the pill jumps back to the latest.",
  tryThis: [
    "Send a message or hit Stream reply ×5 — the view stays glued to the newest row",
    "Scroll up into history, then send: the view does not move; the ↓ Latest pill appears",
    "Click ↓ Latest to snap back, then stream again",
    "Load older (button above the list or in the bar) prepends a batch without losing your place",
  ],
  uses: ["useVirtualizer", "anchorTo: 'end'", "followOnAppend", "scrollEndThreshold", "isAtEnd", "scrollToEnd", "scrollMargin"],
  Component: VirtualChat,
};
