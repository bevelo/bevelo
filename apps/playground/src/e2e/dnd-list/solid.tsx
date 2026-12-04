import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import { autoscroll } from "@bevelo/dnd/dom";
import { createDragDrop, createDragItem, createDropZone, type Dnd } from "@bevelo/solid/dnd";
import { applyList, label, LIST, listText } from "../shared";

const PLUGINS = [autoscroll()] as const;

function Row(props: { readonly dnd: Dnd<"move">; readonly id: string }) {
  const item = createDragItem(props.dnd, () => props.id);
  return (
    <li ref={item.ref} data-key={props.id} class="e2e-row">
      <span ref={item.handleRef} {...item.attrs()} data-handle="" class="e2e-handle" aria-label={"Move " + props.id}>
        ⠿
      </span>
      <span>{props.id}</span>
    </li>
  );
}

function List() {
  const [items, setItems] = createSignal<readonly string[]>(LIST);
  const dnd = createDragDrop(() => ({ plugins: PLUGINS, label, onDrop: (result) => setItems((current) => applyList(current, result)) }));
  const zone = createDropZone(dnd, () => ({ id: "list", items: items() }));
  return (
    <>
      <ul ref={zone.ref} data-zone="list" class="e2e-zone e2e-scroll">
        <For each={items()}>{(id) => <Row dnd={dnd} id={id} />}</For>
      </ul>
      <output data-state-text="">{listText(items())}</output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  render(() => <List />, root);
}
