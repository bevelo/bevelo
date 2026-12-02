// The Vue adapter for `Toast` on the headless path: the primitive owns the
// timer machine and the pause/resume; the entry/exit watchers run on the
// elements themselves (`beginEnter`/`whenSettled`); Vue owns the region.
// The exit is settled by the DOM, not by the primitive.
//
// Two ways to drive it:
//
// - **Messages.** `<Toast :messages @dismiss>`: the host owns the list and
//   removes what `dismiss` reports.
// - **A toaster.** `const toaster = createToaster()` is a store the app calls
//   (`toaster.success("Saved")`, `toaster.promise(task, …)`) and
//   `<ToastRegion :toaster>` renders. The region's default slot, when given,
//   renders each message's markup itself with `ToastTitle`, `ToastDescription`,
//   `ToastAction` and `ToastClose`, which read the message they sit in.
//
// The `content` slot replaces a message's title and description in the
// built-in markup, `action` its action label and `closeIcon` the close glyph.
//
// @stable — follows semver.

import {
  defineComponent,
  h,
  Fragment,
  inject,
  onBeforeUnmount,
  provide,
  shallowRef,
} from "vue";
import type { Component, InjectionKey, PropType, SlotsType, VNodeChild } from "vue";
import { toastPrimitive, toastStatusGlyph } from "@bevelo/core/primitives/toast";
import type { PrimitiveToastApi, PrimitiveToastItem } from "@bevelo/core/primitives/toast";
import type { ToastMessage, ToastPosition, ToastStatus } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { descriptionNode } from "./describe";
import { vueOptions } from "./options";
import * as Parts from "./toast-parts";

const schema = vueOptions(toastPrimitive);

const NO_MESSAGES: readonly ToastMessage[] = [];

/** A host's handle on a mounted `Toast`: `api` is set while it is mounted. */
export interface ToastController {
  api?: PrimitiveToastApi;
}

/** A controller to pass as `Toast`'s `controller` prop. */
export function createToastController(): ToastController {
  return {};
}

/** What the `content` and `action` slots receive. */
export interface ToastSlotProps {
  readonly message: ToastMessage;
  readonly index: number;
  readonly dismiss: () => void;
}

export const Toast = defineComponent({
  name: "Toast",
  inheritAttrs: false,
  props: {
    ...schema.props,
    messages: { type: Array as PropType<readonly ToastMessage[]>, required: false },
    label: { type: String, default: "Notifications" },
    dismissLabel: { type: String, default: "Dismiss" },
    position: { type: String as PropType<ToastPosition>, default: "bottom-right" },
    controller: { type: Object as PropType<ToastController>, required: false },
  },
  emits: schema.emits,
  slots: Object as SlotsType<{
    content?: (props: ToastSlotProps) => VNodeChild;
    action?: (props: ToastSlotProps) => VNodeChild;
    closeIcon?: () => VNodeChild;
  }>,
  setup(props, { attrs, slots, expose }) {
    const handle = usePrimitive(
      toastPrimitive,
      schema.bind(props, () => ({ messages: props.messages ?? NO_MESSAGES })),
    );
    const api = handle.api;
    if (props.controller !== undefined) props.controller.api = api;
    onBeforeUnmount(() => {
      if (props.controller?.api === api) delete props.controller.api;
    });
    expose({ api });

    return () => {
      void handle.revision.value;
      const items = (handle.state as { items?: readonly PrimitiveToastItem[] }).items ?? [];
      const rendered = items.map((item, index) => {
        const address = { index };
        const scope: ToastSlotProps = { message: item.message, index, dismiss: () => api.dismiss(item.id) };
        const icon = renderPart(handle, "icon", { key: `${item.id}-icon` }, [
          descriptionNode(toastStatusGlyph(item.status), 0),
        ], address);
        const body =
          slots.content !== undefined
            ? [h(Fragment, { key: `${item.id}-content` }, [icon, slots.content(scope)])]
            : [
                renderPart(handle, "title", { key: `${item.id}-title` }, [
                  h(Fragment, null, [icon, item.message.title]),
                ], address),
                renderPart(handle, "description", { key: `${item.id}-desc` }, item.message.description, address),
              ];
        const ringFill = renderPart(handle, "timer-ring-fill", {
          key: `${item.id}-ringfill`,
          cx: "8",
          cy: "8",
          r: "7",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "2",
          strokeLinecap: "round",
          pathLength: "100",
        }, undefined, address);
        const ring = renderPart(handle, "timer-ring", { key: `${item.id}-ring` }, [
          h("svg", { viewBox: "0 0 16 16", width: "16", height: "16", focusable: "false" }, [
            h("circle", {
              cx: "8",
              cy: "8",
              r: "7",
              fill: "none",
              stroke: "currentColor",
              strokeWidth: "2",
              opacity: "0.25",
            }),
            ringFill,
          ]),
        ], address);
        const action = renderPart(
          handle,
          "action",
          { key: `${item.id}-action` },
          slots.action?.(scope) ?? item.message.action?.label,
          address,
        );
        const actions = renderPart(handle, "actions", { key: `${item.id}-actions` }, [
          h(Fragment, null, [ring, action]),
        ], address);
        const progressFill = renderPart(handle, "progress-fill", { key: `${item.id}-pf` }, undefined, address);
        const progress = renderPart(handle, "progress", { key: `${item.id}-progress` }, [progressFill], address);
        const footer = renderPart(handle, "footer", { key: `${item.id}-footer` }, [
          h(Fragment, null, [actions, progress]),
        ], address);
        const close = renderPart(handle, "close", { key: `${item.id}-close` }, slots.closeIcon?.() ?? "×", address);
        return renderPart(handle, "toast", { key: item.id }, [h(Fragment, null, [...body, footer, close])], address);
      });
      return renderPart(handle, "root", { ...attrs }, rendered, { portal: true });
    };
  },
});

/** Props for `Toast`. */
export type ToastProps = InstanceType<typeof Toast>["$props"];

/** Status a toaster message can carry; `loading` shows as `info` until it settles. */
export type ToasterStatus = ToastStatus | "loading";

/** One message as a toaster holds it, with what the region's slot renders. */
export interface ToasterItemState {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly status?: ToasterStatus | undefined;
  readonly data?: unknown;
  readonly action?: { readonly label: string; readonly onAction?: () => unknown } | undefined;
  readonly index: number;
}

/** What `toaster(…)` and its status shorthands accept. */
export interface ToastInput {
  readonly id?: string | undefined;
  readonly title: string;
  readonly description?: string | undefined;
  readonly status?: ToasterStatus | undefined;
  /** Auto-dismiss after this many ms; absent or non-positive stays. */
  readonly duration?: number | undefined;
  readonly data?: unknown;
  readonly action?: { readonly label: string; readonly onAction?: () => unknown } | undefined;
  /** Reported once when the message leaves, with why. */
  readonly onDismiss?: ((details: { readonly reason: string }) => void) | undefined;
}

export interface ToasterOptions {
  /** How many messages show at once; the oldest leaves first. Defaults to 5. */
  readonly max?: number | undefined;
  /** The duration a message without its own gets. */
  readonly duration?: number | undefined;
}

type Shorthand = (input: string | ToastInput, options?: Omit<ToastInput, "title" | "status">) => string;

/** An imperative message store: call it to show a message, render it with `ToastRegion`. */
export interface Toaster {
  (input: string | ToastInput, options?: Omit<ToastInput, "title">): string;
  subscribe(listener: () => void): () => void;
  /** The messages in render order, as `Toast` takes them. */
  messages(): readonly ToastMessage[];
  /** The same messages with the data and action callbacks a slot renders. */
  items(): readonly ToasterItemState[];
  success: Shorthand;
  info: Shorthand;
  warning: Shorthand;
  error: Shorthand;
  loading: Shorthand;
  /** A loading message that becomes success or error when the task settles. */
  promise<T>(
    task: Promise<T> | (() => Promise<T>),
    messages: {
      readonly loading: string | ToastInput;
      readonly success: string | ToastInput | ((value: T) => string | ToastInput);
      readonly error: string | ToastInput | ((error: unknown) => string | ToastInput);
    },
  ): Promise<T>;
  update(id: string, input: Partial<ToastInput>): boolean;
  /** Removes one message, or every message without an id. */
  dismiss(id?: string, reason?: string): void;
  /** Runs a message's action callback. */
  action(id: string): void;
}

function normalize(input: string | ToastInput, options?: Partial<ToastInput>, status?: ToasterStatus): ToastInput {
  const base: ToastInput = typeof input === "string" ? { ...options, title: input } : { ...input, ...options };
  return status === undefined ? base : { ...base, status };
}

/** Creates a message store for `ToastRegion`. */
export function createToaster(options: ToasterOptions = {}): Toaster {
  const max = options.max ?? 5;
  let seq = 0;
  let inputs: ToastInput[] = [];
  let messages: readonly ToastMessage[] = [];
  let items: readonly ToasterItemState[] = [];
  const listeners = new Set<() => void>();

  const commit = (): void => {
    inputs = inputs.slice(-max);
    messages = inputs.map((input) => {
      const duration = input.status === "loading" ? undefined : (input.duration ?? options.duration);
      const status: ToastStatus | undefined = input.status === "loading" ? "info" : input.status;
      return {
        id: input.id!,
        title: input.title,
        ...(input.description === undefined ? {} : { description: input.description }),
        ...(status === undefined ? {} : { status }),
        ...(duration === undefined ? {} : { duration }),
        ...(input.action === undefined ? {} : { action: { label: input.action.label } }),
      };
    });
    items = inputs.map((input, index) => ({
      id: input.id!,
      title: input.title,
      description: input.description,
      status: input.status,
      data: input.data,
      action: input.action,
      index,
    }));
    for (const listener of [...listeners]) listener();
  };

  const push = (input: ToastInput): string => {
    const id = input.id ?? `toast-${++seq}`;
    inputs = [...inputs.filter((entry) => entry.id !== id), { ...input, id }];
    commit();
    return id;
  };

  const update: Toaster["update"] = (id, patch) => {
    const index = inputs.findIndex((entry) => entry.id === id);
    if (index === -1) return false;
    inputs = inputs.map((entry, at) => (at === index ? { ...entry, ...patch, id } : entry));
    commit();
    return true;
  };

  const dismiss: Toaster["dismiss"] = (id, reason = "dismiss") => {
    const leaving = id === undefined ? inputs : inputs.filter((entry) => entry.id === id);
    if (leaving.length === 0) return;
    inputs = id === undefined ? [] : inputs.filter((entry) => entry.id !== id);
    commit();
    for (const entry of leaving) entry.onDismiss?.({ reason });
  };

  const toaster = ((input: string | ToastInput, extra?: Omit<ToastInput, "title">) =>
    push(normalize(input, extra))) as Toaster;
  const shorthand =
    (status: ToasterStatus): Shorthand =>
    (input, extra) =>
      push(normalize(input, extra, status));
  toaster.subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  toaster.messages = () => messages;
  toaster.items = () => items;
  toaster.success = shorthand("success");
  toaster.info = shorthand("info");
  toaster.warning = shorthand("warning");
  toaster.error = shorthand("error");
  toaster.loading = shorthand("loading");
  toaster.promise = (task, outcome) => {
    const id = toaster.loading(outcome.loading);
    const settle = (next: string | ToastInput, status: ToasterStatus): void => {
      update(id, { ...(typeof next === "string" ? { title: next } : next), status });
    };
    return (typeof task === "function" ? task() : task).then(
      (value) => {
        settle(typeof outcome.success === "function" ? outcome.success(value) : outcome.success, "success");
        return value;
      },
      (error: unknown) => {
        settle(typeof outcome.error === "function" ? outcome.error(error) : outcome.error, "error");
        throw error;
      },
    );
  };
  toaster.update = update;
  toaster.dismiss = dismiss;
  toaster.action = (id) => {
    inputs.find((entry) => entry.id === id)?.action?.onAction?.();
  };
  return toaster;
}

interface ItemScope {
  readonly item: ToasterItemState;
  readonly toaster: Toaster;
}

const ITEM_SCOPE: InjectionKey<ItemScope> = Symbol("toast-item");

/** Provides one message's scope to the parts its slot renders. */
const ToastItemScope = defineComponent({
  name: "ToastItemScope",
  props: {
    item: { type: Object as PropType<ToasterItemState>, required: true },
    toaster: { type: Function as unknown as PropType<Toaster>, required: true },
  },
  setup(props, { slots }) {
    provide(ITEM_SCOPE, {
      get item() {
        return props.item;
      },
      get toaster() {
        return props.toaster;
      },
    });
    return () => slots["default"]?.();
  },
});

function regionPosition(
  position: ToastPosition | undefined,
  side: "top" | "bottom" | "left" | "right" | undefined,
  align: "start" | "center" | "end" | undefined,
): ToastPosition {
  if (position !== undefined) return position;
  if (side === "top" || side === "bottom") {
    return `${side}-${align === "start" ? "left" : align === "end" ? "right" : "center"}`;
  }
  if (side === "left" || side === "right") return `bottom-${side}`;
  return "bottom-right";
}

/**
 * Renders a toaster. Without a default slot it is a `Toast` fed by the
 * toaster; with one, the slot renders each message (`{ item }`) inside the
 * region and the `Toast*` parts read that message.
 */
export const ToastRegion = defineComponent({
  name: "ToastRegion",
  inheritAttrs: false,
  props: {
    ...schema.props,
    toaster: { type: Function as unknown as PropType<Toaster>, required: true },
    label: { type: String, default: "Notifications" },
    dismissLabel: { type: String, default: "Dismiss" },
    position: { type: String as PropType<ToastPosition>, required: false },
    /** With `align`, an alternative to `position`. */
    side: { type: String as PropType<"top" | "bottom" | "left" | "right">, required: false },
    align: { type: String as PropType<"start" | "center" | "end">, required: false },
    /** How many of the newest messages a slot-rendered region shows. */
    maxVisible: { type: Number, required: false },
    controller: { type: Object as PropType<ToastController>, required: false },
  },
  emits: schema.emits,
  slots: Object as SlotsType<{
    default?: (props: { readonly item: ToasterItemState }) => VNodeChild;
    content?: (props: ToastSlotProps) => VNodeChild;
    action?: (props: ToastSlotProps) => VNodeChild;
    closeIcon?: () => VNodeChild;
  }>,
  setup(props, { attrs, slots, emit }) {
    const messages = shallowRef(props.toaster.messages());
    const items = shallowRef(props.toaster.items());
    const unsubscribe = props.toaster.subscribe(() => {
      messages.value = props.toaster.messages();
      items.value = props.toaster.items();
    });
    onBeforeUnmount(unsubscribe);

    return () => {
      const position = regionPosition(props.position, props.side, props.align);
      const itemSlot = slots.default;
      if (itemSlot !== undefined) {
        const visible =
          props.maxVisible !== undefined && props.maxVisible > 0 ? items.value.slice(-props.maxVisible) : items.value;
        if (visible.length === 0) return null;
        return h(
          "div",
          {
            role: "region",
            "aria-label": props.label,
            "data-slot": "toast-region",
            "data-part": "root",
            "data-position": position,
            ...attrs,
          },
          visible.map((item) =>
            h(ToastItemScope, { key: item.id, item, toaster: props.toaster }, () => itemSlot({ item })),
          ),
        );
      }
      const { toaster: _toaster, side: _side, align: _align, maxVisible: _max, ...rest } = props;
      const forwarded: Record<string, unknown> = {
        ...rest,
        ...attrs,
        position,
        messages: messages.value,
        onDismiss: (id: string) => {
          props.toaster.dismiss(id, "close-press");
          emit("dismiss", id);
        },
        onAction: (id: string) => {
          props.toaster.action(id);
          emit("action", id);
        },
      };
      return h(
        Toast as Component,
        forwarded,
        {
          ...(slots.content === undefined ? {} : { content: slots.content }),
          ...(slots.action === undefined ? {} : { action: slots.action }),
          ...(slots.closeIcon === undefined ? {} : { closeIcon: slots.closeIcon }),
        },
      );
    };
  },
});

/** Props for `ToastRegion`. */
export type ToastRegionProps = InstanceType<typeof ToastRegion>["$props"];

/** A message's title: inside a region slot, the message's own; elsewhere, the `title` part. */
export const ToastTitle = defineComponent({
  name: "ToastTitle",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = inject(ITEM_SCOPE, null);
    return () =>
      scope === null
        ? h(Parts.ToastTitlePart, attrs, slots)
        : h("div", { "data-part": "title", ...attrs }, slots["default"]?.() ?? scope.item.title);
  },
});

/** A message's description: inside a region slot, the message's own; elsewhere, the `description` part. */
export const ToastDescription = defineComponent({
  name: "ToastDescription",
  inheritAttrs: false,
  setup(_props, { attrs, slots }) {
    const scope = inject(ITEM_SCOPE, null);
    return () => {
      if (scope === null) return h(Parts.ToastDescriptionPart, attrs, slots);
      const text = slots["default"]?.() ?? scope.item.description;
      return text === undefined ? null : h("p", { "data-part": "description", ...attrs }, text);
    };
  },
});

/** Dismisses the message it sits in; elsewhere, the `close` part. */
export const ToastClose = defineComponent({
  name: "ToastClose",
  inheritAttrs: false,
  emits: { click: (_event: MouseEvent) => true },
  setup(_props, { attrs, slots, emit }) {
    const scope = inject(ITEM_SCOPE, null);
    return () =>
      scope === null
        ? h(Parts.ToastClosePart, attrs, slots)
        : h(
            "button",
            {
              type: "button",
              "data-part": "close",
              ...attrs,
              onClick: (event: MouseEvent) => {
                emit("click", event);
                scope.toaster.dismiss(scope.item.id, "close-press");
              },
            },
            slots["default"]?.() ?? "×",
          );
  },
});

/**
 * Runs the message's action, then dismisses it; a promise holds `data-pending`
 * until it settles. Elsewhere, the `action` part.
 */
export const ToastAction = defineComponent({
  name: "ToastAction",
  inheritAttrs: false,
  props: {
    /** Runs instead of the message's own action. */
    action: { type: Function as PropType<() => unknown>, required: false },
  },
  emits: { click: (_event: MouseEvent) => true },
  slots: Object as SlotsType<{
    default?: (props: { readonly pending: boolean; readonly error: unknown }) => VNodeChild;
  }>,
  setup(props, { attrs, slots, emit }) {
    const scope = inject(ITEM_SCOPE, null);
    const pending = shallowRef(false);
    const error = shallowRef<unknown>(null);
    return () => {
      if (scope === null) return h(Parts.ToastActionPart, attrs, slots);
      const label = slots.default?.({ pending: pending.value, error: error.value }) ?? scope.item.action?.label;
      if (label === undefined) return null;
      return h(
        "button",
        {
          type: "button",
          "data-part": "action",
          "data-pending": pending.value ? "" : undefined,
          "data-error": error.value === null ? undefined : "",
          ...attrs,
          onClick: async (event: MouseEvent) => {
            emit("click", event);
            const run = props.action ?? scope.item.action?.onAction;
            if (run === undefined) return;
            error.value = null;
            try {
              const result = run();
              if (result instanceof Promise) {
                pending.value = true;
                await result;
                pending.value = false;
              }
              scope.toaster.dismiss(scope.item.id, "action");
            } catch (caught) {
              pending.value = false;
              error.value = caught;
            }
          },
        },
        label,
      );
    };
  },
});
