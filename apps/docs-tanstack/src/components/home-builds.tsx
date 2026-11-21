"use client";

import { Button, Timeline } from "@ui-kit/react";
import { useRef, useState } from "react";

function CanvasDemo() {
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const onPointerDown = (event: React.PointerEvent) => {
    drag.current = { x: event.clientX, y: event.clientY, vx: view.x, vy: view.y };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const start = drag.current;
    if (!start) {
      return;
    }
    setView((v) => ({
      ...v,
      x: start.vx + event.clientX - start.x,
      y: start.vy + event.clientY - start.y,
    }));
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const nodes = [
    { id: "a", label: "Source", x: 40, y: 50, w: 120 },
    { id: "b", label: "Transform", x: 240, y: 30, w: 130 },
    { id: "c", label: "Validate", x: 450, y: 80, w: 120 },
    { id: "d", label: "Publish", x: 240, y: 160, w: 120 },
    { id: "e", label: "Notify", x: 450, y: 190, w: 110 },
  ];
  const edges: [string, string][] = [
    ["a", "b"],
    ["b", "c"],
    ["b", "d"],
    ["c", "e"],
    ["d", "e"],
  ];
  const at = (id: string) => nodes.find((node) => node.id === id)!;

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex items-center gap-1">
        <Button label="Zoom out" onPress={() => setView((v) => ({ ...v, zoom: Math.max(0.5, v.zoom - 0.25) }))} />
        <Button label="Zoom in" onPress={() => setView((v) => ({ ...v, zoom: Math.min(2, v.zoom + 0.25) }))} />
        <Button label="Reset" onPress={() => setView({ x: 0, y: 0, zoom: 1 })} />
        <span className="ml-auto font-mono text-[11px] text-muted-foreground">
          {Math.round(view.zoom * 100)}%
        </span>
      </div>
      <div
        className="relative h-56 w-full touch-none overflow-hidden border border-foreground/15 bg-foreground/[0.02]"
        style={{
          backgroundImage:
            "radial-gradient(circle, color-mix(in oklab, var(--foreground) 18%, transparent) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
          cursor: drag.current ? "grabbing" : "grab",
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className="absolute top-0 left-0"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            transformOrigin: "0 0",
          }}
        >
          <svg className="absolute top-0 left-0 h-[260px] w-[620px] overflow-visible">
            {edges.map(([from, to]) => {
              const a = at(from);
              const b = at(to);
              const x1 = a.x + a.w;
              const y1 = a.y + 22;
              const x2 = b.x;
              const y2 = b.y + 22;
              const mx = (x1 + x2) / 2;
              return (
                <path
                  key={`${from}-${to}`}
                  d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`}
                  fill="none"
                  stroke="var(--hairline, color-mix(in oklab, var(--foreground) 25%, transparent))"
                  strokeWidth="1.5"
                />
              );
            })}
          </svg>
          {nodes.map((node) => (
            <div
              key={node.id}
              className="absolute flex h-11 items-center border border-foreground/20 bg-background px-3 font-mono text-[12px] text-foreground shadow-sm"
              style={{ left: node.x, top: node.y, width: node.w }}
            >
              {node.label}
            </div>
          ))}
        </div>
      </div>
      <p className="font-mono text-[11px] text-muted-foreground">drag to pan, buttons to zoom</p>
    </div>
  );
}

function TimelineDemo() {
  return (
    <Timeline
      label="Release pipeline"
      items={[
        {
          id: "commit",
          title: "Commit pushed",
          description: "main moved to 4f2a91c with the sortable rewrite.",
          time: "09:12",
          status: "complete",
        },
        {
          id: "ci",
          title: "CI green",
          description: "412 tests passed across five framework adapters.",
          time: "09:31",
          status: "complete",
        },
        {
          id: "review",
          title: "Review approved",
          description: "Two approvals, no requested changes.",
          time: "10:05",
          status: "complete",
        },
        {
          id: "deploy",
          title: "Deploy staged",
          description: "Canary at 5%, watching error budgets.",
          time: "10:40",
          status: "active",
        },
        {
          id: "announce",
          title: "Release notes",
          description: "Draft queued for the changelog.",
          status: "pending",
        },
      ]}
    />
  );
}

export { CanvasDemo, TimelineDemo };
