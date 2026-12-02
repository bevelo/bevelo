// A compound dialog for React: parts in, the kit's dialog out.
//
// The architecture is ./menu's: the parts are markers, the root walks its
// children once, and the root mounts @bevelo/core's dialog through the ordinary
// React adapter. The panel, its focus trap, its layer, its dismissal and its
// controlled/uncontrolled graph all belong to the core component; this file only
// translates the shape of the host's JSX. Five decisions are worth naming:
//
// 1. The trigger is the host's element, cloned, exactly as the popover's is. The
//    trigger needs no anchor, so the only reason for the ref is writing
//    aria-haspopup/aria-expanded onto the resolved element; they are written in a
//    layout effect rather than passed as props because a kit child would consume
//    (and drop) them. The click listener is capture-phase so the open request runs
//    before the host's own onClick.
//
// 2. Panel content is React content. The core dialog renders a content slot
//    (instance.slots.content) and the adapter portals React children into it, so
//    the host's JSX is mounted by React inside the panel: a kit <Button>, a
//    field or any other component keeps its own state, handlers and focus. That
//    is why the walk no longer converts the content to description children, and
//    why a kit component in the panel no longer throws. Description children are
//    still accepted (a Child[] tree, or plain text, goes down the description
//    channel after the slot) because the adapter tells the two channels apart by
//    shape; one panel should use one of them, not both.
//
// 3. DialogTitle and DialogDescription are read into the panel as real elements
//    — an h2 and a p with ids — and *also* given a relationship the core schema
//    cannot express. The core dialog's props carry a label string and a
//    description string; it owns its own generated ids and points
//    aria-describedby at its own paragraph. It has no "label id" prop, so a JSX
//    <DialogTitle> cannot be referenced by aria-labelledby through props alone.
//    The root therefore renders the title/description as elements with ids
//    inside the portalled content and writes aria-labelledby/aria-describedby
//    onto the mounted panel element in a layout effect, after the core's own
//    patch. That is the documented workaround; the wrapper's ref hands over the
//    portalled panel element itself, and the core patch never removes
//    attributes it does not declare, so the relationship survives re-renders.
//
//    DialogContent's `label` prop is still passed through as aria-label, as the
//    contract asks. A title adds aria-labelledby on top (ARIA gives labelledby
//    precedence, and the two normally say the same thing); with a title and no
//    label the core's label is empty so the panel has exactly one name source. A
//    visible title is always rendered, so the panel never shows a name the user
//    cannot see.
//
// 4. DialogActions is a real row: the root renders <div data-part="actions">
//    into the panel and its children are React content, so a kit component is
//    allowed there. DialogClose is a real React button in both positions now.
//    Outside DialogContent it is rendered by <Dialog> itself; inside the panel it
//    is passed through the portalled tree and renders the same button there. Both
//    forms carry data-part="close" and close through the root with reason
//    "close-press".
//
// 5. The open boolean is the root's, and the core dialog is always driven with it
//    (never defaultOpen), so the trigger's aria-expanded and the panel cannot
//    disagree. defaultOpen is the root's initial state; onOpenChange receives the
//    core's reason alongside the value.
//
// Markers must be direct children of DialogContent or <Dialog>, or of a
// fragment/array directly under one of those; anything else among the content
// children is panel content. A marker nested inside ordinary content is not read
// (it renders nothing), as Menu ignores a wrapper it did not invent; a part used
// outside its family (a DialogClose with no <Dialog> above it) throws the same
// actionable error it always has.
//
// @stable — follows semver.

import {
  Fragment,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode, Ref } from "react";
import { createDetails } from "@bevelo/core";
import type { ChangeDetails, DialogInitialFocus, DismissAttemptDetails } from "@bevelo/core";
import { Dialog as DialogSurface } from "./dialog-surface";
import { reactAttributes } from "./describe";
import { renderElement } from "./primitive";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import {
  createOverlayController,
  isIconOnlyChild,
  joinClassNames,
  pickDOMAttrs,
  type OverlayController,
  type OverlayOpenOptions,
} from "./compound-helpers";

export type DialogController<TPayload = unknown, TReturn = unknown> = OverlayController<
  TPayload,
  TReturn
>;

/** Creates an imperative controller for a compound `<Dialog controller={...}>`. */
export const createDialogController = createOverlayController;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Change details reported alongside Dialog `onOpenChange`. */
export type DialogChangeDetails<TReturn = unknown> = ChangeDetails<string> & {
  readonly returnValue?: TReturn | undefined;
};

/** The root's props. */
export interface DialogProps<TPayload = unknown, TReturn = unknown> {
  /** The trigger, the content marker and any mounted DialogClose. */
  readonly children?: ReactNode;
  /** The host's value. A present value makes the open state controlled. */
  readonly open?: boolean | undefined;
  /** What is open when the host does not control it. */
  readonly defaultOpen?: boolean | undefined;
  /** Modal dialogs make the page inert, lock scroll and trap focus. */
  readonly modal?: boolean | "trap-focus" | undefined;
  /** When false, Escape and outside presses are deferred, not handled. */
  readonly dismissible?: boolean | undefined;
  /** Whether clicking the backdrop closes the dialog. */
  readonly closeOnOutsidePress?: boolean | undefined;
  /** Presentation hint accepted from cross-surface demos. */
  readonly presentation?: string | undefined;
  /** What receives focus when the panel opens. */
  readonly initialFocus?: DialogInitialFocus | undefined;
  /** Optional imperative controller handle. */
  readonly controller?: DialogController<TPayload, TReturn> | undefined;
  /** Reported whenever the open value changes. `details.reason` names the cause
   * and `details.cancel()` keeps the current open when uncontrolled. */
  readonly onOpenChange?: ((open: boolean, details: DialogChangeDetails<TReturn>) => void) | undefined;
  /** Fires after open/close transitions settle. */
  readonly onOpenChangeComplete?: ((open: boolean) => void) | undefined;
  /** Reported when `dismissible` is false and the user asked to leave anyway. */
  readonly onDismissAttempt?: ((details: DismissAttemptDetails<string>) => void) | undefined;
}

/** Props of the trigger: either one child element to clone, or button props + children. */
export interface DialogTriggerProps<TPayload = unknown>
  extends Omit<ComponentPropsWithoutRef<"button">, "type"> {
  readonly children?: ReactNode;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | undefined;
  readonly shortcut?: string | undefined;
  readonly controller?: DialogController<TPayload, any> | undefined;
  readonly payload?: TPayload | undefined;
}

/** Props of the panel backdrop marker. */
export interface DialogBackdropProps {
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** Props of the panel content marker. */
export interface DialogContentProps<TPayload = unknown> {
  readonly children?:
    | ReactNode
    | ((state: { readonly payload: TPayload | undefined; readonly nested: boolean }) => ReactNode);
  /** Accessible name of the panel when there is no DialogTitle. */
  readonly label?: string | undefined;
  readonly keepMounted?: boolean | undefined;
  readonly inline?: boolean | undefined;
  readonly initialFocus?: DialogInitialFocus | string | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly instant?: boolean | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** Props of the visible title. */
export type DialogTitleProps = ComponentPropsWithoutRef<"h2"> & {
  readonly render?:
    | RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>
    | ReactElement
    | undefined;
};

/** Props of the supporting text. */
export type DialogDescriptionProps = ComponentPropsWithoutRef<"p">;

/** Props of the action row at the end of the content. */
export type DialogActionsProps = ComponentPropsWithoutRef<"div">;

/** Props of an inline keyboard shortcut hint. */
export type DialogShortcutProps = Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?:
    | ReactNode
    | ((shortcut: { readonly text: string; readonly raw: string }) => ReactNode);
};

/** Props of the close control: a button's own props. */
export interface DialogCloseProps extends Omit<ComponentPropsWithoutRef<"button">, "type"> {
  readonly children?: ReactNode;
  readonly value?: string | undefined;
  readonly render?:
    | RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>
    | ReactElement
    | undefined;
  readonly ref?: Ref<HTMLButtonElement> | undefined;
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

/** The DOM element behind a ref value: the element the ref receives. */
function resolveElement(value: unknown): HTMLElement | null {
  return value instanceof HTMLElement ? value : null;
}

interface ContentMarker {
  readonly children: ReactNode;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly render?: unknown;
  readonly attrs: Record<string, unknown>;
}

/** What the content walk found. */
interface ContentParts {
  /** The DialogTitle's content, when the panel has a visible title. */
  title: ContentMarker | undefined;
  /** The DialogDescription's content, when the panel has supporting text. */
  description: ContentMarker | undefined;
  /** The DialogActions' content, when the panel has an action row. */
  actions: ContentMarker | undefined;
  /** Everything that is ordinary panel content, in document order. */
  nodes: ReactNode[];
}

function toMarker(props: Record<string, unknown>): ContentMarker {
  return {
    children: props["children"] as ReactNode,
    className: typeof props["className"] === "string" ? props["className"] : undefined,
    style: props["style"] && typeof props["style"] === "object" ? (props["style"] as CSSProperties) : undefined,
    render: props["render"],
    attrs: pickDOMAttrs(props),
  };
}

/**
 * Walks a DialogContent's children, separating top-level markers from panel content.
 */
function collectContent(node: ReactNode, parts: ContentParts): void {
  if (node === null || node === undefined || typeof node === "boolean") {
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      collectContent(child as ReactNode, parts);
    }
    return;
  }
  if (!isValidElement(node)) {
    parts.nodes.push(node as ReactNode);
    return;
  }
  const element = node as ReactElement<Record<string, unknown>>;
  const type = element.type;
  if (type === Fragment) {
    collectContent(element.props["children"] as ReactNode, parts);
    return;
  }
  if (type === DialogTitle) {
    if (parts.title === undefined) {
      parts.title = toMarker(element.props);
    }
    return;
  }
  if (type === DialogDescription) {
    if (parts.description === undefined) {
      parts.description = toMarker(element.props);
    }
    return;
  }
  if (type === DialogActions) {
    if (parts.actions === undefined) {
      parts.actions = toMarker(element.props);
    }
    return;
  }
  parts.nodes.push(element);
}

// ---------------------------------------------------------------------------
// The root's context: the one open value plus the core's requests.
// ---------------------------------------------------------------------------

interface DialogRoot {
  readonly open: boolean;
  readonly titleId: string;
  readonly descriptionId: string;
  readonly request: (next: boolean, details: DialogChangeDetails<unknown>) => void;
  readonly close: (returnValue?: unknown) => void;
}

const DialogContext = createContext<DialogRoot | null>(null);
const DialogShortcutContext = createContext<string>("");

function useDialogRoot(part: string): DialogRoot {
  const root = useContext(DialogContext);
  if (root === null) {
    throw new Error(`<${part}> must be rendered inside <Dialog>.`);
  }
  return root;
}

// ---------------------------------------------------------------------------
// The parts
// ---------------------------------------------------------------------------

/**
 * The trigger: the host's element, cloned, with the dialog's trigger state.
 *
 * It opens the dialog on click (capture, so the toggle runs before the host's own
 * onClick) and reports itself as a dialog trigger through aria-haspopup and
 * aria-expanded. The attributes are written onto the resolved element so a kit
 * child works as well as a plain one.
 */
function isSingleElement(node: ReactNode): node is ReactElement<Record<string, unknown>> {
  if (Array.isArray(node)) {
    return node.length === 1 && isSingleElement(node[0] as ReactNode);
  }
  return isValidElement(node) && node.type !== Fragment;
}

export function DialogTrigger<TPayload = unknown>(
  props: DialogTriggerProps<TPayload>,
): ReactElement {
  const {
    children,
    render,
    shortcut,
    controller,
    payload,
    className,
    style,
    onClick: hostOnClick,
    ...rest
  } = props;
  const ctx = useContext(DialogContext);
  if (ctx === null && controller === undefined) {
    throw new Error("<DialogTrigger> must be rendered inside <Dialog> or passed a controller.");
  }
  const singleChild = isSingleElement(children) && !isIconOnlyChild(children) ? children : undefined;
  const hostRef = useRef<Ref<unknown> | undefined>(undefined);
  hostRef.current = singleChild ? (singleChild.props as { ref?: Ref<unknown> }).ref : undefined;
  const [element, setElement] = useState<HTMLElement | null>(null);
  const latest = useRef({ ctx, controller, payload, hasPayload: "payload" in props });
  latest.current = { ctx, controller, payload, hasPayload: "payload" in props };

  const setRef = useCallback((value: unknown) => {
    const resolved = resolveElement(value);
    setElement((previous) => (previous === resolved ? previous : resolved));
    assignRef(hostRef.current, value);
  }, []);

  const open = ctx?.open ?? false;
  useLayoutEffect(() => {
    if (!element) return;
    element.setAttribute("aria-haspopup", "dialog");
    element.setAttribute("aria-expanded", open ? "true" : "false");
    element.setAttribute("data-state", open ? "open" : "closed");
    return () => {
      element.removeAttribute("data-state");
      element.removeAttribute("aria-expanded");
      element.removeAttribute("aria-haspopup");
    };
  }, [element, open]);

  useLayoutEffect(() => {
    if (!element) return;
    const handleClick = (event: MouseEvent): void => {
      const { ctx: currentCtx, controller: currentCtrl, payload: curPayload, hasPayload } = latest.current;
      if (currentCtrl) {
        const opts: OverlayOpenOptions<TPayload> = { anchor: element };
        currentCtrl.toggle(hasPayload ? { ...opts, payload: curPayload as TPayload } : opts);
      } else if (currentCtx) {
        currentCtx.request(!currentCtx.open, createDetails({ reason: "imperative", event }));
      }
    };
    element.addEventListener("click", handleClick, true);
    return () => element.removeEventListener("click", handleClick, true);
  }, [element]);

  if (render !== undefined) {
    const triggerState: PrimitiveState = {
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
    const part: PartElementProps<PrimitiveState> = {
      ...rest,
      ...(className ? { className } : {}),
      ...(style ? { style } : {}),
      ...reactAttributes("button", {
        "aria-haspopup": "dialog",
        "aria-expanded": open ? "true" : "false",
        "data-state": open ? "open" : "closed",
      }),
      ref: setRef,
    };
    const rendered = renderElement("button", part as never, render as never, triggerState) as ReactElement;
    if (shortcut !== undefined) {
      return (
        <DialogShortcutContext.Provider value={shortcut}>
          {rendered}
        </DialogShortcutContext.Provider>
      );
    }
    return rendered;
  }

  if (singleChild && !className && !style && Object.keys(rest).length === 0) {
    return cloneElement(singleChild, { ref: setRef });
  }
  if (singleChild) {
    return cloneElement(singleChild, {
      ...rest,
      ...(className ? { className: joinClassNames(className, singleChild.props["className"] as string | undefined) } : {}),
      ...(style ? { style: { ...(singleChild.props["style"] as CSSProperties | undefined), ...style } } : {}),
      ref: setRef,
    });
  }
  const btn = (
    <button {...rest} type="button" className={className} style={style} ref={setRef} onClick={hostOnClick}>
      {children}
    </button>
  );
  if (shortcut !== undefined) {
    return (
      <DialogShortcutContext.Provider value={shortcut}>
        {btn}
      </DialogShortcutContext.Provider>
    );
  }
  return btn;
}
DialogTrigger.displayName = "DialogTrigger";

/** Marker component carrying className/style/data-* for the dialog backdrop. */
export function DialogBackdrop(_props: DialogBackdropProps): ReactNode {
  return null;
}
DialogBackdrop.displayName = "DialogBackdrop";

/** The panel content marker. Renders nothing; the root reads through it. */
export function DialogContent<TPayload = unknown>(
  _props: DialogContentProps<TPayload>,
): ReactNode {
  return null;
}
DialogContent.displayName = "DialogContent";

/**
 * The visible title. Renders an h2 when nested inside wrapper markup, or acts
 * as a marker when placed directly under DialogContent.
 */
export function DialogTitle(props: DialogTitleProps): ReactNode {
  const root = useContext(DialogContext);
  const { children, render, ...rest } = props;
  return renderElement(
    "h2",
    {
      ...rest,
      id: rest.id ?? root?.titleId,
      "data-part": "title",
      ...(children !== undefined ? { children } : {}),
    } as never,
    render as never,
  );
}
DialogTitle.displayName = "DialogTitle";

/**
 * The supporting text. Renders a paragraph when nested inside wrapper markup,
 * or acts as a marker when placed directly under DialogContent.
 */
export function DialogDescription(props: DialogDescriptionProps): ReactNode {
  const root = useContext(DialogContext);
  const { children, ...rest } = props;
  return (
    <p {...rest} id={rest.id ?? root?.descriptionId} data-part="description">
      {children}
    </p>
  );
}
DialogDescription.displayName = "DialogDescription";

/** The action row. */
export function DialogActions(props: DialogActionsProps): ReactNode {
  const { children, ...rest } = props;
  return (
    <div {...rest} data-part="actions">
      {children}
    </div>
  );
}
DialogActions.displayName = "DialogActions";

/** Optional inline keyboard shortcut label (e.g. inside DialogTrigger). */
export function DialogShortcut(props: DialogShortcutProps): ReactElement {
  const { children, ...rest } = props;
  const ctxShortcut = useContext(DialogShortcutContext);
  const content =
    typeof children === "function"
      ? children({ text: ctxShortcut, raw: ctxShortcut })
      : (children ?? ctxShortcut);
  return (
    <span aria-hidden="true" data-slot="shortcut" {...rest}>
      {content}
    </span>
  );
}
DialogShortcut.displayName = "DialogShortcut";

/**
 * The close control.
 *
 * A real React button in both of its positions: rendered outside DialogContent
 * (a direct child of <Dialog>), the root renders it next to the trigger; inside
 * the panel it is part of the portalled tree and renders the same button there.
 * Either way it closes through the root, with reason "close-press".
 */
export function DialogClose(props: DialogCloseProps): ReactElement {
  const root = useDialogRoot("DialogClose");
  const { children, value, render, onClick, ...rest } = props;
  return renderElement(
    "button",
    {
      ...rest,
      ...(render === undefined ? { type: "button" } : {}),
      "data-part": "close",
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        root.close(value);
        onClick?.(event);
      },
      children: children ?? "Close",
    } as never,
    render as never,
  ) as ReactElement;
}
DialogClose.displayName = "DialogClose";

// ---------------------------------------------------------------------------
// The root
// ---------------------------------------------------------------------------

/**
 * The compound dialog.
 *
 * It owns the one open boolean (the host's when `open` is present, its own
 * otherwise), reads the content markers into elements for the panel's content
 * slot, wires the title/description ids onto the mounted panel, and mounts the
 * real dialog. It renders a fragment plus that mounted component only.
 */
export function Dialog<TPayload = unknown, TReturn = unknown>(
  props: DialogProps<TPayload, TReturn>,
): ReactElement {
  const parentDialog = useContext(DialogContext);
  const {
    children,
    open: controlledOpen,
    defaultOpen = false,
    modal = true,
    dismissible = true,
    closeOnOutsidePress: _closeOnOutsidePress,
    presentation: _presentation,
    initialFocus = "first",
    controller,
    onOpenChange,
    onOpenChangeComplete: _onOpenChangeComplete,
    onDismissAttempt,
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const [payload, setPayload] = useState<TPayload | undefined>(() => controller?._getState().payload);
  const [panelElement, setPanelElement] = useState<HTMLElement | null>(null);
  const titleId = "ui-dialog-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-dialog-description-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const request = (next: boolean, details: DialogChangeDetails<TReturn>): void => {
    if (controlledOpen === undefined && !details.canceled) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next, details);
    if (!details.canceled) {
      controller?._setState({ open: next, payload, anchor: null });
      if (!next) {
        controller?._resolve(details.reason, details.returnValue);
      }
    }
  };
  const close = (returnValue?: unknown): void =>
    request(false, {
      ...createDetails({ reason: "close-press" }),
      returnValue: returnValue as TReturn | undefined,
    });

  const latestRef = useRef({ open, payload, request });
  latestRef.current = { open, payload, request };

  useEffect(() => {
    if (!controller) return;
    return controller._attach({
      open: (options) => {
        if (options && "payload" in options) {
          setPayload(options.payload);
        }
        latestRef.current.request(true, createDetails({ reason: "imperative" }));
      },
      close: (returnValue, reason = "imperative") =>
        latestRef.current.request(false, {
          ...createDetails({ reason }),
          returnValue,
        }),
      toggle: (options) => {
        if (options && "payload" in options) {
          setPayload(options.payload);
        }
        latestRef.current.request(!latestRef.current.open, createDetails({ reason: "imperative" }));
      },
    });
  }, [controller]);

  const setPanelRef = useCallback((element: HTMLElement | null) => {
    setPanelElement((previous) => (previous === element ? previous : element));
  }, []);

  const backdropPart = findPart(children, DialogBackdrop);
  const content = findPart(children, DialogContent);
  const contentLabel = typeof content?.props["label"] === "string" ? content.props["label"] : "";
  const contentClass =
    typeof content?.props["className"] === "string" ? content.props["className"] : undefined;
  const contentStyle =
    content?.props["style"] && typeof content.props["style"] === "object"
      ? (content.props["style"] as CSSProperties)
      : undefined;
  const contentAttrs = {
    ...pickDOMAttrs(content?.props),
    ...(content?.props["instant"] === true ? { "data-instant": "" } : {}),
  };
  const backdropClass =
    typeof backdropPart?.props["className"] === "string" ? backdropPart.props["className"] : undefined;
  const backdropStyle =
    backdropPart?.props["style"] && typeof backdropPart.props["style"] === "object"
      ? (backdropPart.props["style"] as CSSProperties)
      : undefined;
  const backdropAttrs = pickDOMAttrs(backdropPart?.props);

  const parts: ContentParts = {
    title: undefined,
    description: undefined,
    actions: undefined,
    nodes: [],
  };
  if (content) {
    const rawChildren = content.props["children"] as
      | ReactNode
      | ((state: { readonly payload: TPayload | undefined; readonly nested: boolean }) => ReactNode);
    const resolvedContent =
      typeof rawChildren === "function"
        ? rawChildren({ payload, nested: parentDialog !== null })
        : rawChildren;
    collectContent(resolvedContent, parts);
  }

  const hasMarkers =
    parts.title !== undefined || parts.description !== undefined || parts.actions !== undefined;
  let body: ReactNode = parts.nodes;
  if (hasMarkers) {
    const panel: ReactNode[] = [];
    if (parts.title !== undefined) {
      panel.push(
        <Fragment key="title">
          {renderElement(
            "h2",
            {
              id: titleId,
              "data-part": "title",
              className: parts.title.className,
              style: parts.title.style,
              ...parts.title.attrs,
              children: parts.title.children,
            } as never,
            parts.title.render as never,
          )}
        </Fragment>,
      );
    }
    if (parts.description !== undefined) {
      panel.push(
        <p
          key="description"
          id={descriptionId}
          data-part="description"
          className={parts.description.className}
          style={parts.description.style}
          {...parts.description.attrs}
        >
          {parts.description.children}
        </p>,
      );
    }
    panel.push(
      ...parts.nodes.map((node, index) => (
        <Fragment key={"content-" + String(index)}>{node}</Fragment>
      )),
    );
    if (parts.actions !== undefined) {
      panel.push(
        <div
          key="actions"
          data-part="actions"
          className={parts.actions.className}
          style={parts.actions.style}
          {...parts.actions.attrs}
        >
          {parts.actions.children}
        </div>,
      );
    }
    body = panel;
  }

  const labelledByTitle =
    parts.title !== undefined || (panelElement !== null && panelElement.querySelector(`#${titleId}`) !== null);
  const describedByDescription =
    parts.description !== undefined ||
    (panelElement !== null && panelElement.querySelector(`#${descriptionId}`) !== null);
  useLayoutEffect(() => {
    if (!panelElement) {
      return;
    }
    if (labelledByTitle) {
      panelElement.setAttribute("aria-labelledby", titleId);
    } else {
      panelElement.removeAttribute("aria-labelledby");
    }
    if (describedByDescription) {
      panelElement.setAttribute("aria-describedby", descriptionId);
    } else {
      panelElement.removeAttribute("aria-describedby");
    }
  });

  return (
    <DialogContext.Provider
      value={{
        open,
        titleId,
        descriptionId,
        request: request as (next: boolean, details: DialogChangeDetails<unknown>) => void,
        close,
      }}
    >
      {children}
      <DialogSurface
        ref={setPanelRef}
        open={open}
        modal={modal === true || modal === "trap-focus"}
        dismissible={dismissible}
        initialFocus={initialFocus}
        label={contentLabel !== "" ? contentLabel : labelledByTitle ? "" : "Dialog"}
        onOpenChange={request}
        className={contentClass}
        style={contentStyle}
        backdropClassName={backdropClass}
        backdropStyle={backdropStyle}
        backdropElement={backdropAttrs}
        {...contentAttrs}
        {...(onDismissAttempt === undefined ? {} : { onDismissAttempt })}
        children={body}
      />
    </DialogContext.Provider>
  );
}
Dialog.displayName = "Dialog";
