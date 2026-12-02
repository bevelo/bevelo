"use client";

import { cn } from "cn";
import {
  Tooltip as TooltipPrimitive,
  TooltipContent as TooltipContentPrimitive,
  type TooltipProps,
} from "@bevelo/react";
import { Children, cloneElement, Fragment, isValidElement, type ComponentProps, type ReactNode } from "react";

function TooltipContent<TPayload = unknown>(_props: {
  className?: string;
  sideOffset?: number;
  children?: ReactNode | ((state: { payload: TPayload | undefined }) => ReactNode);
} & Omit<ComponentProps<typeof TooltipContentPrimitive>, "className" | "children">): ReactNode {
  return null;
}

function unwrapTooltipChildren(node: ReactNode): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;
    if (child.type === Fragment) {
      return cloneElement(child, undefined, unwrapTooltipChildren((child.props as { children?: ReactNode }).children));
    }
    if (child.type === TooltipContent) {
      const { className, sideOffset = 6, ...rest } = child.props as ComponentProps<typeof TooltipContent>;
      return (
        <TooltipContentPrimitive
          sideOffset={sideOffset}
          className={cn(
            "inline-flex origin-(--transform-origin) items-center gap-1.5 rounded-xl bg-foreground px-2.5 py-1 text-xs text-background transition-[opacity,scale] duration-100 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 data-instant:transition-none",
            className,
          )}
          {...rest}
        />
      );
    }
    return child;
  });
}

function Tooltip<TPayload = unknown>({ children, ...props }: TooltipProps<TPayload>) {
  return <TooltipPrimitive {...props}>{unwrapTooltipChildren(children)}</TooltipPrimitive>;
}

export { Tooltip, TooltipContent };
export { createTooltipController, TooltipTrigger } from "@bevelo/react";
