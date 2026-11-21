"use client";

import { Badge, Button, Progress, Spinner } from "@ui-kit/react";
import { useState } from "react";

type Agent = {
  id: string;
  name: string;
  role: string;
  status: "running" | "queued" | "done" | "failed";
  progress: number;
  task: string;
};

const agents: Agent[] = [
  { id: "a1", name: "Scout", role: "research", status: "running", progress: 64, task: "Reading the sortable spec" },
  { id: "a2", name: "Forge", role: "build", status: "running", progress: 31, task: "Writing the Vue adapter" },
  { id: "a3", name: "Lens", role: "review", status: "queued", progress: 0, task: "Queued behind Forge" },
  { id: "a4", name: "Echo", role: "docs", status: "done", progress: 100, task: "Updated the examples guide" },
  { id: "a5", name: "Mason", role: "test", status: "failed", progress: 78, task: "E2E flake on drag reorder" },
];

function AgentsDemo() {
  const [list, setList] = useState(agents);
  const [filter, setFilter] = useState<string | null>(null);
  const visible = filter ? list.filter((a) => a.status === filter) : list;

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {([null, "running", "queued", "done", "failed"] as const).map((status) => (
          <button
            key={status ?? "all"}
            type="button"
            onClick={() => setFilter(status)}
            className={`border px-2 py-0.5 font-mono text-[11px] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-blue ${
              filter === status
                ? "border-foreground bg-foreground text-background"
                : "border-foreground/20 text-muted-foreground hover:bg-foreground/[0.06]"
            }`}
          >
            {status ?? "all"}
          </button>
        ))}
        <Button
          label="Retry failed"
          onPress={() =>
            setList((current) =>
              current.map((a) => (a.status === "failed" ? { ...a, status: "queued", progress: 0 } : a)),
            )
          }
        />
      </div>
      <ul className="flex flex-col divide-y divide-foreground/10 border border-foreground/15">
        {visible.map((agent) => (
          <li key={agent.id} className="flex items-center gap-3 px-3 py-2.5">
            {agent.status === "running" ? (
              <Spinner size="sm" decorative />
            ) : (
              <span
                className={`inline-block h-2 w-2 ${
                  agent.status === "done"
                    ? "bg-emerald-500"
                    : agent.status === "failed"
                      ? "bg-rose-500"
                      : agent.status === "queued"
                        ? "bg-foreground/25"
                        : "bg-blue-500"
                }`}
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-[13px] font-medium text-foreground">{agent.name}</span>
                <Badge label={agent.role} variant="secondary" size="sm" />
              </div>
              <p className="truncate text-[12px] text-muted-foreground">{agent.task}</p>
            </div>
            {agent.status !== "queued" && agent.status !== "done" ? (
              <div className="w-24">
                <Progress value={agent.progress} showValue={false} label={agent.name} />
              </div>
            ) : (
              <span className="font-mono text-[11px] text-muted-foreground">
                {agent.status === "done" ? "100%" : "—"}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FlowDemo() {
  const [step, setStep] = useState(1);
  const steps = ["Trigger", "Gather", "Decide", "Act", "Report"];
  const edges = [
    [40, 90, 110, 90],
    [170, 90, 240, 90],
    [300, 90, 370, 90],
    [430, 90, 500, 90],
  ];

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="relative">
        <svg viewBox="0 0 560 120" className="h-28 w-full">
          {edges.map(([x1, y1, x2, y2], index) => (
            <line
              key={index}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={index < step ? "var(--foreground)" : "color-mix(in oklab, var(--foreground) 20%, transparent)"}
              strokeWidth="1.5"
              markerEnd="url(#flow-arrow)"
            />
          ))}
          <defs>
            <marker id="flow-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="var(--foreground)" />
            </marker>
          </defs>
        </svg>
        <div className="absolute inset-0 flex items-center justify-between px-1">
          {steps.map((name, index) => (
            <button
              key={name}
              type="button"
              onClick={() => setStep(index + 1)}
              className={`flex h-12 w-24 flex-col items-center justify-center border font-mono text-[11px] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-blue ${
                index + 1 <= step
                  ? "border-foreground bg-foreground text-background"
                  : "border-foreground/20 bg-background text-muted-foreground hover:bg-foreground/[0.06]"
              }`}
            >
              <span className="text-[9px] opacity-60">{String(index + 1).padStart(2, "0")}</span>
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between">
        <p className="font-mono text-[11px] text-muted-foreground">
          step {step}/5 · {steps[step - 1]}
        </p>
        <div className="flex gap-1">
          <Button label="Back" disabled={step === 1} onPress={() => setStep((s) => s - 1)} />
          <Button label="Next" disabled={step === steps.length} onPress={() => setStep((s) => s + 1)} />
        </div>
      </div>
    </div>
  );
}

export { AgentsDemo, FlowDemo };
