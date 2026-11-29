// The Vue adapter for `Menubar` on the headless path: the primitive owns the
// open machine and the roving tab stop; Vue owns the item buttons and focus
// orchestration.
//
// @stable — follows semver.

import { defineComponent, h, Fragment } from "vue";
import { menubarPrimitive } from "@ui-kit/core";
import { usePrimitive, renderPart } from "./headless";
import { useRovingFocus } from "./roving-focus";

interface MenubarItemModel {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export const Menubar = defineComponent({
  name: "Menubar",
  inheritAttrs: false,
  props: {
    label: { type: String, required: false },
    items: { type: Array, required: false },
    expanded: { type: String, required: false },
  },
  setup(props, { attrs }) {
    const handle = usePrimitive(menubarPrimitive, () => ({
      label: props.label,
      items: props.items as readonly MenubarItemModel[] | undefined,
      expanded: props.expanded,
      onMenuOpen: attrs["onMenuOpen"],
      onMenuClose: attrs["onMenuClose"],
    }));

    const state = () => handle.state as unknown as { focusRequest: number; activeValue: string };
    const roving = useRovingFocus(
      () => state().focusRequest,
      () => state().activeValue,
    );

    return () => {
      void handle.revision.value;
      const items = (props.items as readonly MenubarItemModel[] | undefined) ?? [];
      const buttons = items.map((item, index) =>
        renderPart(
          handle as never,
          "menu-trigger",
          { key: item.value, ref: roving.refFor(item.value) },
          item.label,
          { index },
        ),
      );
      const host: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(attrs)) {
        if (key === "onMenuOpen" || key === "onMenuClose") continue;
        host[key] = value;
      }
      return renderPart(handle as never, "root", host, [
        h(Fragment, null, buttons as never),
      ]);
    };
  },
});

/** Props for `Menubar`. */
export type MenubarProps = InstanceType<typeof Menubar>["$props"];
