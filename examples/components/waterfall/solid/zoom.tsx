// The Solid port of components/waterfall/react/zoom.tsx (waterfall-zoom): the same
// props and visible behaviour, using @bevelo/solid.
import { For, Show, createSignal } from "solid-js";
import {
  Waterfall,
  WaterfallAxis,
  WaterfallBar,
  WaterfallColumnHeader,
  WaterfallHeaderRow,
  WaterfallIndicator,
  WaterfallRow,
  WaterfallRowHeader,
  WaterfallTick,
} from "@bevelo/solid";
import type { WaterfallData } from "@bevelo/solid";

const trace: WaterfallData = [
  {
    value: "render",
    label: "render /dashboard",
    start: 0,
    duration: 1200,
    children: [
      { value: "session", label: "session", start: 20, duration: 80 },
      { value: "metrics", label: "metrics", start: 110, duration: 640 },
      { value: "alerts", label: "alerts", start: 110, duration: 260 },
      { value: "html", label: "stream html", start: 760, duration: 420 },
    ],
  },
];

const spans = [trace[0]!, ...trace[0]!.children!];
const full: [number, number] = [0, 1200];

function zoomed([start, end]: [number, number], factor: number): [number, number] {
  const center = (start + end) / 2;
  const half = Math.min(((end - start) * factor) / 2, full[1] / 2);
  const from = Math.min(Math.max(full[0], center - half), full[1] - half * 2);
  return [from, from + half * 2];
}

export function Example() {
  const [range, setRange] = createSignal<[number, number]>(full);
  return (
    <div data-slot="stack">
      <div data-slot="controls">
        <button type="button" onClick={() => setRange(zoomed(range(), 0.5))}>
          Zoom In
        </button>
        <button type="button" onClick={() => setRange(zoomed(range(), 2))}>
          Zoom Out
        </button>
        <button type="button" onClick={() => setRange(full)}>
          Reset
        </button>
      </div>
      <Waterfall
        aria-label="Dashboard render"
        items={trace}
        range={range()}
        defaultExpanded={["render"]}
        defaultValue="metrics"
      >
        <WaterfallHeaderRow>
          <WaterfallColumnHeader>Span</WaterfallColumnHeader>
          <WaterfallColumnHeader aria-label="Timeline">
            <WaterfallAxis>
              {({ ticks }) => (
                <For each={ticks}>{(tick) => <WaterfallTick time={tick.time}>{tick.label}</WaterfallTick>}</For>
              )}
            </WaterfallAxis>
          </WaterfallColumnHeader>
        </WaterfallHeaderRow>
        <For each={spans}>
          {(span) => (
            <WaterfallRow value={span.value}>
              <WaterfallRowHeader>
                <Show when={span.children}>
                  <WaterfallIndicator>
                    <span aria-hidden="true">›</span>
                  </WaterfallIndicator>
                </Show>
                {span.label}
              </WaterfallRowHeader>
              <WaterfallBar />
            </WaterfallRow>
          )}
        </For>
      </Waterfall>
    </div>
  );
}
