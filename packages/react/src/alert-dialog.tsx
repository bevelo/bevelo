/**
 * @stable
 */
import {
  Fragment,
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode } from "react";
import type { PrimitiveDialogChangeDetails } from "@bevelo/core/primitives/dialog";
import { DialogSurface } from "./dialog-view";
import type { DialogProps } from "./dialog-surface";
import {
  createOverlayController,
  panelLabelAttrs,
  pickDOMAttrs,
  useCompoundPart,
  useCompoundShape,
  usePanelLabel,
  usePanelLabelling,
  useRegisteredSurface,
  useSurfaceRegistration,
  type OverlayController,
  type PanelLabelling,
  type SurfaceProps,
} from "./compound-helpers";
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
// It has two shapes. Written with parts (a trigger, a content, a title...), the
// root publishes its state through context and AlertDialogContent mounts the
// panel, so a part works at any depth. Written without parts, it is the whole
// component: the panel renders the title, the description and the two answer
// buttons from props, and `children` is the panel's content. useCompoundShape
// tells the two apart.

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
  readonly modal: boolean;
  readonly dismissible: boolean;
  readonly initialFocus: "first" | "panel" | "none";
  readonly label: string | undefined;
  readonly labelling: PanelLabelling;
  readonly backdrop: SurfaceProps | undefined;
  readonly setBackdrop: (next: SurfaceProps | undefined) => void;
  readonly registerPart: () => () => void;
  readonly onSurfaceOpenChange: (next: boolean, details: PrimitiveDialogChangeDetails) => void;
  readonly onDismissAttempt: DialogProps["onDismissAttempt"];
  readonly setOpen: (
    next: boolean,
    reason?: "imperative" | "close-press",
    returnValue?: string,
  ) => void;
}
const AlertDialogContext = createContext<AlertDialogScope | null>(null);
const AlertDialogShortcutContext = createContext<string>("");

function useAlertDialogScope(part: string): AlertDialogScope {
  const ctx = useContext(AlertDialogContext);
  if (ctx === null) {
    throw new Error(`<${part}> must be rendered inside <AlertDialog>.`);
  }
  return ctx;
}

export function AlertDialogTrigger({
  children,
  className,
  style,
  shortcut,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  /** The shortcut an AlertDialogShortcut inside the trigger shows. */
  readonly shortcut?: string | undefined;
}): ReactElement {
  const ctx = useAlertDialogScope("AlertDialogTrigger");
  useCompoundPart(ctx.registerPart);
  const single =
    isValidElement(children) && children.type !== Fragment
      ? (children as ReactElement<Record<string, unknown>>)
      : undefined;
  const trigger = single
    ? cloneElement(single, {
        ...rest,
        "aria-haspopup": "dialog",
        "aria-expanded": ctx.open ? "true" : "false",
        onClick: (e: unknown) => {
          ctx.setOpen(!ctx.open);
          (single.props["onClick"] as ((ev: unknown) => void) | undefined)?.(e);
        },
      })
    : (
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
  if (shortcut === undefined) {
    return trigger;
  }
  return (
    <AlertDialogShortcutContext.Provider value={shortcut}>{trigger}</AlertDialogShortcutContext.Provider>
  );
}
AlertDialogTrigger.displayName = "AlertDialogTrigger";

/** The backdrop's className, style and data attributes, handed to the panel's backdrop. */
export function AlertDialogBackdrop(props: {
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}): ReactNode {
  const ctx = useAlertDialogScope("AlertDialogBackdrop");
  useCompoundPart(ctx.registerPart);
  useSurfaceRegistration(ctx.setBackdrop, props);
  return null;
}
AlertDialogBackdrop.displayName = "AlertDialogBackdrop";

export interface AlertDialogContentState<Payload = unknown> {
  readonly open: boolean;
  readonly payload: Payload | undefined;
}

/** The panel: mounts the dialog with the host's content inside it. */
export function AlertDialogContent<Payload = unknown>(props: {
  readonly children?: ReactNode | ((state: AlertDialogContentState<Payload>) => ReactNode);
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly label?: string | undefined;
  readonly [key: `data-${string}`]: string | number | boolean | undefined;
}): ReactNode {
  const ctx = useAlertDialogScope("AlertDialogContent");
  useCompoundPart(ctx.registerPart);
  const { children, className, style, label, ...rest } = props;
  const ids = ctx.labelling.ids;
  const name = label ?? ctx.label ?? (ids.title === null ? "Alert" : "");
  return (
    <DialogSurface
      alert
      composed
      options={{
        open: ctx.open,
        modal: ctx.modal,
        dismissible: ctx.dismissible,
        initialFocus: ctx.initialFocus,
        // The host's title names the panel; `name` only names an untitled one.
        label: "",
        id: "",
        description: "",
        onOpenChange: ctx.onSurfaceOpenChange,
        onDismissAttempt: ctx.onDismissAttempt,
      }}
      className={className}
      style={style}
      element={{
        ...pickDOMAttrs(rest),
        ...panelLabelAttrs(ids),
        ...(name === "" ? {} : { "aria-label": name }),
      }}
      backdropClassName={ctx.backdrop?.className}
      backdropStyle={ctx.backdrop?.style}
      backdropElement={ctx.backdrop?.attrs}
      children={
        typeof children === "function"
          ? children({ open: ctx.open, payload: undefined })
          : (children ?? null)
      }
    />
  );
}
AlertDialogContent.displayName = "AlertDialogContent";

/** A shortcut hint; inside a trigger with `shortcut`, it shows that shortcut. */
export function AlertDialogShortcut({
  children,
  ...rest
}: ComponentPropsWithoutRef<"kbd">): ReactElement {
  const shortcut = useContext(AlertDialogShortcutContext);
  return (
    <kbd aria-hidden="true" data-slot="alert-dialog-shortcut" {...rest}>
      {children ?? shortcut}
    </kbd>
  );
}
AlertDialogShortcut.displayName = "AlertDialogShortcut";

export function AlertDialogTitle({ children, ...rest }: ComponentPropsWithoutRef<"h2">): ReactElement {
  const ctx = useContext(AlertDialogContext);
  const id = rest.id ?? ctx?.titleId;
  usePanelLabel(ctx?.labelling, "title", id);
  return (
    <h2 {...rest} id={id} data-part="title">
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
  const id = rest.id ?? ctx?.descriptionId;
  usePanelLabel(ctx?.labelling, "description", id);
  return (
    <p {...rest} id={id} data-part="description">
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
export function AlertDialog(props: AlertDialogProps): ReactNode {
  const {
    open: controlledOpen,
    defaultOpen = false,
    modal = true,
    dismissible = false,
    initialFocus = "first",
    label,
    id = "",
    description = "",
    onOpenChange,
    onDismissAttempt,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    onConfirm,
    onCancel,
    controller,
    children,
    render,
    className,
    style,
    ref,
    ...element
  } = props;
  const shape = useCompoundShape(children);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const open = controlledOpen ?? uncontrolledOpen;
  const titleId = "ui-alert-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-alert-desc-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const labelling = usePanelLabelling();
  const [backdrop, setBackdrop] = useRegisteredSurface();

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
  const onSurfaceOpenChange = (next: boolean, details: PrimitiveDialogChangeDetails): void => {
    if (controlledOpen === undefined && !details.canceled) setUncontrolledOpen(next);
    onOpenChange?.(next, details);
  };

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

  const focus = initialFocus === "panel" || initialFocus === "none" ? initialFocus : "first";
  return (
    <AlertDialogContext.Provider
      value={{
        open,
        titleId,
        descriptionId,
        modal,
        dismissible,
        initialFocus: focus,
        label,
        labelling,
        backdrop,
        setBackdrop,
        registerPart: shape.register,
        onSurfaceOpenChange,
        onDismissAttempt,
        setOpen,
      }}
    >
      {shape.compound ? (
        (children as ReactNode)
      ) : (
        <DialogSurface
          alert
          options={{
            open,
            modal,
            dismissible,
            initialFocus: focus,
            label: label ?? "Alert",
            id,
            description,
            onOpenChange: onSurfaceOpenChange,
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
      )}
    </AlertDialogContext.Provider>
  );
}

AlertDialog.displayName = "alert-dialog";
