import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type JSX } from "react";
import { createVirtualizer } from "@bevelo/virtual";
import type { VirtualizerOptions, Virtualizer, VirtualSnapshot } from "@bevelo/virtual";
import type { Experiment } from "../types";

// virtual-chat: a bottom-anchored chat on createVirtualizer.
//
//   anchor: "end"     the view opens at the newest message and stays pinned while at the end
//   key               sizes and the scroll anchor follow message ids, so "Load older" prepends
//                     a batch and the message on screen keeps its pixel
//   atEndThreshold    one row of slack still counts as "at the end"
//   atEnd/scrollToEnd the "jump to latest" pill reads and drives the same rule
//   element           the list sits under a button inside the scroller; its margin is measured

/** One engine per mount; the layout effect owns it, so a remount gets a fresh one. */
function useVirtualList(options: VirtualizerOptions): VirtualSnapshot & { readonly list: Virtualizer | null } {
  const latest = useRef(options);
  latest.current = options;
  const [list, setList] = useState<Virtualizer | null>(null);
  useLayoutEffect(() => {
    const created = createVirtualizer(latest.current);
    setList(created);
    return () => created.dispose();
  }, []);
  useLayoutEffect(() => list?.update(options));
  const snapshot = useSyncExternalStore(
    (listener) => list?.subscribe(listener) ?? (() => {}),
    () => list?.get() ?? EMPTY,
    () => EMPTY,
  );
  return { ...snapshot, list };
}

const EMPTY: VirtualSnapshot = {
  items: [],
  range: { start: 0, end: 0, offset: 0, size: 0, total: 0 },
  total: 0,
  scrolling: false,
  atEnd: true,
};

interface ChatMessage {
  readonly id: string;
  readonly who: "you" | "them";
  readonly text: string;
}

/** Row height estimate; rows are measured, so a wrapped message may be taller. */
const ROW_HEIGHT = 56;
const SEED_COUNT = 42;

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
  const [olderRound, setOlderRound] = useState(0);
  const nextId = useRef(SEED_COUNT);
  const timers = useRef<number[]>([]);
  const scroller = useRef<HTMLDivElement | null>(null);
  const listBox = useRef<HTMLDivElement | null>(null);

  const virtualizer = useVirtualList({
    scroller: () => scroller.current,
    element: () => listBox.current,
    count: messages.length,
    key: (index) => messages[index]?.id ?? String(index),
    estimate: ROW_HEIGHT,
    anchor: "end",
    atEndThreshold: ROW_HEIGHT,
  });
  const { items, atEnd } = virtualizer;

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
      >
        <button type="button" data-slot="older" onClick={loadOlder}>
          ↑ Load older messages
        </button>
        <div data-slot="chat-list" ref={listBox} style={{ height: virtualizer.total }}>
          {items.map((item) => {
            const message = messages[item.index];
            if (message === undefined) return null;
            return (
              <div
                key={item.key}
                data-key={item.key}
                ref={virtualizer.list?.measure}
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
        <button type="button" data-slot="jump" onClick={() => virtualizer.list?.scrollToEnd()}>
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
    "A bottom-anchored chat: append while pinned and the view follows, scroll up into history and new messages wait below, and the pill jumps back to the latest.",
  tryThis: [
    "Send a message or hit Stream reply ×5 — the view stays glued to the newest row",
    "Scroll up into history, then send: the view does not move; the ↓ Latest pill appears",
    "Click ↓ Latest to snap back, then stream again",
    "Load older (button above the list or in the bar) prepends a batch without losing your place",
  ],
  uses: ["createVirtualizer", "anchor: 'end'", "key", "atEndThreshold", "atEnd", "scrollToEnd", "element"],
  Component: VirtualChat,
};
