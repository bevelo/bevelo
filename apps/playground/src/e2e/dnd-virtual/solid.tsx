import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import { autoscroll, virtualZones } from "@bevelo/dnd/dom";
import { createDragDrop, createDragItem, createDropZone, type Dnd } from "@bevelo/solid/dnd";
import { createVirtualItems, type VirtualRow } from "@bevelo/solid/virtual";
import { applyList, label, listText, VIRTUAL_KEYS, VIRTUAL_ROW } from "../shared";

const PLUGINS = [virtualZones(), autoscroll()] as const;

function Row(props: { readonly dnd: Dnd<"move">; readonly row: VirtualRow; readonly measure: (el: Element | null) => void }) {
  const item = createDragItem(props.dnd, () => props.row.key);
  return (
    <div
      ref={(el) => {
        props.measure(el);
        item.ref(el);
      }}
      {...item.attrs()}
      data-key={props.row.key}
      class="e2e-drag-row"
      style={{ top: props.row.start() + "px" }}
    >
      {props.row.key}
    </div>
  );
}

function Column() {
  const [items, setItems] = createSignal<readonly string[]>(VIRTUAL_KEYS);
  const [scroller, setScroller] = createSignal<HTMLElement | null>(null);
  const list = createVirtualItems(() => {
    const current = items();
    return { scroller: () => scroller(), count: current.length, key: (index: number) => current[index] ?? String(index), estimate: VIRTUAL_ROW, overscan: 4 };
  });
  const dnd = createDragDrop(() => ({ plugins: PLUGINS, label, onDrop: (result) => setItems((current) => applyList(current, result)) }));
  const zone = createDropZone(dnd, () => ({ id: "column", source: list.virtualizer.source }));
  return (
    <>
      <div
        ref={(el) => {
          setScroller(el);
          zone.ref(el);
        }}
        data-zone="column"
        class="e2e-viewport"
      >
        <div class="e2e-spacer" style={{ height: list.total() + "px" }}>
          <For each={list.rows()}>{(row) => <Row dnd={dnd} row={row} measure={list.measure} />}</For>
        </div>
      </div>
      <output data-state-text="">{listText(items().slice(0, 20))}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  render(() => <Column />, root);
}
