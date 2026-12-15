/**
 * @stable
 */
import {
  Fragment,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { ComponentPropsWithoutRef, CSSProperties, ReactElement, ReactNode } from "react";
import { createDetails } from "@bevelo/core";
import { alertDialogPrimitive } from "@bevelo/core/primitives/dialog";
import type { PrimitiveDialogChangeDetails } from "@bevelo/core/primitives/dialog";
import { DialogSurfaceBase } from "./dialog-view";
import type { DialogProps } from "./dialog-surface";
import {
  commitControllerChange,
  createOverlayController,
  panelLabelAttrs,
  pickDOMAttrs,
  requireScope,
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
import { useShortcut, useShortcutHint } from "./shortcuts";

// An alert dialog: the same panel as dialog, but a decision the user must
// answer. It is a thin configuration of the shared surface — the family's open
// graph, layer, focus and dismissal policy come from `primitives/dialog.ts`.
//
// Two behaviours differ, and both are deliberate:
//
// - An outside press never closes it, so the panel does not disappear by an
//   accidental click. Escape still closes it, as a cancellation.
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
  readonly request: (next: boolean, details: AlertDialogChangeDetails) => void;
  /** The close part whose action is running, by its key. */
  readonly pending: string | null;
  readonly setPending: (key: string | null) => void;
  /** Counts opens, so an action that outlives the open it started in changes nothing. */
  readonly session: () => number;
}
const AlertDialogContext = /* @__PURE__ */ createContext<AlertDialogScope | null>(null);
const AlertDialogShortcutContext = /* @__PURE__ */ createContext<string>("");

// What a running action still lets close the dialog.
const CLOSES_WHILE_PENDING: readonly string[] = ["imperative", "action", "parent-close"];

function useAlertDialogScope(part: string): AlertDialogScope {
  return requireScope(useContext(AlertDialogContext), part, "AlertDialog");
}

export function AlertDialogTrigger({
  children,
  className,
  style,
  shortcut,
  onClick,
  ...rest
}: Omit<ComponentPropsWithoutRef<"button">, "type"> & {
  /** A keyboard shortcut that presses the trigger, like "mod+d"; an AlertDialogShortcut inside shows it. */
  readonly shortcut?: string | undefined;
}): ReactElement {
  const ctx = useAlertDialogScope("AlertDialogTrigger");
  useCompoundPart(ctx.registerPart);
  const element = useRef<HTMLElement | null>(null);
  const latest = useRef(ctx);
  latest.current = ctx;
  const press = (reason: "trigger-press" | "shortcut", event: Event): void => {
    const current = latest.current;
    current.request(!current.open, createDetails({ reason, event }));
  };
  useShortcut(shortcut, (event) => press("shortcut", event), { layer: element });
  const hint = useShortcutHint(shortcut);
  // An alert dialog is modal: its trigger is inert while it is open, so it
  // reports what it opens and no expanded state.
  const triggerAttrs = {
    "data-slot": "alert-dialog-trigger",
    "aria-haspopup": "dialog",
    ...(hint.ariaKeyshortcuts === "" ? {} : { "aria-keyshortcuts": hint.ariaKeyshortcuts }),
  } as const;
  const single =
    isValidElement(children) && children.type !== Fragment
      ? (children as ReactElement<Record<string, unknown>>)
      : undefined;
  const setRef = (node: HTMLElement | null): void => {
    element.current = node;
  };
  const trigger = single
    ? cloneElement(single, {
        ...rest,
        ...triggerAttrs,
        ref: setRef,
        onClick: (e: React.MouseEvent<HTMLElement>) => {
          press("trigger-press", e.nativeEvent);
          (single.props["onClick"] as ((ev: unknown) => void) | undefined)?.(e);
        },
      })
    : (
        <button
          {...rest}
          {...triggerAttrs}
          ref={setRef}
          type="button"
          className={className}
          style={style}
          onClick={(e) => {
            press("trigger-press", e.nativeEvent);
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
    <DialogSurfaceBase
      primitive={alertDialogPrimitive}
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
        ...(ctx.pending === null ? {} : { "aria-busy": "true" }),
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
  const { text } = useShortcutHint(shortcut);
  return (
    <kbd aria-hidden="true" data-slot="alert-dialog-shortcut" {...rest}>
      {children ?? text}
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

/**
 * A button that answers the alert dialog and closes it. An `action` runs first:
 * a Promise it returns keeps the dialog open, with this button pending and every
 * other way out refused, until it settles. Success closes with reason "action";
 * a failure keeps the dialog open and is handed to `render` as `error`.
 */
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
  const key = useId();
  const [error, setError] = useState<unknown>(undefined);
  const pending = ctx?.pending === key;
  const blocked = ctx !== null && ctx.pending !== null && !pending;

  const handlePress = (e: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(e);
    if (ctx === null || ctx.pending !== null || !ctx.open) {
      return;
    }
    const event = e.nativeEvent;
    if (!action) {
      ctx.request(false, Object.assign(createDetails({ reason: "close-press", event }), { returnValue: value }));
      return;
    }
    setError(undefined);
    const started = ctx.session();
    let settled = false;
    const finish = (failure: { error: unknown } | undefined): void => {
      settled = true;
      const current = latest.current;
      if (current === null || current.session() !== started) return;
      current.setPending(null);
      if (failure !== undefined) {
        setError(failure.error);
        return;
      }
      current.request(false, Object.assign(createDetails({ reason: "action" }), { returnValue: value }));
    };
    let result: void | Promise<void>;
    try {
      result = action();
    } catch (thrown) {
      finish({ error: thrown });
      return;
    }
    if (result === undefined || typeof (result as Promise<void>).then !== "function") {
      ctx.request(false, Object.assign(createDetails({ reason: "action", event }), { returnValue: value }));
      return;
    }
    if (!settled) ctx.setPending(key);
    result.then(
      () => finish(undefined),
      (thrown: unknown) => finish({ error: thrown }),
    );
  };
  const latest = useRef(ctx);
  latest.current = ctx;

  const stateAttrs = {
    ...(pending ? { "data-pending": "", "aria-busy": "true" as const } : {}),
    // Every close refuses presses while one is pending; not the native
    // attribute, which would drop focus.
    ...(ctx?.pending != null ? { "aria-disabled": "true" as const } : {}),
    ...(blocked ? { "data-disabled": "" } : {}),
  };
  const confirmAttrs = value === "confirm" ? { "data-agent-confirm": "" } : {};

  if (render) {
    return (
      <>
        {render(
          {
            ...confirmAttrs,
            ...rest,
            ...stateAttrs,
            type: "button",
            ...(value !== undefined ? { value } : {}),
            onClick: handlePress,
          },
          { pending, error },
        )}
      </>
    );
  }

  return (
    <button {...confirmAttrs} {...rest} {...stateAttrs} type="button" data-part="close" onClick={handlePress}>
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

/**
 * Creates a queued confirm helper with a `.controller` attached to `<AlertDialog>`.
 * With your own alert dialog, the answer is true when the close part with
 * `value="confirm"` closed it, and false for any other close.
 */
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
    return controller
      .open(payload === undefined ? undefined : { payload })
      .then(({ returnValue }) => returnValue === "confirm");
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
    dismissible = true,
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
  const [pending, setPending] = useState<string | null>(null);
  const session = useRef(0);
  const titleId = "ui-alert-title-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const descriptionId = "ui-alert-desc-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const labelling = usePanelLabelling();
  const [backdrop, setBackdrop] = useRegisteredSurface();

  const request = (next: boolean, details: AlertDialogChangeDetails): void => {
    // A running action refuses every close but the controller's, its own and a parent's.
    if (!next && pendingRef.current !== null && !CLOSES_WHILE_PENDING.includes(details.reason)) {
      details.cancel();
      return;
    }
    onOpenChange?.(next, details);
    if (details.canceled) return;
    if (!next) {
      session.current += 1;
      setPending(null);
    }
    if (controlledOpen === undefined) setUncontrolledOpen(next);
    controller?._setState({ open: next, payload: undefined, anchor: null });
    if (!next) controller?._resolve(details.reason, details.returnValue, details.source);
  };
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const latest = useRef({ open, request });
  latest.current = { open, request };
  useEffect(() => {
    if (!controller) return;
    return controller._attach({
      open: () => commitControllerChange(() => latest.current.request(true, createDetails({ reason: "imperative" }))),
      close: (returnValue, reason = "imperative") =>
        commitControllerChange(() =>
          latest.current.request(
            false,
            Object.assign(
              createDetails({ reason: reason as AlertDialogChangeDetails["reason"] }),
              returnValue === undefined ? {} : { returnValue: returnValue as string },
            ),
          ),
        ),
      toggle: (_options, details) =>
        commitControllerChange(() =>
          latest.current.request(
            !latest.current.open,
            createDetails({
              reason: (details?.reason ?? "imperative") as AlertDialogChangeDetails["reason"],
              event: details?.event,
            }),
          ),
        ),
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
        onSurfaceOpenChange: request,
        onDismissAttempt,
        request,
        pending,
        setPending,
        session: () => session.current,
      }}
    >
      {shape.compound ? (
        (children as ReactNode)
      ) : (
        <DialogSurfaceBase
          primitive={alertDialogPrimitive}
          alert
          options={{
            open,
            modal,
            dismissible,
            initialFocus: focus,
            label: label ?? "Alert",
            id,
            description,
            onOpenChange: request,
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

// The compatibility names for this entry.
export * from "./compat/alert-dialog";
