import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";

// Ported from the reference docs' code-tabs.tsx: the bar above a framed code
// block or example - file tabs on the left, the block's own actions on the
// right. The package-manager and framework selects it also ships need the
// site's preferences system; this app's generated pages do not use them yet.
function TabBar({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2 border-b border-border/60 p-frame",
        className,
      )}
      {...props}
    />
  );
}

/** The reference TabsTab look, for the tablists this app drives itself. */
const tabClass =
  "inline-flex h-7 shrink-0 items-center border border-transparent px-2.5 font-mono text-[11px] tracking-[0.06em] whitespace-nowrap text-muted-foreground uppercase outline-none transition-colors select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue";

function tabSelected(selected: boolean, extra?: string) {
  return cn(tabClass, selected && "border-foreground text-foreground", extra);
}

// A panel that stays in layout while inactive, hidden with visibility instead
// of `hidden`, so panels stacked in one grid cell size to the tallest.
function StackedPanel({
  inactive,
  children,
  className,
}: {
  inactive: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-inactive={inactive ? "" : undefined} className={className}>
      {children}
    </div>
  );
}

export { StackedPanel, TabBar, tabSelected };
