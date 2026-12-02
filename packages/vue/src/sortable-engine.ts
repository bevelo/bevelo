// The canonical sortable list on Vue: a facade over `sortableStrictPrimitive`
// accepting id arrays, optional handle chrome, controller API, and external
// announcement callbacks.
//
// @stable — follows semver.

import { defineComponent, h, Fragment, onBeforeUnmount, watchEffect } from "vue";
import { sortableStrictPrimitive } from "@bevelo/core/primitives/sortable-strict";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(sortableStrictPrimitive, {
  modelValue: ["items", "onSortChange"],
  items: ["items", "onSortChange"],
  selectedIds: ["selectedIds", "onSelectionChange"],
});

const HANDLE_GLYPH = "\u28ff";
const EMPTY_ITEMS: readonly string[] = [];

/** The imperative api attached via `controller` or exposed on the component instance. */
export interface SortableEngineApi {
  order(): string[];
  activeId(): string | undefined;
  overId(): string | undefined;
  cancel(): void;
}

export const SortableEngine = defineComponent({
  name: "SortableEngine",
  inheritAttrs: false,
  props: {
    ...schema.props,
    items: { type: Array, required: false },
    orientation: { type: String, required: false },
    activationDistance: { type: Number, required: false },
    autoScroll: { type: [Boolean, Object], required: false },
    handle: { type: Boolean, required: false, default: undefined },
    disabled: { type: Boolean, required: false, default: undefined },
    label: { type: String, required: false },
    id: { type: String, required: false },
    keyboardInstructions: { type: String, required: false },
    animateGaps: { type: Boolean, required: false, default: undefined },
    gapDurationMs: { type: Number, required: false },
    frame: { type: [Object, Function], required: false },
    reducedMotion: { type: Boolean, required: false, default: undefined },
    announce: { type: Function, required: false },
    controller: { type: Object, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const itemList = (): readonly string[] =>
      (props.items as readonly string[] | undefined) ?? EMPTY_ITEMS;

    const handle = usePrimitive(sortableStrictPrimitive, schema.bind(props, () => ({
      items: itemList(),
      handleOnly: props.handle === true ? true : undefined,
    })));

    const api: SortableEngineApi = {
      order: () => [...(handle.api as { order(): readonly string[] }).order()],
      activeId: () => (handle.instance.get() as { activeId?: string }).activeId,
      overId: () => (handle.instance.get() as { overId?: string }).overId,
      cancel: () => (handle.api as { cancel(): void }).cancel(),
    };

    const controller = props.controller as { api?: SortableEngineApi } | undefined;
    if (controller !== undefined) {
      controller.api = api;
    }
    onBeforeUnmount(() => {
      if (controller !== undefined) {
        delete controller.api;
      }
    });
    expose({ api });

    let seenToken = -1;
    watchEffect((onCleanup) => {
      const announce = props.announce as ((message: string) => void) | undefined;
      if (announce === undefined) return;
      const publish = (): void => {
        const current = handle.instance.get() as {
          announcementToken?: number;
          announcement?: string;
        };
        if (current.announcementToken !== undefined && current.announcementToken !== seenToken) {
          seenToken = current.announcementToken;
          if (current.announcement !== undefined && current.announcement !== "") {
            announce(current.announcement);
          }
        }
      };
      publish();
      const stop = handle.instance.subscribe(publish);
      onCleanup(stop);
    });

    return () => {
      void handle.revision.value;
      const rows = itemList();
      const instructions = renderPart(handle, "instructions", { key: "instructions" });
      const announcer =
        props.announce === undefined
          ? renderPart(handle, "announcer", { key: "announcer" })
          : null;
      const renderedRows = rows.map((rowId, index) => {
        const itemChildren =
          props.handle === true
            ? [
                renderPart(handle, "handle", { key: "handle" }, HANDLE_GLYPH, { index }),
                rowId,
              ]
            : rowId;
        return renderPart(handle, "item", { key: rowId }, itemChildren, { index });
      });

      const host = { ...attrs };
      if (attrs["ref"] !== undefined) host["ref"] = attrs["ref"];
      return renderPart(handle, "root", host, [
        h(Fragment, null, [instructions, announcer, ...renderedRows]),
      ]);
    };
  },
});

/** Props for `SortableEngine`. */
export type SortableEngineProps = InstanceType<typeof SortableEngine>["$props"];
