// The Solid port of components/virtual-list/react/scroll-to-index.tsx (virtual-list-scroll-to-index): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal, onCleanup, onMount } from "solid-js";
import { VirtualList, createVirtualListController } from "@bevelo/solid";

/** The controller puts any row at the start, centre or end; the window follows. */
export function Example() {
  const listController = createVirtualListController();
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
      <div class="row">
        <button type="button" onClick={() => listController.scrollToIndex(0, "start")}>
          First row
        </button>
        <button type="button" onClick={() => listController.scrollToIndex(500, "center")}>
          Row 500 in the centre
        </button>
        <button type="button" onClick={() => listController.scrollToIndex(999, "end")}>
          Last row
        </button>
      </div>
      <VirtualList
        controller={listController}
        label="Invoices"
        count={1000}
        itemSize={28}
        height={200}
        renderRow={(index) => ["Invoice " + String(index + 1)]}
      />
      <p class="muted" data-log>
        rendered window: {windowText() === "" ? "not measured yet" : windowText()}
      </p>
    </div>
  );
}
