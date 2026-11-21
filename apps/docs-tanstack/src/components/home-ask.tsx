"use client";

import { Button, Input } from "@ui-kit/react";
import { useEffect, useRef, useState } from "react";

const prompts = [
  "Add a sortable list to the docs",
  "Build a week view from the calendar",
  "Make the command palette searchable",
];

const reply =
  "Done — I composed the behaviors, generated the adapter files and mounted the example. The sortable list now drags with pointer and keyboard, and the docs page renders all five frameworks.";

function AskDemo() {
  const [text, setText] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [shown, setShown] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (asked === null) {
      return;
    }
    setShown(0);
    timer.current = setInterval(() => {
      setShown((count) => {
        if (count >= reply.length) {
          if (timer.current) {
            clearInterval(timer.current);
          }
          return count;
        }
        return count + 3;
      });
    }, 24);
    return () => {
      if (timer.current) {
        clearInterval(timer.current);
      }
    };
  }, [asked]);

  const submit = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      return;
    }
    setAsked(trimmed);
    setText("");
  };

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label="Ask the agent"
            placeholder="Describe the interface you need…"
            value={text}
            onValueChange={setText}
            onEnter={submit}
          />
        </div>
        <Button label="Ask" onPress={() => submit(text)} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {prompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => submit(prompt)}
            className="border border-foreground/20 px-2 py-1 font-mono text-[11px] text-muted-foreground transition-colors outline-none hover:bg-foreground/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-blue"
          >
            {prompt}
          </button>
        ))}
      </div>
      {asked !== null && (
        <div className="flex flex-col gap-2 border border-foreground/15 bg-foreground/[0.02] p-3">
          <p className="font-mono text-[11px] text-muted-foreground">you: {asked}</p>
          <p className="text-[13px] leading-relaxed text-foreground">
            {reply.slice(0, shown)}
            {shown < reply.length && <span className="animate-pulse">▍</span>}
          </p>
        </div>
      )}
    </div>
  );
}

export { AskDemo };
