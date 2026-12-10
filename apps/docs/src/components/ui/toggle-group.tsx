"use client";

import { cn } from "cn";
import { createDetails } from "@bevelo/core";
import { Toggle as TogglePrimitive } from "@bevelo/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@bevelo/react/toggle-group";
import {
  Children,
  createContext,
  isValidElement,
  useContext,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

interface ToggleGroupContextValue {
  readonly values: readonly string[];
  readonly toggleValue: (value: string) => void;
}

const ToggleGroupContext = createContext<ToggleGroupContextValue | null>(null);

function ToggleGroup({
  className,
  value: controlledValue,
  defaultValue = [],
  multiple = false,
  onChange,
  items,
  children,
  ...props
}: Omit<ComponentProps<typeof ToggleGroupPrimitive>, "className"> & {
  className?: string;
  multiple?: boolean;
  children?: ReactNode;
}) {
  const [uncontrolled, setUncontrolled] = useState<readonly string[]>(defaultValue);
  const values = controlledValue ?? uncontrolled;
  const groupRef = useRef<HTMLDivElement>(null);

  if (items !== undefined) {
    return (
      <ToggleGroupPrimitive
        value={values}
        type={multiple ? "multiple" : "single"}
        {...(onChange === undefined ? {} : { onChange })}
        items={items}
        className={cn("flex w-fit items-center gap-1", className)}
        {...props}
      />
    );
  }

  const toggleValue = (itemValue: string) => {
    const active = values.includes(itemValue);
    let next: string[];
    if (multiple) {
      next = active ? values.filter((v) => v !== itemValue) : [...values, itemValue];
    } else {
      next = active ? [] : [itemValue];
    }
    const details = createDetails({ reason: "item-press" as const });
    onChange?.(next, details);
    if (!details.canceled && controlledValue === undefined) {
      setUncontrolled(next);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End") {
      return;
    }
    const buttons = Array.from(groupRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    if (buttons.length === 0) return;
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex = 0;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % buttons.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + buttons.length) % buttons.length;
    else if (event.key === "End") nextIndex = buttons.length - 1;
    event.preventDefault();
    buttons[nextIndex]?.focus();
  };

  const ariaLabelRaw = props.label ?? props["aria-label"];
  const ariaLabel = typeof ariaLabelRaw === "string" ? ariaLabelRaw : undefined;

  return (
    <ToggleGroupContext.Provider value={{ values, toggleValue }}>
      <div
        ref={groupRef}
        role="group"
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        className={cn("flex w-fit items-center gap-1", className)}
      >
        {children}
      </div>
    </ToggleGroupContext.Provider>
  );
}

function Toggle({
  className,
  value,
  pressed: controlledPressed,
  onClick,
  children,
  "aria-label": ariaLabelProp,
  ...props
}: Omit<ComponentProps<typeof TogglePrimitive>, "className" | "pressed"> & {
  className?: string | undefined;
  value?: string | undefined;
  pressed?: boolean | undefined;
  "aria-label"?: string | undefined;
  onClick?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
}) {
  const group = useContext(ToggleGroupContext);
  const pressed = group !== null && value !== undefined ? group.values.includes(value) : controlledPressed;

  const baseClass = cn(
    "hit-area inline-flex size-8 items-center justify-center border border-transparent text-muted-foreground outline-none transition-colors select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue data-pressed:border-foreground data-pressed:text-foreground [&_svg:not([class*='size-'])]:size-4",
    className,
  );

  if (group !== null && value !== undefined) {
    return (
      <TogglePrimitive
        {...(pressed !== undefined ? { pressed } : {})}
        onChange={() => {}}
        {...props}
        children={children}
        render={(partProps) => {
          const content = (partProps as { children?: ReactNode }).children;
          return (
            <button
              {...(partProps as Record<string, unknown>)}
              type="button"
              aria-label={ariaLabelProp ?? props.ariaLabel}
              className={baseClass}
              onClick={(event) => {
                group.toggleValue(value);
                onClick?.(event);
              }}
            >
              {isValidElement(content) || Children.count(content) > 0 ? content : null}
            </button>
          );
        }}
      />
    );
  }

  return (
    <TogglePrimitive
      {...(pressed !== undefined ? { pressed } : {})}
      {...props}
      children={children}
      render={(partProps) => (
        <button {...(partProps as Record<string, unknown>)} className={baseClass}>
          {(partProps as { children?: ReactNode }).children}
        </button>
      )}
    />
  );
}

export { Toggle, ToggleGroup };
