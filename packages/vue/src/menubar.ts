// The Vue adapter for `Menubar`: the primitive owns the
// open machine and the roving tab stop; Vue owns the item buttons and focus
// orchestration.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { menubarPrimitive } from "@bevelo/core";
import { usePrimitive, renderPart } from "./headless";
import { vueOptions } from "./options";

const schema = vueOptions(menubarPrimitive);

interface MenubarItemModel {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export const Menubar = defineComponent({
  name: "Menubar",
  inheritAttrs: false,
  props: {
    ...schema.props,
    label: { type: String, required: false },
    items: { type: Array, required: false },
    expanded: { type: String, required: false },
  },
  emits: schema.emits,
  setup(props, { attrs, expose }) {
    const handle = usePrimitive(menubarPrimitive, schema.bind(props, () => ({
      items: props.items as readonly MenubarItemModel[] | undefined,
    })));
    // The template ref's `api`: `focusItem`, `trackFocus` and `activeValue`.
    expose({ api: handle.api });

    return () => {
      void handle.revision.value;
      const items = (props.items as readonly MenubarItemModel[] | undefined) ?? [];
      const buttons = items.map((item, index) =>
        renderPart(
          handle,
          "menu-trigger",
          { key: item.value },
          item.label,
          { index },
        ),
      );
      const host: Record<string, unknown> = { ...attrs };
      return renderPart(handle, "root", host, [
        h(Fragment, null, buttons),
      ]);
    };
  },
});

/** Props for `Menubar`. */
export type MenubarProps = InstanceType<typeof Menubar>["$props"];
