// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { Tooltip, TooltipContent, TooltipTrigger } from "@bevelo/react/tooltip";
import { createRoot } from "react-dom/client";
import "../tooltip/styles.css";

// Bevelo's TooltipTrigger and TooltipContent take a string className, not a
// function of the part's state; the specs that read it are marked fixme.
function Fixture() {
  return (
    <div className="fixture tooltip-page">
      <button>Before</button>
      <Tooltip delayDuration={100}>
        <TooltipTrigger render={<a href="#docs" />}>Docs</TooltipTrigger>
        <TooltipContent className="tooltip">Read the docs</TooltipContent>
      </Tooltip>
      <Tooltip delayDuration={100}>
        <TooltipTrigger
          render={(props, state) => (
            <button {...props}>
              Status <span aria-hidden="true">{state.open ? "●" : "○"}</span>
            </button>
          )}
        />
        <TooltipContent className="tooltip">All systems normal</TooltipContent>
      </Tooltip>
      <button>After</button>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />);
}

export { mount };
