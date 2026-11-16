// A compound popover for React: the host owns the trigger, the kit owns the panel.
//
// This is the same architecture as ./menu: the parts are markers, the root walks
// its children once, and the root mounts the real @ui-kit/core component through
// the ordinary React adapter. What differs is where the trigger comes from. A
// menu trigger is a button the compound package renders; a popover trigger is the
// *host's* element, because the host needs its own styling, its own icon and its
// own click handler. So there are five decisions here worth naming:
//
// 1. PopoverTrigger clones the host's element instead of wrapping it. The root
//    needs the anchor element for the positioning engine, and React only gives a
//    ref to an element it renders itself, so the trigger uses cloneElement to add
//    one. That is the "cloneElement" branch of the contract: no wrapper element
//    is introduced, and the host's element stays the one the host wrote.
//
// 2. The trigger's control attributes and gestures are written onto the resolved
//    element, not passed as props. cloneElement can merge ARIA attributes into a
//    DOM element, but not into a kit component: a kit wrapper renders its own
//    container and consumes the props its schema declares, so aria-expanded,
//    aria-controls and a pointer handler handed to <PopoverTrigger><Button/></>
//    would be swallowed. The trigger therefore resolves the element from the ref
//    value (a DOM element for an intrinsic child, instance.element for a kit
//    component) and writes the attributes and the click listener directly. That
//    keeps the observable contract ("the host's element carries aria-expanded /
//    aria-controls and toggles") true for both kinds of child, and it is why the
//    click listener is registered in the capture phase: it must run before the
//    host's own onClick, which is what "the host's handler runs after the toggle"
//    means. A listen bubble-phase listener would otherwise depend on the child's
//    own wiring order.
//
// 3. The panel's id is written onto the mounted panel element. @ui-kit/core's
//    popover schema has no id prop (the panel is a portalled dialog with no name
//    of its own), so aria-controls would point at nothing. The root generates an
//    id and assigns it to the panel through the wrapper's instance ref in a
//    layout effect; the wrapper's ref value is the instance, whose element is the
//    portalled panel. That is the one DOM fact the schema cannot express.
//
// 4. The open boolean is the root's, and the surface is always driven with it
//    (never defaultOpen). The trigger's aria-expanded and the panel therefore
//    cannot disagree: both read the same value. defaultOpen is only the root's
//    initial state, and onOpenChange fires for the trigger's request and for the
//    panel's own closes (Escape, outside press).
//
// 5. Content is React content. The core popover renders a content slot and the
//    adapter portals React children into it, so PopoverContent's JSX is mounted
//    by React inside the panel: a kit <Button> keeps its own state and handlers
//    there. A Child[] tree (or plain text) is description-shaped, so the adapter
//    sends it down the description channel after the slot exactly as before; one
//    panel should use one of the two channels, not both.
//
// PopoverContent is a marker. Markers must be direct children of <Popover> or of
// a fragment/array directly under it; anything else among the children is
// ignored, as Menu does.
//
// 6. PopoverTrigger also accepts `render`, and it replaces the host's child
//    element rather than being rendered in addition to it. The trigger is the
//    one element this layer owns (the panel is core's portalled dialog), so it
//    is the only place a render function can apply. The function receives the
//    attributes the trigger would have written - aria-haspopup/aria-expanded/
//    aria-controls, data-state - plus the ref that registers the anchor, and it
//    must spread them (a trigger nobody can register is a panel with no anchor).
//    The click that toggles is still the capture-phase listener the child path
//    uses, not a second prop: one activation path, so a host that also writes
//    its own handler cannot double-toggle. The panel is core DOM, so
//    PopoverContent has no `render` and its type says so.
//
// @stable — follows semver.

import {
  Fragment,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ReactElement, ReactNode, Ref } from "react";
import type { Placement } from "@ui-kit/core";
import { Popover as PopoverSurface } from "../popover";
import { reactAttributes } from "../describe";
import type { PartElementProps, PrimitiveState, RenderProp } from "../primitive";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The root's props. */
export interface PopoverProps {
  /** The trigger and the content marker; only the parts are read. */
  readonly children?: ReactNode;
  /** The host's value. A present value makes the open state controlled. */
  readonly open?: boolean | undefined;
  /** What is open when the host does not control it. */
  readonly defaultOpen?: boolean | undefined;
  /** Preferred side for the panel; flips when there is no room. */
  readonly placement?: Placement | undefined;
  /** Gap between the anchor and the panel, in pixels. */
  readonly offset?: number | undefined;
  /** Whether the rest of the page is inert while the panel is open. */
  readonly modal?: boolean | undefined;
  /** Reported whenever the open value changes, whoever changed it. */
  readonly onOpenChange?: ((open: boolean) => void) | undefined;
}

/** Props of the trigger: exactly one child element, the host's own. */
export interface PopoverTriggerProps {
  /** The host's trigger element; ignored when `render` is present. */
  readonly children?: ReactNode;
  /**
   * Replaces the host's trigger element instead of cloning a child.
   *
   * It receives the primitive layer's part props - `aria-haspopup="dialog"`,
   * `aria-expanded`, `aria-controls` (the panel's id), `data-state` and the ref
   * that registers the anchor - and the state snapshot (`open`/`expanded`/
   * `state`). It must spread those props: the ref is how the root learns what to
   * position the panel against, and without it the panel has no anchor. The
   * toggle is the capture-phase click listener the child path already attaches,
   * so the bag carries no click handler and a host's own onClick still runs
   * after the toggle, exactly once.
   *
   * Giving both a child element and `render` is a wiring mistake with no honest
   * resolution (two candidate anchors), so it throws rather than picking one.
   */
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
}

/**
 * Props of the panel content marker.
 *
 * No `render`: the panel is core's DOM. It is a portalled dialog core creates,
 * keeps in the layer root and patches itself, so this layer never owns an
 * element to replace. The panel's content, however, is the host's React tree.
 */
export interface PopoverContentProps {
  readonly children?: ReactNode;
  /** Accessible name of the panel. */
  readonly label?: string | undefined;
}

// ---------------------------------------------------------------------------
// Reading helpers (the same shape as ./menu's)
// ---------------------------------------------------------------------------

/** The element with the given part type, through fragments and arrays. */
function findPart(
  node: ReactNode,
  type: unknown,
): ReactElement<Record<string, unknown>> | undefined {
  if (node === null || node === undefined || typeof node === "boolean") {
    return undefined;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findPart(child as ReactNode, type);
      if (hit) {
        return hit;
      }
    }
    return undefined;
  }
  if (!isValidElement(node)) {
    return undefined;
  }
  const element = node as ReactElement<Record<string, unknown>>;
  if (element.type === type) {
    return element;
  }
  if (element.type === Fragment) {
    return findPart(element.props["children"] as ReactNode, type);
  }
  return undefined;
}

/** A ref is either a callback or a mutable box. */
function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (ref === null || ref === undefined) {
    return;
  }
  if (typeof ref === "function") {
    ref(value);
    return;
  }
  (ref as { current: T | null }).current = value;
}

/**
 * The DOM element behind a ref value.
 *
 * An intrinsic child hands React the element itself. A kit component hands the
 * wrapper's instance, whose `element` is the node the component rendered (for
 * Button, the button itself). Both are anchors the positioning engine can use.
 */
function resolveElement(value: unknown): HTMLElement | null {
  if (value instanceof HTMLElement) {
    return value;
  }
  if (value !== null && typeof value === "object" && "element" in value) {
    const element = (value as { element?: unknown }).element;
    if (element instanceof HTMLElement) {
      return element;
    }
  }
  return null;
}

/** The trigger's one child element, or a message naming the mistake. */
function onlyChild(part: string, children: ReactNode): ReactElement<Record<string, unknown>> {
  if (Array.isArray(children)) {
    if (children.length === 1) {
      return onlyChild(part, children[0] as ReactNode);
    }
  } else if (isValidElement(children)) {
    if (children.type === Fragment) {
      throw new Error(
        `<${part}> expects a single element child, not a fragment: the anchor is one element.`,
      );
    }
    return children as ReactElement<Record<string, unknown>>;
  }
  throw new Error(`<${part}> expects exactly one child element: the host's trigger.`);
}

// ---------------------------------------------------------------------------
// The root's context: the one open value plus the registered anchor.
// ---------------------------------------------------------------------------

interface PopoverRoot {
  readonly open: boolean;
  readonly panelId: string;
  /** The element the panel is positioned against, once the trigger mounted. */
  readonly anchor: HTMLElement | null;
  readonly toggle: () => void;
  readonly registerAnchor: (element: HTMLElement | null) => void;
}

const PopoverContext = createContext<PopoverRoot | null>(null);

function usePopoverRoot(part: string): PopoverRoot {
  const root = useContext(PopoverContext);
  if (root === null) {
    throw new Error(`<${part}> must be rendered inside <Popover>.`);
  }
  return root;
}

/** The wrapper's ref value: an instance whose element is the portalled panel. */
type PopoverInstance = { readonly element: HTMLElement };

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------

/** The state a trigger's render function reads; a trigger has no machine. */
function triggerState(open: boolean): PrimitiveState {
  return {
    state: open ? "open" : "closed",
    disabled: false,
    pending: false,
    busy: false,
    open,
    pressed: false,
    checked: false,
    selected: false,
    expanded: open,
    value: undefined,
  };
}

/**
 * The trigger: the host's element, cloned, with the popover's control state.
 *
 * It renders no wrapper and no second button. The ref it adds is how the root
 * learns the anchor; the attributes and the click listener are written onto the
 * resolved element because a kit component would consume (and drop) them as
 * props. The host's own onClick is untouched and runs after the toggle.
 *
 * With `render` the element is the host's render function's instead of a cloned
 * child, and the same ref, attributes and listener still land on it - so the two
 * paths differ only in who writes the tag. The render function also receives the
 * attributes as props (translated by reactAttributes, like the generated
 * wrappers' render path), which is what makes the state visible in a single
 * pass rather than only after the layout effect writes it.
 */
export function PopoverTrigger(props: PopoverTriggerProps): ReactElement {
  const root = usePopoverRoot("PopoverTrigger");
  const render = props.render;
  if (render !== undefined && props.children !== undefined) {
    throw new Error(
      "<PopoverTrigger> takes either one child element or render, not both: both would be the anchor.",
    );
  }
  const child = render === undefined ? onlyChild("PopoverTrigger", props.children) : undefined;
  const hostRef = useRef<Ref<unknown> | undefined>(undefined);
  hostRef.current = child === undefined ? undefined : (child.props as { ref?: Ref<unknown> }).ref;
  const latest = useRef(root);
  latest.current = root;

  const setRef = useCallback((value: unknown) => {
    latest.current.registerAnchor(resolveElement(value));
    assignRef(hostRef.current, value);
  }, []);

  const element = root.anchor;

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    element.setAttribute("aria-haspopup", "dialog");
    element.setAttribute("aria-expanded", root.open ? "true" : "false");
    element.setAttribute("aria-controls", root.panelId);
    element.setAttribute("data-state", root.open ? "open" : "closed");
    return () => {
      // The element belongs to the host, so the attributes this trigger owns are
      // removed when it stops controlling it (unmount or a new trigger element).
      element.removeAttribute("data-state");
      element.removeAttribute("aria-expanded");
      element.removeAttribute("aria-controls");
      element.removeAttribute("aria-haspopup");
    };
  }, [element, root.open, root.panelId]);

  const toggle = useRef(root.toggle);
  toggle.current = root.toggle;

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    // Capture: the toggle must run before the host's own click handler, and a
    // kit child's handler lives on the same element rather than at the React root.
    const onClick = (): void => {
      toggle.current();
    };
    element.addEventListener("click", onClick, true);
    return () => element.removeEventListener("click", onClick, true);
  }, [element]);

  if (render !== undefined) {
    // No click in the bag: the capture listener above is the one activation path.
    const part: PartElementProps<PrimitiveState> = {
      ...reactAttributes("button", {
        "aria-haspopup": "dialog",
        "aria-expanded": root.open ? "true" : "false",
        "aria-controls": root.panelId,
        "data-state": root.open ? "open" : "closed",
      }),
      ref: setRef,
    };
    return render(part, triggerState(root.open)) as ReactElement;
  }
  return cloneElement(child as ReactElement<Record<string, unknown>>, { ref: setRef });
}
PopoverTrigger.displayName = "PopoverTrigger";

/** The panel content marker. Renders nothing; the root reads through it. */
export function PopoverContent(_props: PopoverContentProps): ReactNode {
  return null;
}
PopoverContent.displayName = "PopoverContent";

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

/**
 * The compound popover.
 *
 * It owns the one open boolean (the host's when `open` is present, its own
 * otherwise), reads the content marker into description children, and mounts the
 * real popover with the registered trigger as its anchor. It renders a fragment
 * plus that mounted component: the compound parts contribute no wrapping element.
 */
export function Popover(props: PopoverProps): ReactElement {
  const {
    children,
    open: controlledOpen,
    defaultOpen = false,
    placement = "bottom",
    offset = 8,
    modal = false,
    onOpenChange,
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const panelId = "ui-popover-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const surface = useRef<PopoverInstance | null>(null);

  const request = (next: boolean): void => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };
  const registerAnchor = useCallback((element: HTMLElement | null) => {
    setAnchor((previous) => (previous === element ? previous : element));
  }, []);

  // The panel's id. The core schema has no id prop, so it is written onto the
  // mounted element; a closed panel keeps its element, so one pass is stable.
  useLayoutEffect(() => {
    const element = surface.current?.element;
    if (element) {
      element.id = panelId;
    }
  });

  const setSurfaceRef = useCallback((value: unknown) => {
    surface.current = (value as PopoverInstance | null) ?? null;
  }, []);

  const content = findPart(children, PopoverContent);
  const label = typeof content?.props["label"] === "string" ? content.props["label"] : "";
  // The panel's content is the host's JSX, portalled into the slot by the
  // adapter. Description children still work: the adapter tells the channels
  // apart by shape, so a Child[] tree takes the description channel.
  const contentChildren = (content?.props["children"] as ReactNode | undefined) ?? [];

  return (
    <PopoverContext.Provider
      value={{ open, panelId, anchor, toggle: () => request(!open), registerAnchor }}
    >
      {children}
      <PopoverSurface
        ref={setSurfaceRef}
        anchor={() => anchor ?? undefined}
        open={open}
        modal={modal}
        placement={placement}
        offset={offset}
        label={label}
        onOpenChange={request}
        children={contentChildren}
      />
    </PopoverContext.Provider>
  );
}
Popover.displayName = "Popover";