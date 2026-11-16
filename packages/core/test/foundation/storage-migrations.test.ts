import { describe, expect, it, vi } from "vite-plus/test";
import { migrate } from "../../src/foundation/storage/migrations";

describe("migrate", () => {
  it("returns the value untouched when the versions are the same", () => {
    const step = vi.fn((value: unknown) => value);
    expect(migrate({ a: 1 }, 1, 1, [step])).toEqual({ kind: "migrated", value: { a: 1 }, from: 1, to: 1 });
    expect(step).not.toHaveBeenCalled();
  });

  it("applies one step", () => {
    expect(migrate("dark", 1, 2, [(value) => ({ theme: value })])).toEqual({
      kind: "migrated",
      value: { theme: "dark" },
      from: 1,
      to: 2,
    });
  });

  it("applies the chain oldest first, each step seeing the one before", () => {
    const seen: unknown[] = [];
    const result = migrate(1, 1, 3, [
      (value) => {
        seen.push(value);
        return Number(value) + 1;
      },
      (value) => {
        seen.push(value);
        return Number(value) * 10;
      },
    ]);
    expect(result).toEqual({ kind: "migrated", value: 20, from: 1, to: 3 });
    expect(seen).toEqual([1, 2]);
  });

  it("ignores steps above the target version", () => {
    const above = vi.fn((value: unknown) => value);
    expect(migrate(1, 1, 2, [(value) => value, above])).toEqual({
      kind: "migrated",
      value: 1,
      from: 1,
      to: 2,
    });
    expect(above).not.toHaveBeenCalled();
  });

  it("names the step a chain is missing", () => {
    expect(migrate(1, 1, 3, [(value) => value])).toEqual({ kind: "missing", from: 2, to: 3 });
    expect(migrate(1, 1, 2, [])).toEqual({ kind: "missing", from: 1, to: 2 });
    expect(migrate(1, 2, 4, [])).toEqual({ kind: "missing", from: 2, to: 3 });
  });

  it("refuses to run backwards or from a version below one", () => {
    expect(migrate(1, 3, 2, [])).toEqual({ kind: "missing", from: 3, to: 2 });
    expect(migrate(1, 0, 2, [])).toEqual({ kind: "missing", from: 0, to: 2 });
    expect(migrate(1, Number.NaN, 2, [])).toEqual({ kind: "missing", from: Number.NaN, to: 2 });
    expect(migrate(1, 1, 2.5, [])).toEqual({ kind: "missing", from: 1, to: 2.5 });
  });

  it("names the step that threw, and stops there", () => {
    const after = vi.fn((value: unknown) => value);
    const result = migrate(1, 1, 3, [
      (value) => value,
      () => {
        throw new Error("bad v2");
      },
      after,
    ]);
    expect(result).toEqual({ kind: "threw", from: 2, to: 3 });
    expect(after).not.toHaveBeenCalled();
  });

  it("passes undefined along when a step returns it", () => {
    expect(
      migrate(1, 1, 3, [
        () => undefined,
        (value) => value,
      ]),
    ).toEqual({ kind: "migrated", value: undefined, from: 1, to: 3 });
  });
});
