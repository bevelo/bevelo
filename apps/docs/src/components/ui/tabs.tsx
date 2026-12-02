// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client";

import { cn } from "cn";
import {
  Tabs as TabsPrimitive,
  TabsList as TabsListPrimitive,
  TabsPanel as TabsPanelPrimitive,
  TabsTab as TabsTabPrimitive,
} from "@bevelo/react/tabs";
import { Children, isValidElement, type ComponentProps, type ReactNode } from "react";

function collectTabItems(
  node: ReactNode,
  out: { value: string; label: string; disabled?: boolean }[] = [],
  seen = new Set<string>(),
) {
  for (const child of Children.toArray(node)) {
    if (!isValidElement(child)) continue;
    const elProps = child.props as { value?: unknown; disabled?: unknown; children?: ReactNode };
    if (
      (child.type === TabsTab || child.type === TabsTabPrimitive || child.type === TabsStackedPanel || child.type === TabsPanelPrimitive) &&
      typeof elProps.value === "string" &&
      !seen.has(elProps.value)
    ) {
      seen.add(elProps.value);
      out.push({
        value: elProps.value,
        label: elProps.value,
        ...(elProps.disabled === true ? { disabled: true } : {}),
      });
    }
    if (elProps.children !== undefined && child.type !== TabsPanelPrimitive && child.type !== TabsStackedPanel) {
      collectTabItems(elProps.children, out, seen);
    }
  }
  return out;
}

function Tabs({
  items: givenItems,
  onValueChange,
  children,
  ...props
}: ComponentProps<typeof TabsPrimitive> & {
  onValueChange?: ((value: string, details?: { event?: Event }) => void) | undefined;
}) {
  const items = givenItems ?? collectTabItems(children);
  return (
    <TabsPrimitive
      items={items}
      {...(onValueChange ? { onChange: (value: string) => onValueChange(value, {}) } : {})}
      {...props}
    >
      {children}
    </TabsPrimitive>
  );
}

function TabsList({
  className,
  ...props
}: Omit<ComponentProps<typeof TabsListPrimitive>, "className"> & {
  className?: string | undefined;
}) {
  return (
    <TabsListPrimitive
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1 overflow-x-auto scrollbar-none",
        className,
      )}
      {...props}
    />
  );
}

function TabsTab({
  className,
  ...props
}: Omit<ComponentProps<typeof TabsTabPrimitive>, "className"> & {
  className?: string | undefined;
}) {
  return (
    <TabsTabPrimitive
      className={cn(
        "group/tabs-tab inline-flex h-7 shrink-0 items-center border border-transparent px-2.5 font-mono text-[11px] tracking-[0.06em] whitespace-nowrap text-muted-foreground uppercase outline-none transition-colors select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue data-selected:border-foreground data-selected:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

// A panel that stays in layout while inactive, hidden with visibility instead
// of `hidden`, so panels stacked in one grid cell size to the tallest.
function TabsStackedPanel(props: ComponentProps<typeof TabsPanelPrimitive>) {
  return (
    <TabsPanelPrimitive
      {...props}
      render={({ hidden, ...rest }, state) => {
        const clean = { ...(rest as Record<string, unknown>) };
        delete clean.children;
        const body =
          typeof props.children === "function" ? props.children(state) : props.children;
        return (
          <div {...clean} data-inactive={hidden ? "" : undefined}>
            {body}
          </div>
        );
      }}
    />
  );
}

export { Tabs, TabsList, TabsStackedPanel, TabsTab };
export { TabsPanelPrimitive as TabsPanel };
