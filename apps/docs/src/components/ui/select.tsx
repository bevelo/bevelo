// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
"use client";

import { cn } from "cn";
import {
  Select as SelectPrimitive,
  SelectContent as SelectContentPrimitive,
  SelectGroupLabel as SelectGroupLabelPrimitive,
  SelectItem as SelectItemPrimitive,
  SelectItemIndicator,
  SelectSeparator as SelectSeparatorPrimitive,
  SelectTrigger as SelectTriggerPrimitive,
} from "@bevelo/react/select";
import { CheckIcon, ChevronDownIcon, ChevronsUpDownIcon } from "lucide-react";
import { Children, cloneElement, Fragment, isValidElement, type ComponentProps, type ReactNode } from "react";

const triggers = {
  default:
    "flex h-8 w-full items-center justify-between gap-1.5 rounded-2xl border border-transparent bg-foreground/5 px-3 text-sm hover:bg-foreground/[0.07] focus-visible:border-ring",
  ghost:
    "-mx-1.5 inline-flex h-7 items-center gap-1 rounded-lg px-1.5 text-sm hover:bg-foreground/5 data-open:bg-foreground/5",
};

type SelectItemOption = { value: string; label: string };

function SelectTrigger({
  variant = "default",
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof SelectTriggerPrimitive>, "className" | "children"> & {
  variant?: keyof typeof triggers;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <SelectTriggerPrimitive
      className={cn(
        "outline-none transition-[color,background-color,box-shadow] select-none focus-visible:ring-3 focus-visible:ring-ring/30 data-placeholder:text-muted-foreground",
        triggers[variant],
        className,
      )}
      {...props}
    >
      {children}
      {variant === "ghost" ? (
        <ChevronDownIcon className="size-3.5 shrink-0 text-subtle" />
      ) : (
        <ChevronsUpDownIcon className="size-3.5 shrink-0 text-subtle" />
      )}
    </SelectTriggerPrimitive>
  );
}

function SelectContent({
  className,
  ...props
}: Omit<ComponentProps<typeof SelectContentPrimitive>, "className"> & {
  className?: string;
}) {
  return (
    <SelectContentPrimitive
      className={cn(
        "max-h-(--available-height) min-w-(--anchor-width) origin-(--transform-origin) overflow-y-auto rounded-2xl bg-popover p-1 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground outline-none transition-[opacity,scale] duration-100 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 dark:ring-foreground/10",
        className,
      )}
      {...props}
    />
  );
}

function SelectItem({
  className,
  children,
  ...props
}: Omit<ComponentProps<typeof SelectItemPrimitive>, "className" | "children"> & {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <SelectItemPrimitive
      className={cn(
        "relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 ps-2 pe-8 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
      <SelectItemIndicator className="absolute end-2 flex size-4 items-center justify-center">
        <CheckIcon className="size-4" />
      </SelectItemIndicator>
    </SelectItemPrimitive>
  );
}

function SelectGroupLabel({
  className,
  ...props
}: Omit<ComponentProps<typeof SelectGroupLabelPrimitive>, "className"> & {
  className?: string;
}) {
  return (
    <SelectGroupLabelPrimitive
      className={cn("px-2 pt-1.5 pb-1 text-[13px] text-subtle", className)}
      {...props}
    />
  );
}

function SelectSeparator({
  className,
  ...props
}: Omit<ComponentProps<typeof SelectSeparatorPrimitive>, "className"> & {
  className?: string;
}) {
  return (
    <SelectSeparatorPrimitive
      className={cn("mx-2 my-1 h-px bg-border/70", className)}
      {...props}
    />
  );
}

function mapSelectChildren(
  node: ReactNode,
  placement: { side?: ComponentProps<typeof SelectPrimitive>["side"]; align?: ComponentProps<typeof SelectPrimitive>["align"]; offset?: number; alignOffset?: number },
): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;
    if (child.type === Fragment) {
      return cloneElement(child, undefined, mapSelectChildren((child.props as { children?: ReactNode }).children, placement));
    }
    if (child.type === SelectTrigger) {
      const { variant = "default", className, children: kids, ...rest } = child.props as ComponentProps<typeof SelectTrigger>;
      return (
        <SelectTriggerPrimitive
          className={cn(
            "outline-none transition-[color,background-color,box-shadow] select-none focus-visible:ring-3 focus-visible:ring-ring/30 data-placeholder:text-muted-foreground",
            triggers[variant],
            className,
          )}
          {...rest}
        >
          {kids}
          {variant === "ghost" ? (
            <ChevronDownIcon className="size-3.5 shrink-0 text-subtle" />
          ) : (
            <ChevronsUpDownIcon className="size-3.5 shrink-0 text-subtle" />
          )}
        </SelectTriggerPrimitive>
      );
    }
    if (child.type === SelectContent) {
      const { className, children: kids, side, align, offset, alignOffset, ...rest } =
        child.props as ComponentProps<typeof SelectContent>;
      if (side !== undefined) placement.side = side;
      if (align !== undefined) placement.align = align;
      if (offset !== undefined) placement.offset = offset;
      if (alignOffset !== undefined) placement.alignOffset = alignOffset;
      return (
        <SelectContentPrimitive
          className={cn(
            "max-h-(--available-height) min-w-(--anchor-width) origin-(--transform-origin) overflow-y-auto rounded-2xl bg-popover p-1 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground outline-none transition-[opacity,scale] duration-100 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 dark:ring-foreground/10",
            className,
          )}
          {...rest}
        >
          {mapSelectChildren(kids, placement)}
        </SelectContentPrimitive>
      );
    }
    if (child.type === SelectItem) {
      const { className, children: kids, ...rest } = child.props as ComponentProps<typeof SelectItem>;
      return (
        <SelectItemPrimitive
          className={cn(
            "relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 ps-2 pe-8 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4",
            className,
          )}
          {...rest}
        >
          {kids}
          <SelectItemIndicator className="absolute end-2 flex size-4 items-center justify-center">
            <CheckIcon className="size-4" />
          </SelectItemIndicator>
        </SelectItemPrimitive>
      );
    }
    if (child.type === SelectGroupLabel) {
      const { className, ...rest } = child.props as ComponentProps<typeof SelectGroupLabel>;
      return <SelectGroupLabelPrimitive className={cn("px-2 pt-1.5 pb-1 text-[13px] text-subtle", className)} {...rest} />;
    }
    if (child.type === SelectSeparator) {
      const { className, ...rest } = child.props as ComponentProps<typeof SelectSeparator>;
      return <SelectSeparatorPrimitive className={cn("mx-2 my-1 h-px bg-border/70", className)} {...rest} />;
    }
    const kids = (child.props as { children?: ReactNode }).children;
    return kids !== undefined ? cloneElement(child, undefined, mapSelectChildren(kids, placement)) : child;
  });
}

function Select({
  items: _items,
  options,
  onValueChange,
  children,
  ...props
}: ComponentProps<typeof SelectPrimitive> & {
  items?: readonly SelectItemOption[];
  onValueChange?: (value: string, details?: Record<string, unknown>) => void;
}) {
  const placement: {
    side?: ComponentProps<typeof SelectPrimitive>["side"];
    align?: ComponentProps<typeof SelectPrimitive>["align"];
    offset?: number;
    alignOffset?: number;
  } = {};
  const mapped = mapSelectChildren(children, placement);
  return (
    <SelectPrimitive
      {...placement}
      {...(children === undefined ? { options: options ?? _items } : {})}
      onChange={
        onValueChange
          ? (next) => {
              if (typeof next === "string") onValueChange(next, {});
            }
          : undefined
      }
      {...props}
    >
      {mapped}
    </SelectPrimitive>
  );
}

export {
  Select,
  SelectContent,
  SelectGroupLabel,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
};
export { SelectGroup, SelectValue } from "@bevelo/react/select";
