// The Solid port of components/virtual-list/react/render-row.tsx (virtual-list-render-row): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal, onCleanup, onMount } from "solid-js";
import { VirtualList } from "@bevelo/solid";

/** renderRow is a function of the data index; the window is read off data-visible. */
export function Example() {
  const [windowText, setWindowText] = createSignal("");
  let wrap: HTMLDivElement | undefined;

  onMount(() => {
    const scroller = wrap?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const read = (): void => {
      setWindowText(scroller.getAttribute("data-visible") ?? "");
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(scroller, { attributes: true, attributeFilter: ["data-visible"] });
    onCleanup(() => observer.disconnect());
  });

  return (
    <div ref={wrap} class="stack">
      <VirtualList
        label="Invoices, rendered from JSX"
        count={1000}
        itemSize={28}
        height={200}
        renderRow={(index) => [
          "INV-" + String(index + 1).padStart(4, "0") + " · £" + ((index % 9) + 1) * 25 + ".00",
        ]}
      />
      <p class="muted" data-log>
        rendered window (end exclusive): {windowText() === "" ? "not measured yet" : windowText()}
      </p>
    </div>
  );
}
