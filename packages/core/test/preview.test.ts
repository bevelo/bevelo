import { describe, expect, it, vi } from "vite-plus/test";
import { createPreview } from "../src/preview";

describe("createPreview", () => {
  it("candidate is undefined at rest and follows move while previewing", () => {
    const preview = createPreview<number>();
    expect(preview.candidate()).toBeUndefined();
    expect(preview.previewing()).toBe(false);

    preview.move(5);
    expect(preview.candidate()).toBeUndefined();

    preview.begin();
    preview.move(5);
    expect(preview.candidate()).toBe(5);
    preview.move(7);
    expect(preview.candidate()).toBe(7);
  });

  it("commit fires change and returns the candidate, then idles", () => {
    const change = vi.fn();
    const preview = createPreview<number>({ change });
    preview.begin();
    preview.move(42);
    expect(preview.commit()).toBe(42);
    expect(change).toHaveBeenCalledWith(42);
    expect(preview.candidate()).toBeUndefined();
    expect(preview.previewing()).toBe(false);
    expect(preview.commit()).toBeUndefined();
  });

  it("commit with no candidate is a no-op", () => {
    const change = vi.fn();
    const preview = createPreview<number>({ change });
    preview.begin();
    expect(preview.commit()).toBeUndefined();
    expect(change).not.toHaveBeenCalled();
    expect(preview.previewing()).toBe(false);
  });

  it("cancel discards the candidate without firing change", () => {
    const change = vi.fn();
    const preview = createPreview<number>({ change });
    preview.begin();
    preview.move(9);
    preview.cancel();
    expect(preview.candidate()).toBeUndefined();
    expect(preview.previewing()).toBe(false);
    expect(change).not.toHaveBeenCalled();
  });

  it("begin resets a stale candidate from a cancelled gesture", () => {
    const preview = createPreview<number>();
    preview.begin();
    preview.move(3);
    preview.cancel();
    preview.begin();
    expect(preview.candidate()).toBeUndefined();
  });
});
