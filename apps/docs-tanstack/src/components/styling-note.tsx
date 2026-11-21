import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/react";
import { CircleHelpIcon } from "lucide-react";
import { cn } from "cn";

// Each note is its own popover: the panel names the package its trigger sits on.
function StylingNote({
  packageName,
  className,
}: {
  packageName: string;
  className?: string;
}) {
  return (
    <Popover placement="top-end" offset={6}>
      <PopoverTrigger>
        <button
          type="button"
          aria-label="About these examples"
          className={cn(
            "inline-flex size-[30px] shrink-0 items-center justify-center rounded-full text-subtle outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 data-open:bg-muted data-open:text-foreground",
            className,
          )}
        >
          <CircleHelpIcon className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent label="About these examples">
        <div className="w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-popover p-3 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground">
          <div className="font-medium">Just the essentials</div>
          <p className="mt-1 leading-relaxed text-muted-foreground">
            <code className="font-mono text-xs">{packageName}</code> handles
            behavior, not looks. These examples add just enough CSS to show how
            each component works, so you can see exactly what you&apos;re
            starting from.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export { StylingNote };
