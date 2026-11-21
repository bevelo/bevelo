"use client";

import { Badge, Button, Checkbox, Slider, Switch } from "@ui-kit/react";
import { useState } from "react";

type Action = { id: number; label: string; detail: string };

function OperateDemo() {
  const [actions, setActions] = useState<Action[]>([]);
  const [auto, setAuto] = useState(true);
  const [density, setDensity] = useState(50);
  const [notify, setNotify] = useState(true);
  const [log, setLog] = useState("");

  const act = (label: string, detail: string) => {
    setActions((list) => [{ id: Date.now(), label, detail }, ...list].slice(0, 6));
    setLog(`${label} — ${detail}`);
  };

  return (
    <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-[1fr_1.2fr]">
      <div className="flex flex-col gap-3 border border-foreground/15 p-3">
        <p className="font-mono text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
          Controls the agent can reach
        </p>
        <Switch
          label="Auto-advance pipeline"
          checked={auto}
          onCheckedChange={(next) => {
            setAuto(next);
            act("toggle auto-advance", next ? "on" : "off");
          }}
        />
        <Checkbox
          label="Notify on completion"
          checked={notify}
          onCheckedChange={(next) => {
            setNotify(next);
            act("toggle notifications", next ? "on" : "off");
          }}
        />
        <Slider
          label="Batch density"
          value={density}
          onValueChange={(next) => {
            setDensity(next);
            act("set batch density", `${next}%`);
          }}
          step={5}
        />
        <div className="mt-auto flex flex-wrap gap-1.5">
          <Button label="Run stage" onPress={() => act("run stage", "deploy")} />
          <Button label="Pause" onPress={() => act("pause", "pipeline")} />
          <Button label="Rollback" onPress={() => act("rollback", "last deploy")} />
        </div>
      </div>
      <div className="flex flex-col gap-2 border border-foreground/15 p-3">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] tracking-[0.08em] text-muted-foreground uppercase">
            Agent actions
          </p>
          <Badge label={auto ? "live" : "paused"} variant={auto ? "secondary" : "outline"} size="sm" dot />
        </div>
        {actions.length === 0 ? (
          <p className="text-[12px] text-muted-foreground">
            The agent reads this page and works the controls directly — every press above lands here.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {actions.map((action) => (
              <li key={action.id} className="flex items-baseline justify-between gap-2 font-mono text-[11px]">
                <span className="text-foreground">{action.label}</span>
                <span className="text-muted-foreground">{action.detail}</span>
              </li>
            ))}
          </ul>
        )}
        {log && <p className="mt-auto border-t border-foreground/10 pt-2 font-mono text-[11px] text-muted-foreground">{log}</p>}
      </div>
    </div>
  );
}

export { OperateDemo };
