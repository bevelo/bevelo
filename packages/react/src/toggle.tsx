/**
 * @stable
 */
import type { ReactNode, Ref } from "react";
import { togglePrimitive } from "@ui-kit/core";
import type {
  Child,
  PrimitiveToggleOptions,
} from "@ui-kit/core";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { RenderProp } from "./primitive";

/**
 * The props a toggle takes.
 *
 * `onChange` is the canonical event name; the kit's older `onPressedChange`
 * still works as an alias. Core folds the pair, so a host writes either name and
 * gets one call per gesture.
 */
export type ToggleProps = {
  /** The host's value. A present value makes the toggle controlled. */
  pressed?: boolean;
  /** What is pressed when the host does not control it. */
  defaultPressed?: boolean;
  /** Refuses every press. */
  disabled?: boolean;
  /** The button's visible text, and its accessible name. */
  label?: string;
  /** An accessible name for an icon-only toggle. */
  ariaLabel?: string;
  /** Names the toggle from another element, for a label owned by the host. */
  labelledBy?: string;
  /**
   * An icon before the label: React content (a kit icon, an element) or the
   * description list the prop took before slots existed.
   */
  icon?: ReactNode | readonly Child[];
  /** Reports the next value; the host owns what follows. */
  onChange?: (pressed: boolean) => void;
  /** Older name for `onChange`; core folds the pair. */
  onPressedChange?: (pressed: boolean) => void;
  render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  /** The button element. */
  ref?: Ref<HTMLElement>;
};

/** Whether a value is a description child rather than React content. */
function isDescriptionChild(child: unknown): boolean {
  if (
    typeof child === "string" ||
    typeof child === "number" ||
    child === null ||
    child === undefined ||
    child === false
  ) {
    return true;
  }
  return typeof child === "object" && child !== null && "tag" in child;
}

/** Whether the toggle was given an icon at all. */
function hasIcon(icon: ToggleProps["icon"]): boolean {
  if (icon === undefined || icon === null || icon === false) {
    return false;
  }
  return Array.isArray(icon) ? icon.length > 0 : true;
}

/**
 * The icon as React content: description children are turned into elements (a
 * host that already builds Child[] keeps working), everything else is React's.
 */
function iconContent(icon: ToggleProps["icon"]): ReactNode {
  if (icon === undefined || icon === null || icon === false) {
    return undefined;
  }
  const list: readonly unknown[] = Array.isArray(icon) ? icon : [icon];
  if (!list.every(isDescriptionChild)) {
    return icon as ReactNode;
  }
  return descriptionNodes(list as readonly Child[]);
}

/**
 * A button that stays pressed, for a formatting or view mode that applies
 * immediately. It is a native button with `aria-pressed`, so it needs no key
 * handling of its own: Enter and Space already produce the click.
 *
 * The icon is decoration when a label names the button, and its own content is
 * the name when none does.
 */
export function Toggle(props: ToggleProps): ReactNode {
  const {
    icon,
    label,
    pressed,
    defaultPressed,
    disabled,
    ariaLabel,
    labelledBy,
    onChange,
    onPressedChange,
    render,
    ref,
  } = props;
  const options: PrimitiveToggleOptions = {
    ...(pressed === undefined ? {} : { pressed }),
    ...(defaultPressed === undefined ? {} : { defaultPressed }),
    disabled: disabled === true,
    label: label ?? "",
    ariaLabel: ariaLabel ?? "",
    labelledBy: labelledBy ?? "",
    ...(onChange === undefined ? {} : { onChange }),
    ...(onPressedChange === undefined ? {} : { onPressedChange }),
  };
  const handle = usePrimitive(togglePrimitive, options);
  const iconPart = usePart(handle as never, "icon", { children: iconContent(icon) });
  const content: ReactNode = (
    <>
      {hasIcon(icon) ? iconPart : null}
      {label ?? ""}
    </>
  );
  return usePart(
    handle as never,
    "root",
    { ref, children: content },
    render as never,
  );
}

export { ToggleRoot, ToggleSurface, ToggleIcon } from "./toggle-parts";
export type { ToggleRootProps } from "./toggle-parts";
