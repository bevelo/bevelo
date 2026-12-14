/**
 * Internal: not exported from any public subpath.
 */
import { createElement, Fragment, useLayoutEffect, useRef } from "react";
import type { Context, CSSProperties, ReactNode, Ref } from "react";
import { STARTING_STYLE_ATTRIBUTE } from "@bevelo/core";
import type { Child, PrimitiveFactory, PrimitiveInput, PrimitiveOptions } from "@bevelo/core";
import { alertDialogPrimitive, dialogPrimitive } from "@bevelo/core/primitives/dialog";
import type {
  PrimitiveDialogApi,
  PrimitiveDialogChangeDetails,
  PrimitiveDialogDismissAttemptDetails,
  PrimitiveDialogInitialFocus,
  PrimitiveDialogOptions,
  PrimitiveDialogPartState,
  PrimitiveDialogState,
} from "@bevelo/core/primitives/dialog";
import { toChildren } from "./children";
import { definedProps } from "./compound-helpers";
import { descriptionNodes } from "./describe";
import { usePart, usePrimitive } from "./headless";
import type { HeadlessHandle } from "./headless";
import { renderElement, type PartElementProps, type RenderProp } from "./primitive";

/** The panel's part state, as a render function sees it. */
export type DialogRenderState = PrimitiveDialogPartState;

export interface DialogSurfaceOptions {
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  modal: boolean;
  dismissible: boolean;
  closeOnOutsidePress?: boolean | undefined;
  initialFocus: PrimitiveDialogInitialFocus;
  inline?: boolean | undefined;
  persistentElements?: (() => readonly (HTMLElement | null | undefined)[]) | undefined;
  trigger?: (() => HTMLElement | null | undefined) | undefined;
  label: string;
  id: string;
  description: string;
  onOpenChange?: ((open: boolean, details: PrimitiveDialogChangeDetails) => void) | undefined;
  onDismissAttempt?: ((details: PrimitiveDialogDismissAttemptDetails) => void) | undefined;
  confirmLabel?: string | undefined;
  cancelLabel?: string | undefined;
  onConfirm?: (() => void) | undefined;
  onCancel?: (() => void) | undefined;
}

export interface DialogSurfaceProps {
  readonly alert: boolean;
  readonly options: DialogSurfaceOptions;
  readonly children?: ReactNode | readonly Child[] | undefined;
  readonly element?: Record<string, unknown> | undefined;
  readonly className?: string | undefined;
  readonly style?: CSSProperties | undefined;
  readonly backdropClassName?: string | undefined;
  readonly backdropStyle?: CSSProperties | undefined;
  readonly backdropElement?: Record<string, unknown> | undefined;
  readonly backdropRender?: RenderProp<PartElementProps<PrimitiveDialogState>, PrimitiveDialogState> | undefined;
  readonly render?: RenderProp<PartElementProps<DialogRenderState>, DialogRenderState> | undefined;
  readonly ref?: Ref<HTMLElement> | undefined;
  /** The host places its own title, description and actions in the content. */
  readonly composed?: boolean | undefined;
  /** Rendered last inside the panel, after every part of the content. */
  readonly after?: ReactNode | undefined;
}

export type DialogPrimitiveHandle = HeadlessHandle<
  PrimitiveDialogOptions,
  PrimitiveDialogState,
  PrimitiveDialogApi
>;

export interface DialogSurfaceViewProps extends DialogSurfaceProps {
  readonly handle: DialogPrimitiveHandle;
}

export function dialogSurfaceOptionsFromRecord(
  source: Record<string, unknown>,
  alert: boolean,
): DialogSurfaceOptions {
  const initialFocus = source["initialFocus"];
  return {
    open: source["open"] as boolean | undefined,
    defaultOpen: source["defaultOpen"] as boolean | undefined,
    modal: source["modal"] !== false,
    dismissible: source["dismissible"] !== false,
    closeOnOutsidePress: source["closeOnOutsidePress"] as boolean | undefined,
    initialFocus:
      initialFocus === "panel" || initialFocus === "none" ? initialFocus : "first",
    label: typeof source["label"] === "string" ? source["label"] : alert ? "Alert" : "Dialog",
    id: typeof source["id"] === "string" ? source["id"] : "",
    description: typeof source["description"] === "string" ? source["description"] : "",
    onOpenChange: source["onOpenChange"] as DialogSurfaceOptions["onOpenChange"],
    onDismissAttempt: source["onDismissAttempt"] as DialogSurfaceOptions["onDismissAttempt"],
    confirmLabel: source["confirmLabel"] as string | undefined,
    cancelLabel: source["cancelLabel"] as string | undefined,
    onConfirm: source["onConfirm"] as (() => void) | undefined,
    onCancel: source["onCancel"] as (() => void) | undefined,
  };
}

function isDescriptionContent(node: unknown): boolean {
  if (node === null || node === undefined || typeof node === "boolean") {
    return true;
  }
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") {
    return true;
  }
  if (Array.isArray(node)) {
    return (node as readonly unknown[]).every(isDescriptionContent);
  }
  return typeof node === "object" && "tag" in (node as Record<string, unknown>);
}

export interface DialogSurfaceBaseProps extends DialogSurfaceProps {
  readonly primitive: typeof dialogPrimitive;
}

export function DialogSurfaceBase(props: DialogSurfaceBaseProps): ReactNode {
  const options = props.options;
  const handle = usePrimitive(props.primitive, definedProps({
    open: options.open,
    defaultOpen: options.defaultOpen,
    modal: options.modal,
    dismissible: options.dismissible,
    closeOnOutsidePress: options.closeOnOutsidePress,
    initialFocus: options.initialFocus,
    inline: options.inline,
    persistentElements: options.persistentElements,
    trigger: options.trigger,
    label: options.label,
    id: options.id,
    description: options.description,
    onOpenChange: options.onOpenChange,
    onDismissAttempt: options.onDismissAttempt,
    confirmLabel: options.confirmLabel,
    cancelLabel: options.cancelLabel,
    onConfirm: options.onConfirm,
    onCancel: options.onCancel,
  }) as Partial<PrimitiveDialogOptions>);
  return createElement(DialogSurfaceView, { ...props, handle });
}

export function DialogSurface(props: DialogSurfaceProps): ReactNode {
  return createElement(DialogSurfaceBase, {
    ...props,
    primitive: props.alert ? alertDialogPrimitive : dialogPrimitive,
  });
}

export function DialogSurfaceView(props: DialogSurfaceViewProps): ReactNode {
  const {
    alert,
    options,
    children,
    element = {},
    className,
    style,
    backdropClassName,
    backdropStyle,
    backdropElement = {},
    backdropRender,
    render,
    ref,
    composed = false,
    after = null,
  } = props;
  const portal = options.inline !== true;
  const handle = props.handle;

  // A closed panel and its backdrop leave the page once their exit settles, so
  // each is removed still carrying its exit attributes. Each mounts with its
  // starting style, so the entry transitions from it rather than from the
  // style the element first rendered with.
  const current = handle.instance.get();
  const showing = current.open || current.panelPhase === "exiting";
  const backdropShowing = current.open || current.backdropPhase === "exiting";
  const mounted = useRef({ panel: false, backdrop: false });
  useLayoutEffect(() => {
    mounted.current = { panel: showing, backdrop: backdropShowing };
  });
  const panelStarting = showing && !mounted.current.panel ? { [STARTING_STYLE_ATTRIBUTE]: "" } : {};
  const backdropStarting =
    backdropShowing && !mounted.current.backdrop ? { [STARTING_STYLE_ATTRIBUTE]: "" } : {};

  const descriptionList = isDescriptionContent(children) ? toChildren(children) : undefined;
  const hostContent = descriptionList === undefined ? (children as ReactNode) : undefined;
  const descriptionContent =
    descriptionList !== undefined && descriptionList.length > 0
      ? descriptionNodes(descriptionList)
      : null;

  const content = usePart(handle, "content", { children: hostContent });
  const panel = usePart(handle, "panel");
  const title = usePart(handle, "title", { children: options.label });
  const description = usePart(handle, "description", {
    children: options.description,
  });
  const cancel = usePart(handle, "cancel", {
    children: options.cancelLabel ?? "Cancel",
  });
  const confirm = usePart(handle, "confirm", {
    children: options.confirmLabel ?? "Confirm",
  });
  const actions = usePart(handle, "actions", {
    children: createElement(Fragment, null, cancel, confirm),
  });
  const backdrop = usePart(
    handle,
    "backdrop",
    {
      ...backdropElement,
      ...backdropStarting,
      ...(backdropClassName === undefined ? {} : { className: backdropClassName }),
      ...(backdropStyle === undefined ? {} : { style: backdropStyle }),
    },
    backdropRender,
    { portal },
  );

  const body = composed
    ? createElement(Fragment, null, content, panel, descriptionContent, after)
    : createElement(
        Fragment,
        null,
        content,
        panel,
        title,
        description,
        descriptionContent,
        alert ? actions : null,
        after,
      );

  const root = usePart(
    handle,
    "root",
    {
      ...element,
      ...panelStarting,
      ...(className === undefined ? {} : { className }),
      ...(style === undefined ? {} : { style }),
      ...(ref === undefined ? {} : { ref }),
      children: body,
    },
    render,
    { portal },
  );

  return createElement(Fragment, null, backdropShowing ? backdrop : null, showing ? root : null);
}

/** Shared root part renderer for `DialogRootPart` and `AlertDialogRootPart`. */
export function renderDialogRootPart<Options extends PrimitiveOptions>(
  context: Context<HeadlessHandle<Options, PrimitiveDialogState, PrimitiveDialogApi> | null>,
  primitive: PrimitiveFactory<Options, PrimitiveDialogState, PrimitiveDialogApi>,
  optionNames: ReadonlySet<string>,
  alert: boolean,
  props: Record<string, unknown>,
): ReactNode {
  const { children, render, handle: _handle, ...rest } = props as {
    children?: ReactNode | ((state: Record<string, unknown>) => ReactNode);
    render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
    handle?: unknown;
  };
  const options: Record<string, unknown> = {};
  const element: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rest)) {
    if (optionNames.has(key)) {
      options[key] = value;
    } else {
      element[key] = value;
    }
  }
  const handle = usePrimitive(primitive, options as PrimitiveInput<Options>);
  const panel = createElement(DialogSurfaceView, {
    alert,
    handle: handle,
    options: dialogSurfaceOptionsFromRecord(options, alert),
    children:
      typeof children === "function" ? children(handle.state as Record<string, unknown>) : children,
    element,
    render: render,
    composed: true,
  });
  return createElement(
    context.Provider,
    { value: handle },
    panel,
  );
}

/** Shared part renderer for `Dialog*Part` and `AlertDialog*Part` slots. */
export function renderDialogPart(
  handle: DialogPrimitiveHandle,
  partName: string,
  fallbackTag: string,
  props: Record<string, unknown>,
  fallbackContentKey?: "label" | "text",
): ReactNode {
  const { children, render, ...rest } = props as {
    children?: ReactNode;
    render?: RenderProp<Record<string, unknown>, Record<string, unknown>>;
  };
  let content = children;
  if (content === undefined && fallbackContentKey !== undefined) {
    const view = handle.instance.part(partName);
    content = (view?.state as Record<string, unknown> | undefined)?.[fallbackContentKey] as ReactNode;
  }
  const merged = { ...rest, children: content };
  const part = usePart(handle, partName, merged, render);
  if (part !== null && part !== undefined) {
    return part;
  }
  return renderElement(fallbackTag, merged, render, handle.state);
}
