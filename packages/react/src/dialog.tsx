// A compound dialog for React: parts in, the kit's dialog out.
//
// The root owns the open value and publishes it through context; DialogContent
// mounts @bevelo/core's dialog through the ordinary React adapter, so the
// panel, its focus trap, its layer, its dismissal and its open graph belong to
// the core component. Every part reads the root's context, so a part works at
// any depth below <Dialog>, including inside the host's own components. Four
// decisions are worth naming:
//
// 1. The trigger is the host's element, cloned, exactly as the popover's is. The
//    trigger needs no anchor, so the only reason for the ref is writing
//    aria-haspopup/aria-expanded onto the resolved element; they are written in a
//    layout effect rather than passed as props because a kit child would consume
//    (and drop) them. The click listener is capture-phase so the open request runs
//    before the host's own onClick.
//
// 2. Panel content is React content, so a kit <Button>, a field or any other
//    component in the panel keeps its own state, handlers and focus.
//
// 3. DialogTitle and DialogDescription render their own h2 and p, with ids from
//    the root, and register those ids from a layout effect. The panel carries
//    aria-labelledby/aria-describedby for whatever registered. The content
//    mounts with each open, and until its parts have registered the panel
//    points at the root's title and description ids with "Dialog" as the
//    fallback name, so focus moving in on that first commit already reads the
//    title. Mounted with no title and no `label`, the panel is named "Dialog".
//
// 4. DialogBackdrop renders nothing; it registers its className, style and
//    attributes with the root, and the panel hands them to the core's backdrop.
//    They arrive with the first commit, before a client render paints.
//
// @stable — follows semver.

import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ComponentPropsWithoutRef,
  CSSProperties,
  FormEvent,
  ReactElement,
  ReactNode,
  Ref,
  RefObject,
} from "react";
import { createDetails } from "@bevelo/core";
import { shallowEqualRecord } from "@bevelo/runtime/equal";
import { listen } from "@bevelo/runtime/events";
import type { ChangeDetails, DismissAttemptDetails } from "@bevelo/core";
import type { PrimitiveDialogInitialFocus, PrimitiveDialogState } from "@bevelo/core/primitives/dialog";
import { Dialog as DialogSurface } from "./dialog-surface";
import { reactAttributes } from "./describe";
import { renderElement } from "./primitive";
import { useShortcut, useShortcutHint } from "./shortcuts";
import type { PartElementProps, PrimitiveState, RenderProp } from "./primitive";
import {
  asHTMLElement,
  assignRef,
  commitControllerChange,
  createOverlayController,
  idlePartState,
  isIconOnlyChild,
  joinClassNames,
  panelLabelAttrs,
  pickDOMAttrs,
  pickPanelHandlers,
  requireScope,
  singleElementChild,
  usePanelLabel,
  usePanelLabelling,
  usePanelLabelsSettled,
  type OverlayController,
  type OverlayOpenOptions,
  type OverlayPressDetails,
  type PanelEventHandlers,
  type PanelLabelling,
} from "./compound-helpers";
import { resolveClassName, type StateClassName } from "./state-class";

export type DialogController<TPayload = unknown, TReturn = unknown> = OverlayController<
  TPayload,
  TReturn
>;

/**
 * Where focus goes when the panel opens: "first" tabbable, the "panel", or "none".
 * A string is a selector looked up inside the panel, and a ref names an element
 * inside it. When nothing matches, focus goes to the first tabbable.
 */
export type DialogInitialFocusTarget =
  | "first"
  | "panel"
  | "none"
  | (string & {})
  | RefObject<Element | null>;

/** Elements that stay usable while a modal dialog is open: a list, one element, or a function returning either. */
export type DialogPersistentElements =
  | HTMLElement
  | null
  | undefined
  | readonly (HTMLElement | null | undefined)[]
  | (() => HTMLElement | null | undefined | readonly (HTMLElement | null | undefined)[]);

/** The state a part's className function receives: whether the dialog is open. */
export interface DialogClassState {
  readonly open: boolean;
  readonly state: "open" | "closed";
}

/** A dialog part's className: a string, or a function of the dialog's open state. */
export type DialogClassName = StateClassName<DialogClassState>;

function dialogClassState(open: boolean): DialogClassState {
  return { open, state: open ? "open" : "closed" };
}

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
  /** The trigger, the content and any other parts. */
  readonly children?: ReactNode;
  /** The host's value. A present value makes the open state controlled. */
  readonly open?: boolean | undefined;
  /** What is open when the host does not control it. */
  readonly defaultOpen?: boolean | undefined;
  /** Modal dialogs make the page inert, lock scroll and trap focus. */
  readonly modal?: boolean | "trap-focus" | undefined;
  /** When false, Escape and outside presses are deferred, not handled. */
  readonly dismissible?: boolean | undefined;
  /** Whether an outside press closes the dialog. Defaults to true for a modal dialog, false otherwise. */
  readonly closeOnOutsidePress?: boolean | undefined;
  /** What receives focus when the panel opens: "first", "panel", "none", or a selector or ref inside the panel. */
  readonly initialFocus?: DialogInitialFocusTarget | undefined;
  /**
   * Elements outside the panel that stay usable while a modal dialog is open:
   * they are not inert, focus may move into them, and a press on them does not
   * close the dialog. A function is read each time the dialog opens.
   */
  readonly persistentElements?: DialogPersistentElements | undefined;
  /** Optional imperative controller handle. */
  readonly controller?: DialogController<TPayload, TReturn> | undefined;
  /** Reported whenever the open value changes. `details.reason` names the cause
   * and `details.cancel()` keeps the current open when uncontrolled. */
  readonly onOpenChange?: ((open: boolean, details: DialogChangeDetails<TReturn>) => void) | undefined;
  /** Reported when `dismissible` is false and the user asked to leave anyway. */
  readonly onDismissAttempt?: ((details: DismissAttemptDetails<string>) => void) | undefined;
}

/** Props of the trigger: either one child element to clone, or button props + children. */
export interface DialogTriggerProps<TPayload = unknown>
  extends Omit<ComponentPropsWithoutRef<"button">, "type" | "className"> {
  readonly children?: ReactNode;
  /** The class name, or a function of the dialog's open state. */
  readonly className?: DialogClassName | undefined;
  readonly render?: RenderProp<PartElementProps<PrimitiveDialogState>, PrimitiveDialogState> | undefined;
  readonly shortcut?: string | undefined;
  readonly controller?: DialogController<TPayload, any> | undefined;
  readonly payload?: TPayload | undefined;
}

/** Props of the backdrop: the element it renders as, className, style and data attributes. */
export interface DialogBackdropProps {
  /** The element the backdrop renders as, instead of a `div`. */
  readonly render?: RenderProp<PartElementProps<PrimitiveDialogState>, PrimitiveDialogState> | undefined;
  readonly className?: DialogClassName | undefined;
  readonly style?: CSSProperties | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** Props of the panel. */
/** The roles a dialog panel may take: a dialog, or an alert dialog for an urgent question. */
export type DialogPanelRole = "dialog" | "alertdialog";

export interface DialogContentProps<TPayload = unknown> extends PanelEventHandlers {
  /** The panel's ARIA role. The panel composes the handlers it writes with the host's. */
  readonly role?: DialogPanelRole | undefined;
  readonly children?:
    | ReactNode
    | ((state: { readonly payload: TPayload | undefined; readonly nested: boolean }) => ReactNode);
  /** Accessible name of the panel when there is no DialogTitle. */
  readonly label?: string | undefined;
  readonly className?: DialogClassName | undefined;
  readonly style?: CSSProperties | undefined;
  /** Marks the panel `data-instant`, for a stylesheet that skips its transitions. */
  readonly instant?: boolean | undefined;
  /**
   * Renders the panel and its backdrop where they are written, with no portal and
   * no top layer, instead of in the layer root.
   */
  readonly inline?: boolean | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}

/** Props of the visible title. */
export type DialogTitleProps = Omit<ComponentPropsWithoutRef<"h2">, "className"> & {
  readonly className?: DialogClassName | undefined;
  readonly render?:
    | RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>
    | ReactElement
    | undefined;
};

/** Props of the supporting text. */
export type DialogDescriptionProps = Omit<ComponentPropsWithoutRef<"p">, "className"> & {
  readonly className?: DialogClassName | undefined;
  readonly render?: RenderProp<PartElementProps<PrimitiveState>, PrimitiveState> | ReactElement | undefined;
};

/** Props of the action row at the end of the content. */
export type DialogActionsProps = ComponentPropsWithoutRef<"div">;

/** Props of an inline keyboard shortcut hint. */
export type DialogShortcutProps = Omit<ComponentPropsWithoutRef<"span">, "children"> & {
  readonly children?:
    | ReactNode
    | ((shortcut: { readonly text: string; readonly raw: string }) => ReactNode);
};

/** Props of the close control: a button's own props. */
export interface DialogCloseProps extends Omit<ComponentPropsWithoutRef<"button">, "type" | "className"> {
  readonly children?: ReactNode;
  readonly className?: DialogClassName | undefined;
  readonly value?: string | undefined;
  readonly render?:
    | RenderProp<PartElementProps<PrimitiveState>, PrimitiveState>
    | ReactElement
    | undefined;
  readonly ref?: Ref<HTMLButtonElement> | undefined;
}

// ---------------------------------------------------------------------------
// The root's context: the one open value plus what the panel needs.
// ---------------------------------------------------------------------------

interface DialogRoot {
  readonly open: boolean;
  readonly titleId: string;
  readonly descriptionId: string;
  readonly modal: boolean | "trap-focus";
  readonly dismissible: boolean;
  readonly closeOnOutsidePress: boolean | undefined;
  readonly initialFocus: DialogInitialFocusTarget;
  /** The trigger that opened the dialog, or the one rendered for it. */
  readonly trigger: () => HTMLElement | null;
  readonly setTrigger: (element: HTMLElement, change: "press" | "mount" | "unmount") => void;
  readonly payload: unknown;
  readonly nested: boolean;
  /** How many dialogs are open above this one. */
  readonly stack: number;
  /** Opened by a touch press, so the panel takes focus rather than a field. */
  readonly touchOpened: boolean;
  /** Why it last closed; null while open. */
  readonly closeReason: string | null;
  /** The open value has reached the panel: a nested dialog opens above it from then on. */
  readonly shown: boolean;
  readonly addNested: (nested: NestedDialog) => () => void;
  readonly restack: () => void;
  readonly labelling: PanelLabelling;
  readonly backdrop: DialogBackdropSurface | undefined;
  readonly setBackdrop: (next: DialogBackdropSurface | undefined) => void;
  readonly persistentElements: DialogPersistentElements;
  readonly request: (next: boolean, details: DialogChangeDetails<unknown>) => void;
  readonly close: (returnValue?: unknown, event?: Event) => void;
  readonly onDismissAttempt: ((details: DismissAttemptDetails<string>) => void) | undefined;
}

/** The backdrop's registered props: its className (possibly a function), render element, style and attributes. */
interface DialogBackdropSurface {
  readonly className: DialogClassName;
  readonly render: DialogBackdropProps["render"];
  readonly style: CSSProperties | undefined;
  readonly attrs: Record<string, unknown>;
}

function sameBackdropSurface(a: DialogBackdropSurface | undefined, b: DialogBackdropSurface | undefined): boolean {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return (
    a.className === b.className &&
    a.render === b.render &&
    shallowEqualRecord(a.style, b.style) &&
    shallowEqualRecord(a.attrs, b.attrs)
  );
}

/** Holds the backdrop's registered props, which the panel hands to the core's backdrop. */
function useBackdropSurface(): readonly [
  DialogBackdropSurface | undefined,
  (next: DialogBackdropSurface | undefined) => void,
] {
  const [surface, setSurface] = useState<DialogBackdropSurface | undefined>(undefined);
  const update = useCallback((next: DialogBackdropSurface | undefined) => {
    setSurface((prev) => (sameBackdropSurface(prev, next) ? prev : next));
  }, []);
  return [surface, update] as const;
}

/** Converts the root's initial-focus option into the core's: a selector or a ref is looked up inside the panel. */
function toCoreInitialFocus(target: DialogInitialFocusTarget): PrimitiveDialogInitialFocus {
  if (typeof target === "string") {
    if (target === "first") return "first";
    if (target === "panel") return "panel";
    if (target === "none") return "none";
    return (panel) => panel.querySelector<HTMLElement>(target);
  }
  return () => target.current as HTMLElement | null;
}

/** Converts the root's persistent elements into a function the core reads when the panel opens. */
function toPersistentResolver(
  value: DialogPersistentElements,
): (() => readonly (HTMLElement | null | undefined)[]) | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "function") {
    return () => {
      const next = value();
      return Array.isArray(next) ? next : [next as HTMLElement | null | undefined];
    };
  }
  if (Array.isArray(value)) {
    const list = value as readonly (HTMLElement | null | undefined)[];
    return () => list;
  }
  const single = value as HTMLElement;
  return () => [single];
}

/** What a dialog nested inside another tells its parent. */
interface NestedDialog {
  /** Closes it with reason "parent-close" when it is open. */
  readonly close: () => void;
  /** Its own stack while open; undefined while closed. */
  readonly stack: () => number | undefined;
}

const DialogContext = /* @__PURE__ */ createContext<DialogRoot | null>(null);
const DialogShortcutContext = /* @__PURE__ */ createContext<string>("");

function useDialogRoot(part: string): DialogRoot {
  return requireScope(useContext(DialogContext), part, "Dialog");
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
  const child = singleElementChild(children);
  const singleChild = child && !isIconOnlyChild(child) ? child : undefined;
  const hostRef = useRef<Ref<unknown> | undefined>(undefined);
  hostRef.current = singleChild ? (singleChild.props as { ref?: Ref<unknown> }).ref : undefined;
  const [element, setElement] = useState<HTMLElement | null>(null);
  const elementRef = useRef<HTMLElement | null>(null);
  const latest = useRef({ ctx, controller, payload, hasPayload: "payload" in props });
  latest.current = { ctx, controller, payload, hasPayload: "payload" in props };

  const setRef = useCallback((value: unknown) => {
    const resolved = asHTMLElement(value);
    elementRef.current = resolved;
    setElement((previous) => (previous === resolved ? previous : resolved));
    assignRef(hostRef.current, value);
  }, []);

  // A press or a shortcut: opens the dialog, or closes one that is open.
  const press = useCallback((reason: "trigger-press" | "shortcut", event: Event): void => {
    const { ctx: currentCtx, controller: currentCtrl, payload: curPayload, hasPayload } = latest.current;
    if (elementRef.current !== null) currentCtx?.setTrigger(elementRef.current, "press");
    if (currentCtrl) {
      const opts: OverlayOpenOptions<TPayload> = { anchor: elementRef.current };
      currentCtrl._press(hasPayload ? { ...opts, payload: curPayload as TPayload } : opts, {
        reason,
        event,
      });
    } else if (currentCtx) {
      currentCtx.request(!currentCtx.open, createDetails({ reason, event }));
    }
  }, []);

  useShortcut(shortcut, (event) => press("shortcut", event), { layer: elementRef });
  const hint = useShortcutHint(shortcut);

  const open = ctx?.open ?? false;
  const classNameValue = resolveClassName(className, dialogClassState(open));
  // A modal dialog's trigger is inert while it is open, and "collapsed" once it
  // closes says nothing useful, so only a non-modal one reports aria-expanded.
  const expanded = ctx !== null && ctx.modal !== true ? (open ? "true" : "false") : undefined;
  const keyshortcuts = hint.ariaKeyshortcuts === "" ? undefined : hint.ariaKeyshortcuts;
  const setTrigger = ctx?.setTrigger;
  useLayoutEffect(() => {
    if (!element || setTrigger === undefined) return undefined;
    setTrigger(element, "mount");
    return () => setTrigger(element, "unmount");
  }, [element, setTrigger]);
  useLayoutEffect(() => {
    if (!element) return;
    element.setAttribute("aria-haspopup", "dialog");
    if (expanded !== undefined) element.setAttribute("aria-expanded", expanded);
    if (keyshortcuts !== undefined) element.setAttribute("aria-keyshortcuts", keyshortcuts);
    const ownsTriggerSlot = !element.hasAttribute("data-slot");
    if (ownsTriggerSlot) element.setAttribute("data-slot", "dialog-trigger");
    element.setAttribute("data-state", open ? "open" : "closed");
    return () => {
      if (ownsTriggerSlot) element.removeAttribute("data-slot");
      element.removeAttribute("data-state");
      element.removeAttribute("aria-keyshortcuts");
      element.removeAttribute("aria-expanded");
      element.removeAttribute("aria-haspopup");
    };
  }, [element, open, expanded, keyshortcuts]);

  useLayoutEffect(() => {
    if (!element) return;
    return listen(element, "click", (event) => press("trigger-press", event), true);
  }, [element, press]);

  const withShortcut = (node: ReactElement): ReactElement =>
    shortcut === undefined ? (
      node
    ) : (
      <DialogShortcutContext.Provider value={shortcut}>{node}</DialogShortcutContext.Provider>
    );

  if (render !== undefined) {
    const triggerState = idlePartState({
      state: open ? "open" : "closed",
      open,
      expanded: open,
    });
    const part: PartElementProps<PrimitiveState> = {
      ...rest,
      ...(classNameValue ? { className: classNameValue } : {}),
      ...(style ? { style } : {}),
      ...reactAttributes("button", {
        "aria-haspopup": "dialog",
        "aria-expanded": expanded,
        "aria-keyshortcuts": keyshortcuts,
        "data-state": open ? "open" : "closed",
      }),
      ref: setRef,
    };
    return withShortcut(
      renderElement("button", part, render, triggerState) as ReactElement,
    );
  }

  if (singleChild && !classNameValue && !style && Object.keys(rest).length === 0) {
    return withShortcut(cloneElement(singleChild, { ref: setRef }));
  }
  if (singleChild) {
    return withShortcut(
      cloneElement(singleChild, {
        ...rest,
        ...(classNameValue ? { className: joinClassNames(classNameValue, singleChild.props["className"] as string | undefined) } : {}),
        ...(style ? { style: { ...(singleChild.props["style"] as CSSProperties | undefined), ...style } } : {}),
        ref: setRef,
      }),
    );
  }
  return withShortcut(
    <button {...rest} type="button" className={classNameValue} style={style} ref={setRef} onClick={hostOnClick}>
      {children}
    </button>,
  );
}
DialogTrigger.displayName = "DialogTrigger";

/** The backdrop's className, style and data attributes, handed to the core's backdrop. */
export function DialogBackdrop(props: DialogBackdropProps): ReactNode {
  const root = useDialogRoot("DialogBackdrop");
  const { className, style, render } = props;
  const surface: DialogBackdropSurface = {
    className,
    style,
    render,
    attrs: pickDOMAttrs(props as unknown as Record<string, unknown>),
  };
  const update = root.setBackdrop;
  useLayoutEffect(() => {
    update(surface);
  });
  useLayoutEffect(() => () => update(undefined), [update]);
  return null;
}
DialogBackdrop.displayName = "DialogBackdrop";

/** The panel: mounts the core dialog with the host's content inside it. */
export function DialogContent<TPayload = unknown>(props: DialogContentProps<TPayload>): ReactNode {
  const root = useDialogRoot("DialogContent");
  const { children, label, className, style, instant, inline, role, ...rest } = props;
  // The host's handlers reach the panel element. `onSubmit` is the one the panel
  // writes itself, so the host's is called from inside it instead of replaced.
  const hosted = pickPanelHandlers(rest);
  const hostSubmit = hosted["onSubmit"] as ((event: FormEvent<HTMLElement>) => void) | undefined;
  delete hosted["onSubmit"];
  const handlers = hosted as Omit<PanelEventHandlers, "onSubmit">;
  const classState = dialogClassState(root.open);
  const coreFocus = useMemo(() => toCoreInitialFocus(root.initialFocus), [root.initialFocus]);
  const persistent = useMemo(() => toPersistentResolver(root.persistentElements), [root.persistentElements]);
  const body =
    typeof children === "function"
      ? children({ payload: root.payload as TPayload | undefined, nested: root.nested })
      : children;
  const settled = root.labelling.ids;
  const ids =
    settled.title === undefined
      ? { title: root.titleId, description: settled.description ?? root.descriptionId }
      : settled;
  const name =
    label !== undefined && label !== "" ? label : settled.title === null || settled.title === undefined ? "Dialog" : "";
  const nestedAttrs = {
    ...(root.nested ? { "data-nested": "" } : {}),
    ...(root.stack > 0 ? { "data-nested-open": "" } : {}),
  };
  // A form with method="dialog" closes the dialog it sits in, reporting the
  // button that submitted it.
  const onSubmit = (event: FormEvent<HTMLElement>): void => {
    const form = event.target as HTMLFormElement;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const method = submitter?.getAttribute("formmethod") ?? form.getAttribute("method");
    if (method?.toLowerCase() !== "dialog") return;
    if (form.closest('[role="dialog"], [role="alertdialog"]') !== event.currentTarget) return;
    event.preventDefault();
    root.close(submitter?.value || undefined, event.nativeEvent);
  };
  const submit = (event: FormEvent<HTMLElement>): void => {
    hostSubmit?.(event);
    onSubmit(event);
  };
  return (
    <DialogSurface
      open={root.open}
      modal={root.modal !== false}
      dismissible={root.dismissible}
      {...(root.closeOnOutsidePress === undefined ? {} : { closeOnOutsidePress: root.closeOnOutsidePress })}
      initialFocus={root.touchOpened && root.initialFocus === "first" ? "panel" : coreFocus}
      {...(persistent === undefined ? {} : { persistentElements: persistent })}
      inline={inline === true}
      trigger={root.trigger}
      label={name}
      onOpenChange={root.request}
      onSubmit={submit}
      className={resolveClassName(className, classState)}
      style={{ ...style, "--dialog-stack": String(root.stack) } as CSSProperties}
      backdropClassName={resolveClassName(root.backdrop?.className, classState)}
      backdropRender={root.backdrop?.render}
      backdropStyle={
        // While it animates out, the backdrop lets presses reach the page,
        // unless a press on it closed the dialog: that press's follow-ups stay off the page.
        root.open || root.closeReason === "outside-press"
          ? root.backdrop?.style
          : { ...root.backdrop?.style, pointerEvents: "none" }
      }
      backdropElement={{ ...root.backdrop?.attrs, ...nestedAttrs }}
      {...pickDOMAttrs(rest)}
      {...handlers}
      {...(role === undefined ? {} : { role })}
      {...nestedAttrs}
      {...(instant === true ? { "data-instant": "" } : {})}
      {...panelLabelAttrs(ids)}
      {...(root.onDismissAttempt === undefined ? {} : { onDismissAttempt: root.onDismissAttempt })}
      after={<PanelLabelsSettled labelling={root.labelling} />}
      children={body}
    />
  );
}
DialogContent.displayName = "DialogContent";

/** Settles the panel's labels once the content above it has registered its parts. */
function PanelLabelsSettled({ labelling }: { readonly labelling: PanelLabelling }): null {
  usePanelLabelsSettled(labelling);
  return null;
}

/**
 * A place the app puts around a dialog's content, for a shell that lays dialogs
 * out itself. A dialog without one renders its content directly.
 */
export function DialogViewport(props: ComponentPropsWithoutRef<"div">): ReactElement {
  return <div data-slot="dialog-viewport" data-part="viewport" {...props} />;
}

/** The visible title: an h2 whose id names the panel. */
export function DialogTitle(props: DialogTitleProps): ReactNode {
  const root = useContext(DialogContext);
  const { children, render, className, ...rest } = props;
  const id = rest.id ?? root?.titleId;
  usePanelLabel(root?.labelling, "title", id);
  return renderElement(
    "h2",
    {
      ...rest,
      className: resolveClassName(className, dialogClassState(root?.open ?? false)),
      id,
      "data-part": "title",
      ...(children !== undefined ? { children } : {}),
    },
    render,
  );
}
DialogTitle.displayName = "DialogTitle";

/** The supporting text: a paragraph whose id describes the panel. */
export function DialogDescription(props: DialogDescriptionProps): ReactNode {
  const root = useContext(DialogContext);
  const { children, render, className, ...rest } = props;
  const id = rest.id ?? root?.descriptionId;
  usePanelLabel(root?.labelling, "description", id);
  return renderElement(
    "p",
    {
      ...rest,
      className: resolveClassName(className, dialogClassState(root?.open ?? false)),
      id,
      "data-part": "description",
      ...(children !== undefined ? { children } : {}),
    },
    render,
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

/** The trigger's shortcut, formatted for the platform (e.g. inside DialogTrigger). */
export function DialogShortcut(props: DialogShortcutProps): ReactElement {
  const { children, ...rest } = props;
  const raw = useContext(DialogShortcutContext);
  const { text } = useShortcutHint(raw);
  const content =
    typeof children === "function" ? children({ text, raw }) : (children ?? text);
  return (
    <span aria-hidden="true" data-slot="shortcut" {...rest}>
      {content}
    </span>
  );
}
DialogShortcut.displayName = "DialogShortcut";

/**
 * The close control: a real button wherever it sits below <Dialog>, inside the
 * panel or beside the trigger. It closes through the root with reason
 * "close-press".
 */
export function DialogClose(props: DialogCloseProps): ReactElement {
  const root = useDialogRoot("DialogClose");
  const { children, value, render, onClick, className, ...rest } = props;
  return renderElement(
    "button",
    {
      ...rest,
      className: resolveClassName(className, dialogClassState(root.open)),
      ...(render === undefined ? { type: "button" } : {}),
      "data-part": "close",
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        root.close(value, event.nativeEvent);
        onClick?.(event);
      },
      children: children ?? "Close",
    },
    render,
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
 * otherwise) and publishes it, with the panel's options, to the parts. It
 * renders its children only; DialogContent mounts the panel.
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
    closeOnOutsidePress,
    initialFocus = "first",
    persistentElements,
    controller,
    onOpenChange,
    onDismissAttempt,
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  // A nested dialog opens once its parent's panel is on screen, so it stacks above it.
  const open = (controlledOpen ?? uncontrolledOpen) && (parentDialog === null || parentDialog.shown);
  const [shown, setShown] = useState(false);
  const [touchOpened, setTouchOpened] = useState(false);
  const [closeReason, setCloseReason] = useState<string | null>(null);
  const [stack, setStack] = useState(0);
  const [payload, setPayload] = useState<TPayload | undefined>(() => controller?._getState().payload);
  const titleId = "ui-dialog-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-dialog-description-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const labelling = usePanelLabelling({ settleOnMount: false });
  const [backdrop, setBackdrop] = useBackdropSurface();
  const nestedDialogs = useRef(new Set<NestedDialog>());
  const triggerRef = useRef<HTMLElement | null>(null);
  const trigger = useCallback(() => triggerRef.current, []);
  // A pressed trigger replaces the current one; a mounted trigger fills an empty slot.
  const setTrigger = useCallback((element: HTMLElement, change: "press" | "mount" | "unmount") => {
    if (change === "unmount") {
      if (triggerRef.current === element) triggerRef.current = null;
    } else if (change === "press" || triggerRef.current === null) {
      triggerRef.current = element;
    }
  }, []);

  const restack = useCallback(() => {
    let next = 0;
    for (const nested of nestedDialogs.current) {
      const above = nested.stack();
      if (above !== undefined) next = Math.max(next, above + 1);
    }
    setStack(next);
  }, []);
  const addNested = useCallback(
    (nested: NestedDialog) => {
      nestedDialogs.current.add(nested);
      return () => {
        nestedDialogs.current.delete(nested);
        restack();
      };
    },
    [restack],
  );

  const request = (next: boolean, details: DialogChangeDetails<TReturn>): void => {
    onOpenChange?.(next, details);
    if (details.canceled) return;
    if (!next) {
      // Nested dialogs close first, so their focus returns inside this one before it leaves.
      for (const nested of nestedDialogs.current) nested.close();
    } else {
      setTouchOpened(details.source === "touch");
    }
    setCloseReason(next ? null : details.reason);
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    controller?._setState({ open: next, payload, anchor: null });
    if (!next) {
      controller?._resolve(details.reason, details.returnValue, details.source);
    }
  };

  const latestRef = useRef({ open, payload, stack, request });
  latestRef.current = { open, payload, stack, request };

  useLayoutEffect(() => {
    setShown(open);
  }, [open]);

  const parentAddNested = parentDialog?.addNested;
  const parentRestack = parentDialog?.restack;
  useLayoutEffect(() => {
    if (parentAddNested === undefined) return undefined;
    return parentAddNested({
      close: () => {
        if (latestRef.current.open) {
          latestRef.current.request(false, createDetails({ reason: "parent-close" }));
        }
      },
      stack: () => (latestRef.current.open ? latestRef.current.stack : undefined),
    });
  }, [parentAddNested]);
  useLayoutEffect(() => {
    parentRestack?.();
  }, [parentRestack, open, stack]);

  useEffect(() => {
    if (!controller) return;
    const openWith = (
      next: boolean,
      options: OverlayOpenOptions<TPayload> | undefined,
      details: OverlayPressDetails | undefined,
    ): void => {
      if (next && options && "payload" in options) {
        setPayload(options.payload);
      }
      if (next && options?.anchor instanceof HTMLElement) {
        triggerRef.current = options.anchor;
      }
      latestRef.current.request(
        next,
        createDetails({ reason: details?.reason ?? "imperative", event: details?.event }),
      );
    };
    return controller._attach({
      open: (options) => commitControllerChange(() => openWith(true, options, undefined)),
      close: (returnValue, reason = "imperative") =>
        commitControllerChange(() =>
          latestRef.current.request(
            false,
            Object.assign(createDetails({ reason }), { returnValue }),
          ),
        ),
      toggle: (options, details) => commitControllerChange(() => openWith(!latestRef.current.open, options, details)),
    });
  }, [controller]);

  const nested = parentDialog !== null;
  const stableRequest = useCallback(
    (next: boolean, details: DialogChangeDetails<unknown>) =>
      latestRef.current.request(next, details as DialogChangeDetails<TReturn>),
    [],
  );
  const stableClose = useCallback(
    (returnValue?: unknown, event?: Event) =>
      latestRef.current.request(
        false,
        Object.assign(createDetails({ reason: "close-press", event }), {
          returnValue: returnValue as TReturn | undefined,
        }),
      ),
    [],
  );
  const contextValue = useMemo(
    () => ({
      open,
      titleId,
      descriptionId,
      modal,
      dismissible,
      closeOnOutsidePress,
      initialFocus,
      trigger,
      setTrigger,
      payload,
      nested,
      stack,
      touchOpened,
      closeReason,
      shown,
      addNested,
      restack,
      labelling,
      backdrop,
      setBackdrop,
      persistentElements,
      request: stableRequest,
      close: stableClose,
      onDismissAttempt,
    }),
    [
      open,
      titleId,
      descriptionId,
      modal,
      dismissible,
      closeOnOutsidePress,
      initialFocus,
      trigger,
      setTrigger,
      payload,
      nested,
      stack,
      touchOpened,
      closeReason,
      shown,
      addNested,
      restack,
      labelling,
      backdrop,
      setBackdrop,
      persistentElements,
      stableRequest,
      stableClose,
      onDismissAttempt,
    ],
  );

  return (
    <DialogContext.Provider value={contextValue}>
      {children}
    </DialogContext.Provider>
  );
}
Dialog.displayName = "Dialog";

// The compatibility names for this entry.
export * from "./compat/dialog";
