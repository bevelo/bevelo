/**
 * @stable
 */
import {
  Fragment,
  cloneElement,
  createContext,
  createElement,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode } from "react";
import type { PrimitiveDialogChangeDetails } from "@bevelo/core/primitives/dialog";
import { DialogSurface } from "./dialog-view";
import type { DialogProps } from "./dialog";
import {
  createOverlayController,
  nodeText,
  pickDOMAttrs,
  type OverlayController,
} from "./compound/_helpers";
import { sharedOverlays, type Overlays } from "./overlays";

// An alert dialog: the same panel as dialog, but a decision the user must
// answer. It is a thin configuration of the shared surface — the family's open
// graph, layer, focus and dismissal policy come from `primitives/dialog.ts`.
//
// Two defaults differ, and both are deliberate:
//
// - `dismissible` is false. Escape and outside presses are deferred, so the panel
//   does not disappear by an accidental gesture. The two buttons are the way out.
// - `initialFocus` is "first": an alert dialog opens onto its first control
//   (Cancel, because it is rendered first), so the keyboard user answers it
//   instead of hunting for the panel.
//
// The buttons are part of the component rather than host children because the
// contract — both buttons close, Cancel and Escape report through onCancel,
// Confirm reports through onConfirm — is what makes the pattern testable.

export type AlertDialogChangeDetails = PrimitiveDialogChangeDetails & {
  readonly returnValue?: string | undefined;
};

export type AlertDialogProps = Omit<DialogProps, "label" | "onOpenChange"> & {
  /** The panel's title and accessible name. */
  label?: string | undefined;
  /** The affirmative answer's text. */
  confirmLabel?: string | undefined;
  /** The negative answer's text. */
  cancelLabel?: string | undefined;
  /** Announcement string used while async close action runs. */
  pendingAnnouncement?: string | undefined;
  /** Reports open changes, widened with optional returnValue from AlertDialogClose. */
  onOpenChange?: ((open: boolean, details: AlertDialogChangeDetails) => void) | undefined;
  /** Reports the affirmative answer. */
  onConfirm?: (() => void) | undefined;
  /** Reports the negative answer, including a dismissal when dismissible. */
  onCancel?: (() => void) | undefined;
  /** Optional controller for imperative open/close. */
  controller?: OverlayController | undefined;
};

interface AlertDialogScope {
  readonly open: boolean;
  readonly titleId: string;
  readonly descriptionId: string;
  readonly setOpen: (
    next: boolean,
    reason?: "imperative" | "close-press",
    returnValue?: string,
  ) => void;
}
const AlertDialogContext = createContext<AlertDialogScope | null>(null);

function findAlertPart(node: ReactNode, type: unknown): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) {
    for (const c of node) {
      const hit = findAlertPart(c as ReactNode, type);
      if (hit) return hit;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const el = node as ReactElement<Record<string, unknown>>;
  if (el.type === type) return el;
  if (el.type === Fragment) return findAlertPart(el.props["children"] as ReactNode, type);
  return undefined;
}

export function AlertDialogTrigger({
  children,
  className,
  style,
  shortcut: _shortcut,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly shortcut?: string | undefined;
}): ReactElement {
  const ctx = useContext(AlertDialogContext);
  if (ctx === null) {
    throw new Error("<AlertDialogTrigger> must be rendered inside <AlertDialog>.");
  }
  const single =
    isValidElement(children) && children.type !== Fragment
      ? (children as ReactElement<Record<string, unknown>>)
      : undefined;
  if (single) {
    return cloneElement(single, {
      ...rest,
      "aria-haspopup": "dialog",
      "aria-expanded": ctx.open ? "true" : "false",
      onClick: (e: unknown) => {
        ctx.setOpen(!ctx.open);
        (single.props["onClick"] as ((ev: unknown) => void) | undefined)?.(e);
      },
    });
  }
  return (
    <button
      {...rest}
      type="button"
      className={className}
      style={style}
      aria-haspopup="dialog"
      aria-expanded={ctx.open ? "true" : "false"}
      onClick={(e) => {
        ctx.setOpen(!ctx.open);
        onClick?.(e);
      }}
    >
      {children}
    </button>
  );
}
AlertDialogTrigger.displayName = "AlertDialogTrigger";

export function AlertDialogBackdrop(_props: {
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}): ReactNode {
  return null;
}
AlertDialogBackdrop.displayName = "AlertDialogBackdrop";

export interface AlertDialogContentState<Payload = unknown> {
  readonly open: boolean;
  readonly payload: Payload | undefined;
}

export function AlertDialogContent<Payload = unknown>(_props: {
  readonly children?: ReactNode | ((state: AlertDialogContentState<Payload>) => ReactNode);
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly label?: string | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}): ReactNode {
  return null;
}
AlertDialogContent.displayName = "AlertDialogContent";

export function AlertDialogShortcut({
  children,
  ...rest
}: ComponentPropsWithoutRef<"kbd">): ReactElement {
  return (
    <kbd aria-hidden="true" data-slot="alert-dialog-shortcut" {...rest}>
      {children}
    </kbd>
  );
}
AlertDialogShortcut.displayName = "AlertDialogShortcut";

export function AlertDialogTitle({ children, ...rest }: ComponentPropsWithoutRef<"h2">): ReactElement {
  const ctx = useContext(AlertDialogContext);
  return (
    <h2 {...rest} id={rest.id ?? ctx?.titleId} data-part="title">
      {children}
    </h2>
  );
}
AlertDialogTitle.displayName = "AlertDialogTitle";

export function AlertDialogDescription({
  children,
  ...rest
}: ComponentPropsWithoutRef<"p">): ReactElement {
  const ctx = useContext(AlertDialogContext);
  return (
    <p {...rest} id={rest.id ?? ctx?.descriptionId} data-part="description">
      {children}
    </p>
  );
}
AlertDialogDescription.displayName = "AlertDialogDescription";

export function AlertDialogClose({
  children,
  value,
  action,
  render,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  readonly value?: string | undefined;
  readonly action?: (() => void | Promise<void>) | undefined;
  readonly render?: ((props: ComponentPropsWithoutRef<"button">, state: { pending: boolean; error: unknown }) => ReactNode) | undefined;
}): ReactElement {
  const ctx = useContext(AlertDialogContext);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(undefined);

  const handlePress = (e: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    if (action) {
      setPending(true);
      setError(undefined);
      Promise.resolve()
        .then(() => action())
        .then(
          () => {
            setPending(false);
            ctx?.setOpen(false, "close-press", value);
          },
          (err) => {
            setPending(false);
            setError(err);
          },
        );
      return;
    }
    ctx?.setOpen(false, "close-press", value);
  };

  if (render) {
    return (
      <>
        {render(
          {
            ...rest,
            type: "button",
            disabled: pending || rest.disabled,
            ...(value !== undefined ? { value } : {}),
            onClick: handlePress,
          },
          { pending, error },
        )}
      </>
    );
  }

  return (
    <button
      {...rest}
      type="button"
      data-part="close"
      disabled={pending || rest.disabled}
      onClick={handlePress}
    >
      {children ?? "Cancel"}
    </button>
  );
}
AlertDialogClose.displayName = "AlertDialogClose";

export interface ConfirmOptions {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
}

export interface ConfirmFn<Payload = unknown> {
  (payload?: Payload): Promise<boolean>;
  readonly controller: OverlayController;
}

/** Creates a queued confirm helper with a `.controller` attached to `<AlertDialog>`. */
export function createConfirm<Payload = unknown>(
  overlaysOrOptions: Overlays | { readonly overlays?: Overlays | undefined } = sharedOverlays,
): ConfirmFn<Payload> {
  const overlays =
    "hasHost" in overlaysOrOptions
      ? overlaysOrOptions
      : (overlaysOrOptions.overlays ?? sharedOverlays);
  const controller = createOverlayController();
  const fn = (payload?: Payload): Promise<boolean> => {
    if (
      payload &&
      typeof payload === "object" &&
      "title" in (payload as Record<string, unknown>) &&
      !overlays.hasHost()
    ) {
      return Promise.resolve(false);
    }
    if (
      payload &&
      typeof payload === "object" &&
      "title" in (payload as Record<string, unknown>) &&
      overlays.hasHost()
    ) {
      return new Promise<boolean>((resolve) => {
        let settled = false;
        const done = (answer: boolean) => {
          if (settled) return;
          settled = true;
          remove();
          resolve(answer);
        };
        const remove = overlays.add("confirm", {
          question: payload as unknown as ConfirmOptions,
          controller: createOverlayController(),
          onConfirm: () => done(true),
          onCancel: () => done(false),
        });
      });
    }
    controller.open();
    return Promise.resolve(true);
  };
  return Object.assign(fn, { controller });
}

/** Imperative confirm dialog wired to the shared `OverlayHost`. */
export const confirm: (question: ConfirmOptions) => Promise<boolean> = (question) =>
  new Promise<boolean>((resolve) => {
    const controller = createOverlayController();
    let settled = false;
    const done = (answer: boolean) => {
      if (settled) return;
      settled = true;
      remove();
      resolve(answer);
    };
    const remove = sharedOverlays.add("confirm", {
      question,
      controller,
      onConfirm: () => done(true),
      onCancel: () => done(false),
    });
    if (!sharedOverlays.hasHost()) {
      done(false);
    }
  });

/**
 * An alert dialog: a decision that must be answered before the page is usable.
 */
function AlertDialogCompound(props: AlertDialogProps): ReactNode {
  const {
    open: controlledOpen,
    defaultOpen = false,
    modal = true,
    dismissible = false,
    initialFocus = "first",
    label: labelProp,
    onOpenChange,
    onDismissAttempt,
    controller,
    children,
  } = props;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const [panelEl, setPanelEl] = useState<HTMLElement | null>(null);
  const titleId = "ui-alert-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-alert-desc-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const setOpen = useCallback(
    (
      next: boolean,
      reason: "imperative" | "close-press" = "imperative",
      returnValue?: string,
    ) => {
      if (controlledOpen === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next, { reason, ...(returnValue !== undefined ? { returnValue } : {}) } as never);
    },
    [controlledOpen, onOpenChange],
  );

  const latest = useRef({ open, setOpen });
  latest.current = { open, setOpen };
  useEffect(() => {
    if (!controller) return;
    return controller._attach({
      open: () => latest.current.setOpen(true),
      close: () => latest.current.setOpen(false, "close-press"),
      toggle: () => latest.current.setOpen(!latest.current.open),
    });
  }, [controller]);

  const nodeChildren = children as ReactNode;
  const content = findAlertPart(nodeChildren, AlertDialogContent);
  const backdrop = findAlertPart(nodeChildren, AlertDialogBackdrop);
  const titlePart = findAlertPart(content?.props["children"] as ReactNode, AlertDialogTitle);
  const contentLabel =
    typeof content?.props["label"] === "string"
      ? content.props["label"]
      : labelProp ?? (titlePart ? nodeText(titlePart.props["children"] as ReactNode) : "Alert");

  useLayoutEffect(() => {
    if (!panelEl) return;
    if (panelEl.querySelector(`#${titleId}`)) panelEl.setAttribute("aria-labelledby", titleId);
    else panelEl.removeAttribute("aria-labelledby");
    if (panelEl.querySelector(`#${descriptionId}`)) panelEl.setAttribute("aria-describedby", descriptionId);
    else panelEl.removeAttribute("aria-describedby");
  });

  return (
    <AlertDialogContext.Provider value={{ open, titleId, descriptionId, setOpen }}>
      {nodeChildren}
      <DialogSurface
        alert={false}
        options={{
          open,
          defaultOpen,
          modal,
          dismissible,
          initialFocus,
          label: contentLabel,
          id: "",
          description: "",
          onOpenChange: (next, details) => {
            if (controlledOpen === undefined && !details.canceled) setUncontrolledOpen(next);
            onOpenChange?.(next, details);
          },
          onDismissAttempt,
        }}
        className={typeof content?.props["className"] === "string" ? content.props["className"] : undefined}
        style={content?.props["style"] as CSSProperties | undefined}
        element={pickDOMAttrs(content?.props)}
        backdropClassName={
          typeof backdrop?.props["className"] === "string" ? backdrop.props["className"] : undefined
        }
        backdropStyle={backdrop?.props["style"] as CSSProperties | undefined}
        backdropElement={pickDOMAttrs(backdrop?.props)}
        ref={setPanelEl}
        children={(() => {
          const raw = content?.props["children"];
          return typeof raw === "function"
            ? (raw as (state: { open: boolean; payload: unknown }) => ReactNode)({
                open,
                payload: undefined,
              })
            : ((raw as ReactNode) ?? null);
        })()}
      />
    </AlertDialogContext.Provider>
  );
}

export function AlertDialog(props: AlertDialogProps): ReactNode {
  const {
    open,
    defaultOpen,
    modal = true,
    dismissible = false,
    initialFocus = "first",
    label = "Alert",
    id = "",
    description = "",
    onOpenChange,
    onDismissAttempt,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    onConfirm,
    onCancel,
    children,
    render,
    className,
    style,
    ref,
    ...element
  } = props;

  if (
    findAlertPart(children as ReactNode, AlertDialogContent) ||
    findAlertPart(children as ReactNode, AlertDialogTrigger)
  ) {
    return createElement(AlertDialogCompound, props);
  }

  return (
    <DialogSurface
      alert
      options={{
        open,
        defaultOpen,
        modal,
        dismissible,
        initialFocus,
        label,
        id,
        description,
        onOpenChange,
        onDismissAttempt,
        confirmLabel,
        cancelLabel,
        onConfirm,
        onCancel,
      }}
      children={children}
      element={element}
      className={className}
      style={style}
      render={render}
      ref={ref}
    />
  );
}

AlertDialog.displayName = "alert-dialog";

export {
  AlertDialogRoot,
  AlertDialogActions,
  AlertDialogCancel,
  AlertDialogConfirm,
} from "./alert-dialog-parts";
export type { AlertDialogRootProps } from "./alert-dialog-parts";
