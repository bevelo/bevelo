// `<bevelo-preferences>`: attributes follow the preference list on the element or
// the document, and disconnecting stops the subscription.

import { afterEach, describe, expect, it } from "vite-plus/test";
import { createAttributePreference, memoryStorage } from "@bevelo/core";
import "../src/preferences";

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-theme");
});

function preference(global = false) {
  return createAttributePreference({
    key: global ? "theme" : "files-view",
    attribute: global ? "data-theme" : "data-view",
    values: global ? (["system", "dark"] as const) : (["list", "grid"] as const),
    defaultValue: global ? "system" : "list",
    global,
    area: memoryStorage(),
  });
}

describe("UiPreferencesElement", () => {
  it("writes local and global preference attributes and follows updates", () => {
    const local = preference();
    const global = preference(true);
    const element = document.createElement("bevelo-preferences") as HTMLElement & {
      preferences: readonly unknown[];
    };
    element.preferences = [local, global];
    document.body.append(element);

    expect(element.getAttribute("data-view")).toBe("list");
    expect(document.documentElement.getAttribute("data-theme")).toBe("system");
    local.set("grid");
    global.set("dark");
    expect(element.getAttribute("data-view")).toBe("grid");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });


  it("returns the assigned list, restarts when set while connected, and removes null-encoded attributes", () => {
    const local = createAttributePreference({
      key: "theme-local",
      attribute: "data-theme-local",
      values: ["system", "dark"] as const,
      defaultValue: "system",
      encode: (value) => value === "system" ? null : value,
      area: memoryStorage(),
    });
    const element = document.createElement("bevelo-preferences") as HTMLElement & {
      preferences: readonly typeof local[];
    };
    document.body.append(element);
    element.preferences = [local];

    expect(element.preferences).toEqual([local]);
    expect(element.hasAttribute("data-theme-local")).toBe(false);
    local.set("dark");
    expect(element.getAttribute("data-theme-local")).toBe("dark");
    local.set("system");
    expect(element.hasAttribute("data-theme-local")).toBe(false);
  });

  it("stops writing after disconnect and starts again with current values on reconnect", () => {
    const local = preference();
    const element = document.createElement("bevelo-preferences") as HTMLElement & {
      preferences: readonly unknown[];
    };
    element.preferences = [local];
    document.body.append(element);
    element.remove();
    local.set("grid");
    expect(element.getAttribute("data-view")).toBe("list");
    document.body.append(element);
    expect(element.getAttribute("data-view")).toBe("grid");
  });
});
