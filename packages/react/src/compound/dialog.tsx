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
// 2. DialogTitle and DialogDescription are read into the panel and *also* given a
//    relationship the core schema cannot express. The core dialog's props carry a
//    label string and a description string; it owns its own generated ids and
//    points aria-describedby at its own paragraph. It has no "label id" prop, so
//    a JSX <DialogTitle> cannot be referenced by aria-labelledby through props
//    alone. The root therefore renders the title/description as elements with
//    ids inside the panel and writes aria-labelledby/aria-describedby onto the
//    mounted panel element in a layout effect, after the core's own patch. That
//    is the documented workaround; the panel's element is reachable through the
//    wrapper's instance ref, and the core patch never removes attributes it does
//    not declare, so the relationship survives re-renders.
//
//    DialogContent's `label` prop is still passed through as aria-label, as the
//    contract asks. A title adds aria-labelledby on top (ARIA gives labelledby
//    precedence, and the two normally say the same thing); with a title and no
//    label the core's label is empty so the panel has exactly one name source. A
//    visible title is always rendered, so the panel never shows a name the user
//    cannot see.
//
// 3. DialogActions is a row appended to the panel content. Its children are
//    converted with toChildren like the rest of the content, so they must be text,
//    DOM elements or description children: a kit component cannot be mounted
//    inside the panel because the panel's DOM belongs to the renderer (the
//    limitation ./children documents for every description component).
//
// 4. DialogClose has two lives. Outside DialogContent it is a real React button
//    that closes the dialog. Inside DialogContent or DialogActions it is read by
//    the content walk and becomes an equivalent description button in the panel,
//    because a React component cannot be mounted inside the renderer's DOM. Both
//    forms carry data-part="close" and close with reason "close-press".
//
// 5. The open boolean is the root's, and the core dialog is always driven with it
//    (never defaultOpen), so the trigger's aria-expanded and the panel cannot
//    disagree. defaultOpen is the root's initial state; onOpenChange receives the
//    core's reason alongside the value.
//
// Markers must be direct children of DialogContent, DialogActions or <Dialog>, or
// of a fragment/array directly under one of those; anything else among the
// children is ignored, as Menu does.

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
import type {
  AttrValue,
  Child,
  Description,
  DialogDismissReason,
  DialogInitialFocus,
} from "@ui-kit/core";
import { Dialog as DialogSurface } from "../dialog";
import { toChildren } from "../children";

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
  /** Reported whenever the open value changes, with the core's reason. */
  readonly onOpenChange?: ((open: boolean, reason: DialogDismissReason) => void) | undefined;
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

/** Flattens a ReactNode to its text. See ./menu's textOf for the reasoning. */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map((child) => textOf(child as ReactNode)).join("");
  }
  if (isValidElement(node)) {
    return textOf((node.props as { children?: ReactNode }).children);
  }
  return "";
}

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

/** The DOM element behind a ref value (the element, or a kit instance's). */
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

/** The description-button form of a DialogClose, for the panel's own content. */
function closeButton(props: Record<string, unknown>, close: () => void): Description {
  const text = textOf(props["children"] as ReactNode) || "Close";
  const attrs: Record<string, AttrValue> = { type: "button", "data-part": "close" };
  const className = props["className"];
  if (typeof className === "string" && className !== "") {
    attrs["class"] = className;
  }
  return {
    tag: "button",
    attrs,
    on: {
      click: () => {
        close();
      },
    },
    children: [text],
  };
}

/** What the content walk found. */
interface ContentParts {
  title: string | undefined;
  description: string | undefined;
  actions: ReactNode | undefined;
  /** Everything that is ordinary panel content, already converted, in order. */
  nodes: Child[];
}

/**
 * Walks a DialogContent's children, separating the markers from the content.
 *
 * Fragments and arrays are flattened; any other element is content and is left
 * for toChildren, which is what makes markup and text in the panel work. A
 * DialogClose found at this level becomes the panel's own description button.
 */
function collectContent(node: ReactNode, parts: ContentParts, close: () => void): void {
  if (node === null || node === undefined || typeof node === "boolean") {
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      collectContent(child as ReactNode, parts, close);
    }
    return;
  }
  if (!isValidElement(node)) {
    parts.nodes.push(...toChildren(node as ReactNode));
    return;
  }
  const element = node as ReactElement<Record<string, unknown>>;
  const type = element.type;
  if (type === Fragment) {
    collectContent(element.props["children"] as ReactNode, parts, close);
    return;
  }
  if (type === DialogTitle) {
    if (parts.title === undefined) {
      parts.title = textOf(element.props["children"] as ReactNode);
    }
    return;
  }
  if (type === DialogDescription) {
    if (parts.description === undefined) {
      parts.description = textOf(element.props["children"] as ReactNode);
    }
    return;
  }
  if (type === DialogActions) {
    if (parts.actions === undefined) {
      parts.actions = element.props["children"] as ReactNode;
    }
    return;
  }
  if (type === DialogClose) {
    parts.nodes.push(closeButton(element.props, close));
    return;
  }
  parts.nodes.push(...toChildren(node as ReactNode));
}

/**
 * Walks a DialogActions' children, converting DialogClose and leaving the rest
 * to toChildren (text, markup or description children).
 */
function collectActions(node: ReactNode, into: Child[], close: () => void): void {
  if (node === null || node === undefined || typeof node === "boolean") {
    return;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      collectActions(child as ReactNode, into, close);
    }
    return;
  }
  if (!isValidElement(node)) {
    into.push(...toChildren(node as ReactNode));
    return;
  }
  const element = node as ReactElement<Record<string, unknown>>;
  if (element.type === Fragment) {
    collectActions(element.props["children"] as ReactNode, into, close);
    return;
  }
  if (element.type === DialogClose) {
    into.push(closeButton(element.props, close));
    return;
  }
  into.push(...toChildren(node as ReactNode));
}

// ---------------------------------------------------------------------------
// The root's context: the one open value plus the core's requests.
// ---------------------------------------------------------------------------

interface DialogRoot {
  readonly open: boolean;
  readonly request: (next: boolean, reason: DialogDismissReason) => void;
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

/** The wrapper's ref value: an instance whose element is the portalled panel. */
type DialogInstance = { readonly element: HTMLElement };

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
    const onClick = (): void => {
      latest.current.request(!latest.current.open, "imperative");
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

/** The visible title. Renders nothing; the root renders it into the panel. */
export function DialogTitle(_props: DialogTitleProps): ReactNode {
  return null;
}
DialogTitle.displayName = "DialogTitle";

/** The supporting text. Renders nothing; the root renders it into the panel. */
export function DialogDescription(_props: DialogDescriptionProps): ReactNode {
  return null;
}
DialogDescription.displayName = "DialogDescription";

/** The action row. Renders nothing; the root renders it into the panel. */
export function DialogActions(_props: DialogActionsProps): ReactNode {
  return null;
}
DialogActions.displayName = "DialogActions";

/**
 * The close control.
 *
 * Inside DialogContent/DialogActions the walk reads it and renders an equivalent
 * button into the panel, so this component itself never mounts there. Rendered
 * outside the panel's content (a direct child of <Dialog>), it is a real React
 * button in the host's tree that closes the dialog.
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
 * otherwise), reads the content markers into the panel's description children,
 * wires the title/description ids onto the mounted panel, and mounts the real
 * dialog. It renders a fragment plus that mounted component only.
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
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const [panelElement, setPanelElement] = useState<HTMLElement | null>(null);
  const titleId = "ui-dialog-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-dialog-description-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const request = (next: boolean, reason: DialogDismissReason): void => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next, reason);
  };
  const close = (): void => request(false, "close-press");

  const setPanelRef = useCallback((value: unknown) => {
    const instance = (value as DialogInstance | null) ?? null;
    const element = instance?.element ?? null;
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
    collectContent(content.props["children"] as ReactNode, parts, close);
  }

  const body: Child[] = [];
  if (parts.title !== undefined) {
    body.push({
      tag: "h2",
      attrs: { id: titleId, "data-part": "title" },
      children: [parts.title],
    });
  }
  if (parts.description !== undefined) {
    body.push({
      tag: "p",
      attrs: { id: descriptionId, "data-part": "description" },
      children: [parts.description],
    });
  }
  body.push(...parts.nodes);
  if (parts.actions !== undefined) {
    const actionChildren: Child[] = [];
    collectActions(parts.actions, actionChildren, close);
    body.push({
      tag: "div",
      attrs: { "data-part": "actions" },
      children: actionChildren,
    });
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
        children={body}
      />
    </DialogContext.Provider>
  );
}
Dialog.displayName = "Dialog";
