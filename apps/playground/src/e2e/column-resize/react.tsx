import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useColumnResize } from "@bevelo/react/column-resize";

const IDS = ["title", "owner", "status"] as const;
type ColumnId = (typeof IDS)[number];
type Widths = Record<ColumnId, number>;

const START: Widths = { title: 240, owner: 180, status: 140 };
const MIN: Widths = { title: 240, owner: 80, status: 80 };
const MAX_WIDTH = 420;

function HeaderCell({
  id,
  width,
  frozenLeft,
  surface,
  onWidth,
  onCommit,
}: {
  readonly id: ColumnId;
  readonly width: number;
  readonly frozenLeft: number | undefined;
  readonly surface: () => HTMLElement | null;
  readonly onWidth: (id: ColumnId, width: number) => void;
  readonly onCommit: (id: ColumnId, width: number) => void;
}) {
  const renders = useRef(0);
  renders.current += 1;
  const resize = useColumnResize({
    width,
    min: MIN[id],
    max: MAX_WIDTH,
    surface,
    onInput: (next, details) => {
      if (details.reason === "step-key") onWidth(id, next);
    },
    onCommit: (next) => onCommit(id, next),
  });
  return (
    <div
      ref={resize.columnRef}
      data-column={id}
      data-render-count={String(renders.current)}
      className={"e2e-column-resize-header" + (frozenLeft === undefined ? "" : " e2e-column-resize-frozen")}
      style={{ width, ...(frozenLeft === undefined ? {} : { left: frozenLeft }) }}
    >
      <span>{id}</span>
      <span ref={resize.handleRef} {...resize.handleProps} aria-label={"Resize " + id} data-handle={id} />
    </div>
  );
}

function Table() {
  const [widths, setWidths] = useState<Widths>(START);
  const [committed, setCommitted] = useState("none");
  const root = useRef<HTMLDivElement | null>(null);
  const params = new URLSearchParams(window.location.search);
  const rtl = params.get("dir") === "rtl";
  const frozen = params.get("frozen") === "1";
  const surface = () => root.current;
  const setWidth = (id: ColumnId, width: number): void => {
    setWidths((current) => ({ ...current, [id]: width }));
  };
  const commit = (id: ColumnId, width: number): void => {
    setWidth(id, width);
    setCommitted(id + ":" + String(width));
  };
  const template = IDS.map((id) => String(widths[id]) + "px").join(" ") + (frozen ? " 80px" : "");
  const frozenLeft = (id: ColumnId): number | undefined => {
    if (!frozen) return undefined;
    if (id === "title") return 0;
    if (id === "owner") return widths.title;
    return undefined;
  };
  return (
    <>
      <div
        ref={root}
        dir={rtl ? "rtl" : "ltr"}
        data-column-resize-root=""
        className={"e2e-column-resize-table" + (frozen ? " e2e-column-resize-frozen-mode" : "")}
      >
        <div className="e2e-column-resize-head" style={{ gridTemplateColumns: template }}>
          {IDS.map((id) => (
            <HeaderCell
              key={id}
              id={id}
              width={widths[id]}
              frozenLeft={frozenLeft(id)}
              surface={surface}
              onWidth={setWidth}
              onCommit={commit}
            />
          ))}
          {frozen ? <div className="e2e-column-resize-header e2e-column-resize-filler" aria-hidden="true" /> : null}
        </div>
        {Array.from({ length: 5 }, (_, row) => (
          <div key={row} className="e2e-column-resize-row" style={{ gridTemplateColumns: template }}>
            {IDS.map((id) => {
              const left = frozenLeft(id);
              return (
                <div
                  key={id}
                  className={"e2e-column-resize-cell" + (left === undefined ? "" : " e2e-column-resize-frozen")}
                  style={{ width: widths[id], ...(left === undefined ? {} : { left }) }}
                >
                  {id + "-" + String(row + 1)}
                </div>
              );
            })}
            {frozen ? <div className="e2e-column-resize-cell e2e-column-resize-filler" aria-hidden="true" /> : null}
          </div>
        ))}
      </div>
      <output data-state-text="">
        {IDS.map((id) => id + ":" + String(widths[id])).join(",") + "|commit:" + committed}
      </output>
    </>
  );
}

export function mount(root: HTMLElement): void {
  createRoot(root).render(<Table />);
}
