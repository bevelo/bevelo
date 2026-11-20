"use client";

import { cn } from "cn";
import { RotateCcwIcon } from "lucide-react";

// Ported from the reference docs' reset-button.tsx, minus its tooltip
// primitive: the button asks the figure's ExamplePreview for a fresh mount
// through the example-reset event.
function ResetButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      aria-label="Reset preview"
      title="Reset preview"
      onClick={(event) =>
        event.currentTarget
          .closest("figure")
          ?.dispatchEvent(new Event("example-reset"))
      }
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-frame-control text-subtle outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30",
        className,
      )}
    >
      <RotateCcwIcon className="size-3.5" />
    </button>
  );
}

export { ResetButton };
