import { describe, expect, it } from "vite-plus/test";
import { mentionMenuPrimitive } from "../src/primitives/mention-menu";

describe("mention menu row names", () => {
  it("names a row by its label alone and describes it by its hint", () => {
    const instance = mentionMenuPrimitive({
      label: "Message",
      items: [
        { id: "hollis", label: "Hollis Grant", description: "@hollis" },
        { id: "ines", label: "Ines Moreau" },
      ],
    });
    instance.api.typeText("@", 1);
    const row = instance.part("item", { index: 0 })?.attrs;
    const hint = instance.part("hint", { index: 0 })?.attrs;
    expect(row?.["aria-label"]).toBe("Hollis Grant");
    expect(typeof hint?.id).toBe("string");
    expect(row?.["aria-describedby"]).toBe(hint?.id);
    expect(instance.part("item", { index: 1 })?.attrs["aria-describedby"]).toBeUndefined();
    instance.dispose();
  });
});
