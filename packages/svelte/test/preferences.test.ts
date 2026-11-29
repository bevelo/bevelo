// `usePreference`: server default first, saved/subscribed value once the
// component's effect runs.

import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it } from "vite-plus/test";
import PreferenceHarness from "./preference-harness.svelte";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("usePreference", () => {
  it("exposes the current value through .current inside a component", () => {
    const target = document.createElement("div");
    document.body.append(target);
    const app = mount(PreferenceHarness, { target });
    flushSync();
    expect(target.querySelector("[data-preference-value]")?.textContent).toBe("list");
    unmount(app);
  });
});
