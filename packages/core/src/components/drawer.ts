// A drawer: a dialog anchored to an edge of the viewport. It is dialog.ts with
// two extra props and two extra panel attributes — the layer stack, dismissal,
// focus trap and focus restore are the shared implementation, not a copy.
//
// The size is written inline rather than as a class because it is a number from
// the host, not a design token: there is no fixed scale of drawer widths, and a
// stylesheet cannot select a value it was never given. The side decides which
// dimension the size means: a left/right drawer is as wide as `size`, a
// top/bottom drawer is as tall as it. `size` of 0 means "not set", which leaves
// the dimension to the host's stylesheet.
//
// Everything else is the family contract: role=dialog, modal by default, faint
// backdrop, Escape/outside-press dismissal through platform, initial focus per
// `initialFocus`, and focus restored to the trigger on close.

import { defineComponent, prop } from "../component";
import { dialogProps, setupDialog } from "./dialog";

/** The edges a drawer can be anchored to. */
export type DrawerSide = "top" | "right" | "bottom" | "left";

const drawerProps = {
  ...dialogProps,
  label: prop.text("Drawer"),
  /** The viewport edge the drawer is anchored to. */
  side: prop.choice(["top", "right", "bottom", "left"] as const, "right"),
  /** Length in px along the anchored edge's axis; 0 leaves it to the stylesheet. */
  size: prop.number(0),
};

export const drawer = defineComponent({
  name: "drawer",
  props: drawerProps,
  setup(context) {
    return setupDialog(context, {
      panelAttrs(current) {
        const size = Number.isFinite(current.size) ? Math.max(0, current.size) : 0;
        const horizontal = current.side === "left" || current.side === "right";
        return {
          "data-side": current.side,
          "data-size": size,
          style: size > 0 ? `${horizontal ? "width" : "height"}: ${size}px` : undefined,
        };
      },
    });
  },
});
