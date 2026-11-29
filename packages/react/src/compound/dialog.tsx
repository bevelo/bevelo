// A compound dialog for React: parts in, the kit's dialog out.
//
// The architecture is ./menu's: the parts are markers, the root walks its
// children once, and the root mounts @ui-kit/core's dialog through the ordinary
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
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, ReactElement, ReactNode, Ref } from "react";
import { createDetails } from "@ui-kit/core";
import type { ChangeDetails, DialogInitialFocus, DismissAttemptDetails } from "@ui-kit/core";
import { Dialog as DialogSurface } from "../dialog";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** The root's props. */
export interface DialogProps {
  /** The trigger, the content marker and any mounted DialogClose. */
  readonly children?: ReactNode;
  /** The host's value. A present value makes the open state controlled. */
  readonly open?: boolean | undefined;
  /** What is open when the host does not control it. */
  readonly defaultOpen?: boolean | undefined;
  /** Modal dialogs make the page inert, lock scroll and trap focus. */
  readonly modal?: boolean | undefined;
  /** When false, Escape and outside presses are deferred, not handled. */
  readonly dismissible?: boolean | undefined;
  /** What receives focus when the panel opens. */
  readonly initialFocus?: DialogInitialFocus | undefined;
  /** Reported whenever the open value changes. `details.reason` names the cause
   * and `details.cancel()` keeps the current open when uncontrolled. */
  readonly onOpenChange?: ((open: boolean, details: ChangeDetails<string>) => void) | undefined;
  /** Reported when `dismissible` is false and the user asked to leave anyway. */
  readonly onDismissAttempt?: ((details: DismissAttemptDetails<string>) => void) | undefined;
}

/** Props of the trigger: exactly one child element, the host's own. */
export interface DialogTriggerProps {
  readonly children?: ReactNode;
}

/** Props of the panel content marker. */
export interface DialogContentProps {
  readonly children?: ReactNode;
  /** Accessible name of the panel when there is no DialogTitle. */
  readonly label?: string | undefined;
}

/** Props of the visible title. */
export interface DialogTitleProps {
  readonly children?: ReactNode;
}

/** Props of the supporting text. */
export interface DialogDescriptionProps {
  readonly children?: ReactNode;
}

/** Props of the action row at the end of the content. */
export interface DialogActionsProps {
  readonly children?: ReactNode;
}

/** Props of the close control: a button's own props. */
export interface DialogCloseProps extends Omit<ComponentPropsWithoutRef<"button">, "type"> {
  readonly children?: ReactNode;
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

/** What the content walk found. */
interface ContentParts {
  /** The DialogTitle's content, when the panel has a visible title. */
  title: { readonly children: ReactNode } | undefined;
  /** The DialogDescription's content, when the panel has supporting text. */
  description: { readonly children: ReactNode } | undefined;
  /** The DialogActions' content, when the panel has an action row. */
  actions: { readonly children: ReactNode } | undefined;
  /** Everything that is ordinary panel content, in document order. */
  nodes: ReactNode[];
}

/**
 * Walks a DialogContent's children, separating the markers from the content.
 *
 * Fragments and arrays are flattened; anything that is not a marker is panel
 * content and is kept as the React node the host wrote, so React mounts it in
 * the panel's slot. A DialogClose is ordinary content here: it renders itself,
 * as a real button, wherever the host put it.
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
      parts.title = { children: element.props["children"] as ReactNode };
    }
    return;
  }
  if (type === DialogDescription) {
    if (parts.description === undefined) {
      parts.description = { children: element.props["children"] as ReactNode };
    }
    return;
  }
  if (type === DialogActions) {
    if (parts.actions === undefined) {
      parts.actions = { children: element.props["children"] as ReactNode };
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
  readonly request: (next: boolean, details: ChangeDetails<string>) => void;
  readonly close: () => void;
}

const DialogContext = createContext<DialogRoot | null>(null);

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
export function DialogTrigger(props: DialogTriggerProps): ReactElement {
  const root = useDialogRoot("DialogTrigger");
  const child = onlyChild("DialogTrigger", props.children);
  const hostRef = useRef<Ref<unknown> | undefined>(undefined);
  hostRef.current = (child.props as { ref?: Ref<unknown> }).ref;
  const [element, setElement] = useState<HTMLElement | null>(null);
  const latest = useRef(root);
  latest.current = root;

  const setRef = useCallback((value: unknown) => {
    const resolved = resolveElement(value);
    setElement((previous) => (previous === resolved ? previous : resolved));
    assignRef(hostRef.current, value);
  }, []);

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    element.setAttribute("aria-haspopup", "dialog");
    element.setAttribute("aria-expanded", root.open ? "true" : "false");
    element.setAttribute("data-state", root.open ? "open" : "closed");
    return () => {
      element.removeAttribute("data-state");
      element.removeAttribute("aria-expanded");
      element.removeAttribute("aria-haspopup");
    };
  }, [element, root.open]);

  useLayoutEffect(() => {
    if (!element) {
      return;
    }
    const onClick = (event: MouseEvent): void => {
      latest.current.request(
        !latest.current.open,
        createDetails({ reason: "imperative", event }),
      );
    };
    element.addEventListener("click", onClick, true);
    return () => element.removeEventListener("click", onClick, true);
  }, [element]);

  return cloneElement(child, { ref: setRef });
}
DialogTrigger.displayName = "DialogTrigger";

/** The panel content marker. Renders nothing; the root reads through it. */
export function DialogContent(_props: DialogContentProps): ReactNode {
  return null;
}
DialogContent.displayName = "DialogContent";

/**
 * The visible title. Renders nothing; the root renders its children as the
 * panel's h2 and points the panel's aria-labelledby at it.
 */
export function DialogTitle(_props: DialogTitleProps): ReactNode {
  return null;
}
DialogTitle.displayName = "DialogTitle";

/**
 * The supporting text. Renders nothing; the root renders its children as the
 * panel's p and points the panel's aria-describedby at it.
 */
export function DialogDescription(_props: DialogDescriptionProps): ReactNode {
  return null;
}
DialogDescription.displayName = "DialogDescription";

/**
 * The action row. Renders nothing; the root renders its children inside a
 * <div data-part="actions"> in the panel.
 */
export function DialogActions(_props: DialogActionsProps): ReactNode {
  return null;
}
DialogActions.displayName = "DialogActions";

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
  const { children, onClick, ...rest } = props;
  return (
    <button
      {...rest}
      type="button"
      data-part="close"
      onClick={(event) => {
        root.close();
        onClick?.(event);
      }}
    >
      {children ?? "Close"}
    </button>
  );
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
export function Dialog(props: DialogProps): ReactElement {
  const {
    children,
    open: controlledOpen,
    defaultOpen = false,
    modal = true,
    dismissible = true,
    initialFocus = "first",
    onOpenChange,
    onDismissAttempt,
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const [panelElement, setPanelElement] = useState<HTMLElement | null>(null);
  const titleId = "ui-dialog-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-dialog-description-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const request = (next: boolean, details: ChangeDetails<string>): void => {
    if (controlledOpen === undefined && !details.canceled) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next, details);
  };
  const close = (): void =>
    request(false, createDetails({ reason: "close-press" }));

  const setPanelRef = useCallback((element: HTMLElement | null) => {
    setPanelElement((previous) => (previous === element ? previous : element));
  }, []);

  const content = findPart(children, DialogContent);
  const contentLabel = typeof content?.props["label"] === "string" ? content.props["label"] : "";
  const parts: ContentParts = {
    title: undefined,
    description: undefined,
    actions: undefined,
    nodes: [],
  };
  if (content) {
    collectContent(content.props["children"] as ReactNode, parts);
  }

  // The panel's body. With a marker in it, the body is React content: the title
  // and description become the panel's own elements (ids included) and the
  // action row its own div, with the host's content between them. Each entry is
  // keyed because React sees the list, not the host's original positions.
  //
  // Without a marker the body is handed over untouched: a Child[] tree (or text)
  // is description-shaped, so the adapter sends it down the description channel
  // exactly as before, and JSX is portalled.
  const hasMarkers =
    parts.title !== undefined || parts.description !== undefined || parts.actions !== undefined;
  let body: ReactNode = parts.nodes;
  if (hasMarkers) {
    const panel: ReactNode[] = [];
    if (parts.title !== undefined) {
      panel.push(
        <h2 key="title" id={titleId} data-part="title">
          {parts.title.children}
        </h2>,
      );
    }
    if (parts.description !== undefined) {
      panel.push(
        <p key="description" id={descriptionId} data-part="description">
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
        <div key="actions" data-part="actions">
          {parts.actions.children}
        </div>,
      );
    }
    body = panel;
  }

  // The core dialog's schema has no "label id" prop, so the relationship is
  // written onto the mounted panel after the core's own patch. A title is the
  // name when present (labelledby is more specific than the label prop);
  // otherwise DialogContent's label is the accessible name.
  const labelledByTitle = parts.title !== undefined;
  useLayoutEffect(() => {
    if (!panelElement) {
      return;
    }
    if (labelledByTitle) {
      panelElement.setAttribute("aria-labelledby", titleId);
    } else {
      panelElement.removeAttribute("aria-labelledby");
    }
    if (parts.description !== undefined) {
      panelElement.setAttribute("aria-describedby", descriptionId);
    } else {
      panelElement.removeAttribute("aria-describedby");
    }
  });

  return (
    <DialogContext.Provider value={{ open, request, close }}>
      {children}
      <DialogSurface
        ref={setPanelRef}
        open={open}
        modal={modal}
        dismissible={dismissible}
        initialFocus={initialFocus}
        // DialogContent's label is the declared name; when a title also exists the
        // id relationship is added on top (labelledby wins in ARIA), so a host that
        // passed both still sees its label in aria-label.
        label={contentLabel !== "" ? contentLabel : labelledByTitle ? "" : "Dialog"}
        onOpenChange={request}
        {...(onDismissAttempt === undefined ? {} : { onDismissAttempt })}
        children={body}
      />
    </DialogContext.Provider>
  );
}
Dialog.displayName = "Dialog";
