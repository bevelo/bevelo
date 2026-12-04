// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Button } from "@bevelo/react/button";
import { Separator } from "@bevelo/react/separator";
import { Toggle, ToggleGroup } from "@bevelo/react/toggle";
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../forms/styles.css";

function Fixture() {
  const [action, setAction] = React.useState("");
  return (
    <div className="fixture">
      <button>Before</button>
      <Button className="button" render={<span />} onClick={() => setAction("span")}>
        Span button
      </Button>
      <Button className="button" disabled render={<a href="#old" />}>
        Old docs
      </Button>
      <Toggle
        onChange={(pressed) => setAction(pressed ? "star" : "unstar")}
        render={(props, state) => (
          <button {...props} className={`toggle ${state["pressed"] ? "is-pressed" : "is-unpressed"}`}>
            <span aria-hidden="true">{state["pressed"] ? "★" : "☆"}</span> Star
          </button>
        )}
      />
      <ToggleGroup
        className="toggle-group"
        aria-label="View"
        defaultValue={["grid"]}
        onChange={(value) => setAction(value.join(", "))}
      >
        <Toggle className="toggle" value="grid" render={<span />}>
          Grid
        </Toggle>
        <Toggle className="toggle" value="list" render={<span />}>
          List
        </Toggle>
      </ToggleGroup>
      <Separator className="rule" render={<hr />} />
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { mount };
