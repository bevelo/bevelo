import { describe, expect, it } from "vite-plus/test";
import { spinnerPrimitive } from "../src/primitives/spinner";

// A spinner's contract without a view: one polite status, one silent ring, and
// the decorative rule that turns the first into the second.

describe("spinner primitive", () => {
  it("announces one polite wait under its label", () => {
    const spinner = spinnerPrimitive({});
    const root = spinner.part("root");
    expect(root?.tag).toBe("span");
    expect(root?.attrs["data-slot"]).toBe("spinner");
    expect(root?.attrs["role"]).toBe("status");
    expect(root?.attrs["aria-label"]).toBe("Loading");
    expect(root?.attrs["aria-hidden"]).toBeUndefined();
    expect(root?.attrs["data-size"]).toBe("md");
    spinner.dispose();
  });

  it("keeps the ring out of the accessibility tree", () => {
    const spinner = spinnerPrimitive({});
    const ring = spinner.part("ring");
    expect(ring?.tag).toBe("span");
    expect(ring?.attrs["data-slot"]).toBe("spinner-ring");
    expect(ring?.attrs["data-part"]).toBe("ring");
    expect(ring?.attrs["aria-hidden"]).toBe("true");
    spinner.dispose();
  });

  it("goes silent when decorative", () => {
    const spinner = spinnerPrimitive({ decorative: true, size: "lg" });
    const root = spinner.part("root");
    expect(root?.attrs["role"]).toBeUndefined();
    expect(root?.attrs["aria-label"]).toBeUndefined();
    expect(root?.attrs["aria-hidden"]).toBe("true");
    expect(root?.attrs["data-decorative"]).toBe("");
    expect(root?.attrs["data-size"]).toBe("lg");
    spinner.dispose();
  });

  it("treats an empty label as decorative", () => {
    const spinner = spinnerPrimitive({ label: "" });
    expect(spinner.get().decorative).toBe(true);
    expect(spinner.part("root")?.attrs["role"]).toBeUndefined();
    expect(spinner.part("root")?.attrs["aria-hidden"]).toBe("true");
    spinner.dispose();
  });

  it("follows the size and label through update", () => {
    const spinner = spinnerPrimitive({});
    spinner.update({ size: "sm" });
    expect(spinner.part("root")?.attrs["data-size"]).toBe("sm");
    spinner.update({ label: "Saving" });
    expect(spinner.part("root")?.attrs["aria-label"]).toBe("Saving");
    spinner.update({ decorative: true });
    expect(spinner.part("root")?.attrs["role"]).toBeUndefined();
    spinner.dispose();
  });

  it("names the ring's state for a render function", () => {
    const spinner = spinnerPrimitive({ size: "lg", decorative: true });
    expect(spinner.part("root")?.state).toEqual({
      size: "lg",
      label: "Loading",
      decorative: true,
    });
    expect(spinner.part("ring")?.state).toEqual({ size: "lg", decorative: true });
    spinner.dispose();
  });
});
