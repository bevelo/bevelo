// The Solid port of components/virtual-list/react/empty.tsx (virtual-list-empty): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal, onCleanup, onMount } from "solid-js";
import { VirtualList } from "@bevelo/solid";

/** count=0 renders the data-empty slot; the host fills it and reads data-visible. */
export function Example() {
  const [windowText, setWindowText] = createSignal("");
  let wrap: HTMLDivElement | undefined;

  onMount(() => {
    const scroller = wrap?.querySelector<HTMLElement>("[data-visible]");
    if (scroller === undefined || scroller === null) {
      return;
    }
    const fill = (): void => {
      const empty = scroller.querySelector<HTMLElement>("[data-empty]");
      if (empty !== null && empty.textContent !== "No invoices match this filter") {
        empty.textContent = "No invoices match this filter";
      }
      setWindowText(scroller.getAttribute("data-visible") ?? "");
    };
    fill();
    const observer = new MutationObserver(fill);
    observer.observe(scroller, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
    onCleanup(() => observer.disconnect());
  });

  return (
    <div ref={wrap} class="stack">
      <VirtualList label="Invoices" count={0} itemSize={28} height={80} />
      <p class="muted" data-log>
        data-visible: {windowText() === "" ? "not measured yet" : windowText()}
      </p>
    </div>
  );
}
