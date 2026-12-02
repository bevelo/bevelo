// The Solid port of components/virtual-list/react/overscan.tsx (virtual-list-overscan): the same
// props and visible behaviour, using @bevelo/solid.
import { createSignal, onCleanup, onMount } from "solid-js";
import { VirtualList } from "@bevelo/solid";

/** overscan is the extra rows above and below the viewport: 0 tight, 3 roomy. */
export function Example() {
  const [tightWindow, setTightWindow] = createSignal("");
  const [looseWindow, setLooseWindow] = createSignal("");
  let wrap: HTMLDivElement | undefined;

  onMount(() => {
    if (wrap === undefined) {
      return;
    }
    const scrollers = [...wrap.querySelectorAll<HTMLElement>("[data-visible]")];
    const fill = (): void => {
      for (const row of wrap?.querySelectorAll<HTMLElement>("[data-index]") ?? []) {
        const index = Number(row.dataset.index ?? "");
        if (!Number.isFinite(index)) {
          continue;
        }
        const text = "Invoice " + (index + 1);
        if (row.textContent !== text) {
          row.textContent = text;
        }
      }
      scrollers.forEach((scroller, position) => {
        const text = scroller.getAttribute("data-visible") ?? "";
        if (position === 0) {
          setTightWindow(text);
        } else {
          setLooseWindow(text);
        }
      });
    };
    fill();
    const observer = new MutationObserver(fill);
    observer.observe(wrap, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
    onCleanup(() => observer.disconnect());
  });

  return (
    <div ref={wrap} class="stack">
      <VirtualList
        label="Invoices, no overscan"
        count={500}
        itemSize={28}
        height={140}
        overscan={0}
      />
      <p class="muted" data-log>
        overscan 0: {tightWindow() === "" ? "not measured yet" : tightWindow()}
      </p>
      <VirtualList
        label="Invoices, overscan three"
        count={500}
        itemSize={28}
        height={140}
        overscan={3}
      />
      <p class="muted" data-log>
        overscan 3: {looseWindow() === "" ? "not measured yet" : looseWindow()}
      </p>
    </div>
  );
}
