// The runtime half of the compatibility surface: the helpers a host calls
// directly, rather than the components it renders.

import { describe, expect, it } from "vite-plus/test";
import { defaultCodec } from "../src/token-input";
import { relativePath } from "../src/file-input";
import { sheetPhysics } from "../src/drawer";
import { toast } from "../src/toast";
import { createTimeInputController } from "../src/time-input";
import {
  toggleTreeChecked,
  treeCheckedStates,
} from "../src/tree";
import type { TreeCollection } from "../src/compat/tree";

const collection: TreeCollection = {
  size: 3,
  has: (key) => ["root", "a", "b"].includes(key),
  parent: (key) => (key === "a" || key === "b" ? "root" : null),
  children: (key) =>
    key === null ? ["root"] : key === "root" ? ["a", "b"] : [],
  isBranch: (key) => key === "root",
  level: (key) => (key === "root" ? 1 : 2),
  position: (key) => ({
    index: key === "root" ? 1 : key === "a" ? 1 : 2,
    size: key === "root" ? 1 : 2,
  }),
  ancestors: (key) => (key === "a" || key === "b" ? ["root"] : []),
  descendants: (key) => (key === "root" ? ["a", "b"] : []),
  keys: () => ["root", "a", "b"],
  visible: () => ["root", "a", "b"],
};

describe("compatibility helpers", () => {
  it("reads a branch as mixed while only some of it is checked", () => {
    const state = treeCheckedStates(collection, ["a"]);
    expect(state("a")).toBe(true);
    expect(state("b")).toBe(false);
    expect(state("root")).toBe("indeterminate");
  });

  it("checks every leaf under a branch, then clears them", () => {
    expect(toggleTreeChecked(collection, ["a"], "root")).toEqual(["a", "b"]);
    expect(toggleTreeChecked(collection, ["a", "b"], "root")).toEqual([]);
  });

  it("keeps independent checks on the node itself", () => {
    expect(toggleTreeChecked(collection, [], "root", { strategy: "independent" })).toEqual([
      "root",
    ]);
  });

  it("round-trips the default token codec", () => {
    const token = { type: "user", value: "u-1", label: "Ada" };
    const text = defaultCodec.format(token);
    expect(text).toBe("[@Ada](user:u-1)");
    expect(defaultCodec.parse(text)).toContainEqual(token);
  });

  it("uses the folder-relative path when a file has one", () => {
    expect(relativePath({ name: "a.jpg", webkitRelativePath: "photos/a.jpg" })).toBe(
      "photos/a.jpg",
    );
    expect(relativePath({ name: "a.jpg" })).toBe("a.jpg");
  });

  it("exposes the shared toaster", () => {
    toast.clear();
    const id = toast.success("Saved");
    expect(toast.toasts().some((item) => item.id === id)).toBe(true);
    toast.clear();
  });

  it("exposes sheet physics and a time-input controller", () => {
    expect(sheetPhysics.ios.response).toBe(0.34);
    expect(createTimeInputController()).toBeDefined();
  });
});
