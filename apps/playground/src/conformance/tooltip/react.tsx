// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@bevelo/react/popover";
import {
  Tooltip,
  TooltipArrow,
  TooltipContent,
  TooltipShortcut,
  TooltipTrigger,
  createTooltipController,
} from "@bevelo/react/tooltip";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  tooltipContentOptions,
  tooltipFixture,
  tooltipOptions,
  tooltipParts,
} from "../../../../../e2e/conformance/fixtures/tooltip";
import "./styles.css";

const controller = createTooltipController();

const parts = tooltipParts();

// The fixture's tooltip options under Tooltip's names: `delay` is `delayDuration`.
// `closeOnPress` and `type` are Bevelo props too; `toggleable`, `disabled` and
// `container` have none, so they are passed through for the specs that read them.
function beveloOptions() {
  const { delay, ...rest } = tooltipOptions();
  return { delayDuration: delay, ...rest } as { delayDuration: number; closeDelay?: number };
}

function Fixture() {
  const [action, setAction] = React.useState("");
  const options = beveloOptions();
  const { container } = tooltipOptions();
  const { save, toolbar, profile, info, publish, iconPopover } = tooltipFixture;
  const shortcut = { shortcut: save.shortcut } as object;
  const toggleable = { toggleable: true } as object;
  return (
    <div className="fixture tooltip-page">
      <button>Before</button>
      <Tooltip {...options} {...shortcut} controller={controller} defaultOpen={parts.open}>
        <TooltipTrigger disabled={parts.nativeDisabled} onClick={() => setAction("save")}>
          {save.trigger}
        </TooltipTrigger>
        <TooltipContent className="tooltip" {...tooltipContentOptions()}>
          <TooltipArrow className="arrow" />
          {save.content}
          <TooltipShortcut />
        </TooltipContent>
      </Tooltip>
      <div className="toolbar" role="group" aria-label="Formatting">
        {toolbar.map((item) => (
          <Tooltip key={item.content} {...options}>
            <TooltipTrigger>
              <span aria-hidden="true">{item.icon}</span>
            </TooltipTrigger>
            <TooltipContent className="tooltip">{item.content}</TooltipContent>
          </Tooltip>
        ))}
      </div>
      <Popover container={container ?? undefined}>
        <Tooltip {...options}>
          <TooltipTrigger render={<PopoverTrigger>{profile.trigger}</PopoverTrigger>} />
          <TooltipContent className="tooltip">{profile.content}</TooltipContent>
        </Tooltip>
        <PopoverContent className="popup" offset={8}>
          <PopoverTitle className="title">{profile.popover}</PopoverTitle>
          <div className="actions">
            <Tooltip {...options}>
              <TooltipTrigger>{profile.help.trigger}</TooltipTrigger>
              <TooltipContent className="tooltip">{profile.help.content}</TooltipContent>
            </Tooltip>
            <PopoverClose>{profile.close}</PopoverClose>
          </div>
        </PopoverContent>
      </Popover>
      <Tooltip {...options} {...toggleable}>
        <TooltipTrigger aria-label={info.trigger}>
          <span aria-hidden="true">i</span>
        </TooltipTrigger>
        <TooltipContent className="tooltip">{info.content}</TooltipContent>
      </Tooltip>
      {parts.disabled && (
        <Tooltip {...options}>
          <TooltipTrigger
            aria-disabled="true"
            onClick={(event) =>
              event.currentTarget.getAttribute("aria-disabled") !== "true" &&
              setAction(publish.action)
            }
          >
            {publish.trigger}
          </TooltipTrigger>
          <TooltipContent className="tooltip">{publish.content}</TooltipContent>
        </Tooltip>
      )}
      {parts.iconPopover && (
        <>
          <Popover container={container ?? undefined}>
            <Tooltip {...options}>
              <TooltipTrigger
                render={
                  <PopoverTrigger>
                    <span aria-hidden="true">{iconPopover.icon}</span>
                  </PopoverTrigger>
                }
              />
              <TooltipContent className="tooltip">{iconPopover.content}</TooltipContent>
            </Tooltip>
            <PopoverContent className="popup">{iconPopover.popover}</PopoverContent>
          </Popover>
          <Popover container={container ?? undefined}>
            <PopoverTrigger>
              <span aria-hidden="true">{iconPopover.unnamed}</span>
            </PopoverTrigger>
            <PopoverContent className="popup">{iconPopover.popover}</PopoverContent>
          </Popover>
        </>
      )}
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <button onClick={() => controller.open()}>Open with controller</button>
      {parts.shortcut && (
        <TooltipTrigger controller={controller}>
          {tooltipFixture.shortcut.trigger} <TooltipShortcut />
        </TooltipTrigger>
      )}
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

export { Fixture, mount };
