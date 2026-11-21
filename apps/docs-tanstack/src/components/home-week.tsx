"use client";

import { useState } from "react";

const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const hours = [9, 10, 11, 12, 13, 14, 15, 16];

type Event = { id: string; day: number; start: number; span: number; title: string; tone: string };

const initial: Event[] = [
  { id: "standup", day: 0, start: 9, span: 1, title: "Standup", tone: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  { id: "design", day: 1, start: 10, span: 2, title: "Design review", tone: "bg-violet-500/15 text-violet-700 dark:text-violet-300" },
  { id: "build", day: 1, start: 13, span: 3, title: "Build sprint", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  { id: "demo", day: 3, start: 14, span: 1, title: "Demo", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  { id: "retro", day: 4, start: 15, span: 1, title: "Retro", tone: "bg-rose-500/15 text-rose-700 dark:text-rose-300" },
];

const ROW = 34;
const GUTTER = 44;

function WeekDemo() {
  const [events, setEvents] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; day: number; start: number } | null>(null);

  const onCellDown = (day: number, hour: number) => (event: React.PointerEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-event]")) {
      return;
    }
    const id = `e${events.length + 1}`;
    setEvents((list) => [...list, { id, day, start: hour, span: 1, title: "New event", tone: "bg-foreground/10 text-foreground" }]);
    setSelected(id);
    setDrag({ id, day, start: hour });
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  const onCellMove = (day: number, hour: number) => () => {
    if (!drag) {
      return;
    }
    setEvents((list) =>
      list.map((item) =>
        item.id === drag.id ? { ...item, day, start: Math.min(hour, 16 - item.span + 1) } : item,
      ),
    );
  };

  const onCellUp = () => setDrag(null);

  return (
    <div className="flex w-full flex-col">
      <div className="grid border border-foreground/15" style={{ gridTemplateColumns: `${GUTTER}px repeat(5, 1fr)` }}>
        <div className="border-b border-foreground/15" />
        {days.map((day) => (
          <div key={day} className="border-b border-l border-foreground/15 px-2 py-1.5 text-center font-mono text-[11px] text-muted-foreground">
            {day}
          </div>
        ))}
        {hours.map((hour) => (
          <div key={hour} className="contents">
            <div className="relative border-foreground/15 py-1 pr-2 text-right font-mono text-[10px] text-muted-foreground">
              {hour}:00
            </div>
            {days.map((_, day) => (
              <div
                key={`${hour}-${day}`}
                data-cell={`${day}-${hour}`}
                className="relative border-b border-l border-foreground/10"
                style={{ height: ROW }}
                onPointerDown={onCellDown(day, hour)}
                onPointerEnter={onCellMove(day, hour)}
                onPointerUp={onCellUp}
              >
                {events
                  .filter((item) => item.day === day && item.start === hour)
                  .map((item) => (
                    <div
                      key={item.id}
                      data-event
                      onClick={() => setSelected(item.id)}
                      className={`absolute inset-x-0.5 top-0.5 z-10 cursor-pointer overflow-hidden border border-foreground/10 px-1.5 py-0.5 text-[10px] leading-tight ${item.tone} ${selected === item.id ? "ring-1 ring-foreground/40" : ""}`}
                      style={{ height: item.span * ROW - 4 }}
                    >
                      {item.title}
                    </div>
                  ))}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="mt-2 font-mono text-[11px] text-muted-foreground">
        {selected ? `selected: ${events.find((e) => e.id === selected)?.title}` : "click a cell to add an event, drag across cells to move it"}
      </p>
    </div>
  );
}

export { WeekDemo };
