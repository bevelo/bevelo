// The Solid port of components/waterfall/react/trace.tsx (waterfall-trace): the same
// props and visible behaviour, using @bevelo/solid.
import { For, Show, createMemo, createSignal } from "solid-js";
import {
  createWaterfallController,
  visibleWaterfallRows,
  Waterfall,
  WaterfallAxis,
  WaterfallBar,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallIndicator,
  WaterfallRow,
  WaterfallRowHeader,
} from "@bevelo/solid";
import type { WaterfallData } from "@bevelo/solid";

const trace: WaterfallData = [
  {
    value: "checkout",
    label: "POST /checkout",
    start: 0,
    duration: 920,
    children: [
      { value: "auth", label: "auth.verify", start: 12, duration: 64 },
      {
        value: "cart",
        label: "cart.load",
        start: 80,
        duration: 310,
        children: [
          { value: "cart-db", label: "db.query carts", start: 96, duration: 140 },
          { value: "prices", label: "pricing.quote", start: 240, duration: 136 },
        ],
      },
      {
        value: "payment",
        label: "payments.charge",
        start: 400,
        duration: 470,
        children: [
          { value: "fraud", label: "fraud.score", start: 410, duration: 120 },
          { value: "gateway", label: "gateway.capture", start: 540, duration: 310 },
        ],
      },
      { value: "email", label: "email.enqueue", start: 880, duration: 30 },
    ],
  },
];

export function Example() {
  const spans = createWaterfallController();
  const [expanded, setExpanded] = createSignal<string[]>(["checkout"]);
  const [value, setValue] = createSignal<string | null>(null);
  const [log, setLog] = createSignal("");
  const rows = createMemo(() => visibleWaterfallRows(trace, expanded()));
  return (
    <div data-slot="stack">
      <div data-slot="controls">
        <button type="button" onClick={() => spans.expandAll()}>
          Expand All
        </button>
        <button type="button" onClick={() => spans.collapseAll()}>
          Collapse All
        </button>
      </div>
      <Waterfall
        aria-label="Checkout trace"
        items={trace}
        controller={spans}
        expanded={expanded()}
        onExpandedChange={setExpanded}
        value={value()}
        onChange={(next) => {
          setValue(next);
          setLog(`Selected ${next}`);
        }}
      >
        <WaterfallHeaderRow>
          <WaterfallColumnHeader>Span</WaterfallColumnHeader>
          <WaterfallColumnHeader aria-label="Timeline">
            <WaterfallAxis />
          </WaterfallColumnHeader>
        </WaterfallHeaderRow>
        <For each={rows()}>
          {({ item }) => (
            <WaterfallRow value={item.value}>
              <WaterfallRowHeader>
                <Show when={item.children}>
                  <WaterfallIndicator>
                    <span aria-hidden="true">›</span>
                  </WaterfallIndicator>
                </Show>
                {item.label}
              </WaterfallRowHeader>
              <WaterfallBar />
            </WaterfallRow>
          )}
        </For>
      </Waterfall>
      <Show when={log()}>
        <p class="muted" data-log>
          {log()}
        </p>
      </Show>
    </div>
  );
}
