import { useCallback, useEffect, useState } from "react";
import { VirtualList } from "@bevelo/react";
import { createVirtualListController } from "@bevelo/react/virtual-list";
import type { ComponentDoc } from "../types";

/**
 * The scroller element as state, plus the ref callback that feeds it.
 *
 * A ref object is not enough here: on a server-rendered page the first
 * hydration pass has no element, so an effect that reads `ref.current` once
 * finds nothing and never looks again — the rows stay empty forever. State
 * re-runs the effect when the element actually arrives.
 */
function useVirtualListElement(): readonly [
  HTMLElement | null,
  (value: HTMLElement | null) => void,
] {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const ref = useCallback((value: HTMLElement | null) => {
    setElement(value);
  }, []);
  return [element, ref] as const;
}

const invoiceLabel = (index: number): string => "Invoice " + String(index + 1);

/**
 * Fills the visible placeholder rows, which is the host's job: the component
 * renders empty divs keyed by data-index and destroys a row when it leaves the
 * window. Watching the scroller's own patches keeps the content correct without
 * a render prop the component deliberately does not have.
 */
function useFilledRows(
  element: HTMLElement | null,
  format: (index: number) => string,
  onWindow: (visible: string) => void,
  emptyText = "",
): void {
  useEffect(() => {
    const root = element ?? undefined;
    if (root === undefined) {
      return;
    }
    const fill = (): void => {
      for (const row of root.querySelectorAll<HTMLElement>("[data-index]")) {
        const index = Number(row.dataset.index ?? "");
        if (!Number.isFinite(index)) {
          continue;
        }
        const text = format(index);
        if (row.textContent !== text) {
          row.textContent = text;
        }
      }
      const empty = root.querySelector<HTMLElement>("[data-empty]");
      if (empty !== null && emptyText !== "" && empty.textContent !== emptyText) {
        empty.textContent = emptyText;
      }
      onWindow(root.getAttribute("data-visible") ?? "");
    };
    fill();
    const observer = new MutationObserver(fill);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-visible"],
    });
    return () => observer.disconnect();
  }, [element, format, onWindow, emptyText]);
}

/**
 * Reads the scroller's own data-visible attribute without touching the rows —
 * the renderRow variant needs the window, not the row text.
 */
function useVisibleWindow(
  element: HTMLElement | null,
  onWindow: (visible: string) => void,
): void {
  useEffect(() => {
    const root = element ?? undefined;
    if (root === undefined) {
      return;
    }
    const read = (): void => onWindow(root.getAttribute("data-visible") ?? "");
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-visible"] });
    return () => observer.disconnect();
  }, [element, onWindow]);
}

export const doc: ComponentDoc = {
  name: "virtual-list",
  title: "Virtual list",
  description:
    "A windowed list: the element is the scroller and only the rows in view exist in the DOM. Rows are empty, fixed-height placeholders keyed by data-index that the host either fills itself or lets renderRow fill, so a list of thousands stays cheap while the content stays the host's business.",
  spec: "APG: List (windowed)",
  keyboard: [
    {
      keys: "PageDown PageUp Home End ArrowUp ArrowDown",
      does: "Scrolls the focused list. These are the browser's own scroll commands on the tabindex=0 scroller, not handlers in the component.",
    },
  ],
  notes: [
    "Rows are empty divs with a fixed inline height and data-index when the host has no renderRow. The filling examples below write text into each row from a MutationObserver on the scroller, so a row that leaves the window and comes back has to be filled again; renderRow removes that job.",
    "renderRow is the seam for row content that is computed from the data position: a function of the index only, whose result the React adapter converts with toChildren. Rows stay keyed by index, so a window that moves by one keeps the nodes it still shows and rebuilds the two that entered; the component never re-renders a row on its own, so content that depends on host state has to reach it through a prop that changes.",
    "With renderRow the row's children are replaced on every patch of the window: a row that leaves the window and comes back is built again from the same index, which is what makes the function's contract \"the row at this position\", not \"this DOM node\".",
    "itemSize is fixed, because a window computed from varying heights would need measurement this layer does not own.",
    "height is the viewport for the first paint, before the element has a box; from the first scroll on the element's own box is the truth, so a host can size the list with CSS instead.",
    "count is the size of the data set, not of the rendered window: it drives the spacer and the accessible count. A non-finite or negative count is normalised to zero, which also renders the empty slot.",
    "The scroller is the component root: role=list, tabindex=0, and data-visible holding the half-open window \"start-end\" (end exclusive).",
    "The rows are the list's own children and the spacer follows them, so role=list has listitem children as ARIA requires. Each row carries aria-setsize (the data count) and aria-posinset (its 1-based position), which is how a screen reader announces \"row 4 of 5000\" while four rows exist; the spacer is aria-hidden geometry.",

    "The controller exposes scrollToIndex(index, align) and visibleRange().",
  ],
  examples: [
    {
      id: "virtual-list-basic",
      title: "Basic",
      description:
        "A thousand rows in a 200px scroller. Only the visible window exists, and the log reads the component's own data-visible attribute as the window moves.",
      render() {
        const [list, listRef] = useVirtualListElement();
        const [windowText, setWindowText] = useState("");
        useFilledRows(list, invoiceLabel, setWindowText);
        return (
          <div className="stack">
            <VirtualList ref={listRef} label="Invoices" count={1000} itemSize={28} height={200} />
            <p className="muted" data-log>
              rendered window (end exclusive): {windowText === "" ? "not measured yet" : windowText}
            </p>
          </div>
        );
      },
    },
    {
      id: "virtual-list-empty",
      title: "Empty",
      description:
        "count={0} renders the data-empty slot instead of rows. The component has no message of its own, so the example fills that slot the same way it fills rows.",
      render() {
        const [list, listRef] = useVirtualListElement();
        const [windowText, setWindowText] = useState("");
        useFilledRows(list, invoiceLabel, setWindowText, "No invoices match this filter");
        return (
          <div className="stack">
            <VirtualList ref={listRef} label="Invoices" count={0} itemSize={28} height={80} />
            <p className="muted" data-log>
              data-visible: {windowText === "" ? "not measured yet" : windowText}
            </p>
          </div>
        );
      },
    },
    {
      id: "virtual-list-scroll-to-index",
      title: "Jump to a row",
      description:
        "scrollToIndex is the imperative API: the host can put any row at the start, centre or end of the viewport without knowing the scroll arithmetic, and the window follows.",
      render() {
        const [list, listRef] = useVirtualListElement();
        const [listController] = useState(createVirtualListController);
        const [windowText, setWindowText] = useState("");
        useFilledRows(list, invoiceLabel, setWindowText);
        return (
          <div className="stack">
            <div className="row">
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
              ref={listRef}
              controller={listController}
              label="Invoices"
              count={1000}
              itemSize={28}
              height={200}
            />
            <p className="muted" data-log>
              rendered window: {windowText === "" ? "not measured yet" : windowText}
            </p>
          </div>
        );
      },
    },
    {
      id: "virtual-list-overscan",
      title: "Overscan",
      description:
        "overscan is how many extra rows exist above and below the viewport. Zero keeps the window tight; three buys a little scrolling room at the cost of more nodes.",
      render() {
        const [tight, tightRef] = useVirtualListElement();
        const [loose, looseRef] = useVirtualListElement();
        const [tightWindow, setTightWindow] = useState("");
        const [looseWindow, setLooseWindow] = useState("");
        useFilledRows(tight, invoiceLabel, setTightWindow);
        useFilledRows(loose, invoiceLabel, setLooseWindow);
        return (
          <div className="stack">
            <VirtualList
              ref={tightRef}
              label="Invoices, no overscan"
              count={500}
              itemSize={28}
              height={140}
              overscan={0}
            />
            <p className="muted" data-log>
              overscan 0: {tightWindow === "" ? "not measured yet" : tightWindow}
            </p>
            <VirtualList
              ref={looseRef}
              label="Invoices, overscan three"
              count={500}
              itemSize={28}
              height={140}
              overscan={3}
            />
            <p className="muted" data-log>
              overscan 3: {looseWindow === "" ? "not measured yet" : looseWindow}
            </p>
          </div>
        );
      },
    },
    {
      id: "virtual-list-render-row",
      title: "Rows as JSX",
      description:
        "renderRow is a function of the data index: the React adapter converts the JSX it returns, so the row reads as a formatted invoice with a data-invoice attribute and still no per-row component state. Scroll it and the window line follows.",
      render() {
        const [list, listRef] = useVirtualListElement();
        const [windowText, setWindowText] = useState("");
        useVisibleWindow(list, setWindowText);
        return (
          <div className="stack">
            <VirtualList
              ref={listRef}
              label="Invoices, rendered from JSX"
              count={1000}
              itemSize={28}
              height={200}
              renderRow={(index) => (
                <span data-part="invoice" data-invoice={index + 1}>
                  {`INV-${String(index + 1).padStart(4, "0")} · £${((index % 9) + 1) * 25}.00`}
                </span>
              )}
            />
            <p className="muted" data-log>
              rendered window (end exclusive): {windowText === "" ? "not measured yet" : windowText}
            </p>
          </div>
        );
      },
    },
  ],
};
