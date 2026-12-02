"use client";

import { cn } from "cn";
import {
  Dialog as DialogPrimitive,
  DialogBackdrop as DialogBackdropPrimitive,
  DialogContent as DialogContentPrimitive,
} from "@bevelo/react";
import { Children, cloneElement, Fragment, isValidElement, type ComponentProps, type ReactNode } from "react";

const backdrop =
  "fixed inset-0 bg-black/20 transition-opacity duration-150 supports-backdrop-filter:backdrop-blur-[2px] data-starting-style:opacity-0 data-ending-style:opacity-0 dark:bg-black/50";

function DialogContent(_props: Omit<ComponentProps<typeof DialogContentPrimitive>, "className"> & {
  instant?: boolean;
  initialFocus?: ComponentProps<typeof DialogPrimitive>["initialFocus"];
  className?: string | undefined;
  backdropClassName?: string | undefined;
}): ReactNode {
  return null;
}

function unwrapDialogChildren(
  node: ReactNode,
  opts: { initialFocus?: ComponentProps<typeof DialogPrimitive>["initialFocus"] },
): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;
    if (child.type === Fragment) {
      return cloneElement(child, undefined, unwrapDialogChildren((child.props as { children?: ReactNode }).children, opts));
    }
    if (child.type === DialogContent) {
      const { instant, initialFocus, className, backdropClassName, ...rest } =
        child.props as ComponentProps<typeof DialogContent>;
      if (initialFocus !== undefined) {
        opts.initialFocus = initialFocus;
      }
      return (
        <>
          <DialogBackdropPrimitive
            className={cn(
              instant ? "fixed inset-0 bg-black/20 dark:bg-black/50" : backdrop,
              backdropClassName,
            )}
          />
          <DialogContentPrimitive
            instant={instant}
            className={cn(
              "fixed top-[12vh] left-1/2 flex max-h-[min(32rem,76vh)] w-[calc(100%-3rem)] max-w-xl sm:w-[calc(100%-4rem)] -translate-x-1/2 flex-col overflow-hidden rounded-3xl bg-popover text-sm text-popover-foreground shadow-2xl ring-1 ring-foreground outline-none",
              !instant &&
                "transition-[opacity,scale] duration-150 data-starting-style:scale-[0.98] data-starting-style:opacity-0 data-ending-style:scale-[0.98] data-ending-style:opacity-0",
              className,
            )}
            {...rest}
          />
        </>
      );
    }
    return child;
  });
}

function Dialog({ children, initialFocus, ...props }: ComponentProps<typeof DialogPrimitive>) {
  const opts: { initialFocus?: ComponentProps<typeof DialogPrimitive>["initialFocus"] } = {
    initialFocus,
  };
  const mapped = unwrapDialogChildren(children, opts);
  return (
    <DialogPrimitive {...props} initialFocus={opts.initialFocus}>
      {mapped}
    </DialogPrimitive>
  );
}

export { Dialog, DialogContent };
export {
  DialogClose,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react";
