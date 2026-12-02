// Generated ids: every primitive takes them from `generateId`, so a seed gives the same
// `bevelo-<component>-<seed>` shape everywhere and unseeded instances never collide.

import { describe, expect, it } from "vite-plus/test";
import { generateId } from "../src/id";
import { dialogPrimitive } from "../src/primitives/dialog";
import { nativeSelectPrimitive } from "../src/primitives/native-select";
import { selectPrimitive } from "../src/primitives/select";
import { tooltipPrimitive } from "../src/primitives/tooltip";
import { triggerMenuPrimitive } from "../src/primitives/trigger-menu";

describe("generateId", () => {
  it("builds a seeded id from the seed alone", () => {
    expect(generateId("dialog", "R1")).toBe("bevelo-dialog-R1");
    expect(generateId("dialog", "R1")).toBe("bevelo-dialog-R1");
  });

  it("numbers unseeded ids per component", () => {
    const first = generateId("id-test-widget");
    const second = generateId("id-test-widget");
    expect(first).toMatch(/^bevelo-id-test-widget-\d+$/);
    expect(second).not.toBe(first);
  });
});

describe("primitive ids", () => {
  it("every seeded primitive uses the same bevelo-<component>-<seed> shape", () => {
    const dialog = dialogPrimitive({ idSeed: "R1", defaultOpen: true });
    expect(dialog.part("root")?.attrs["id"]).toBe("bevelo-dialog-R1");
    dialog.dispose();

    const select = selectPrimitive({ idSeed: "R1", options: [] });
    expect(select.api.listboxId()).toBe("bevelo-select-R1-listbox");
    select.dispose();

    const tooltip = tooltipPrimitive({ idSeed: "R1" });
    expect(tooltip.get().autoId).toBe("bevelo-tooltip-R1");
    tooltip.dispose();

    const native = nativeSelectPrimitive({ idSeed: "R1", options: [] });
    expect(native.get().controlId).toBe("bevelo-native-select-R1");
    native.dispose();
  });

  it("two unseeded trigger menus get different trigger ids", () => {
    const one = triggerMenuPrimitive({});
    const two = triggerMenuPrimitive({});
    expect(one.part("trigger")?.attrs["id"]).not.toBe(two.part("trigger")?.attrs["id"]);
    one.dispose();
    two.dispose();
  });
});
