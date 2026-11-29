/** @vitest-environment jsdom */
// Every experiment mounts.
//
// The examples under experiments/ are the engine's user manual, which makes them the most
// likely files in the repo to rot: nothing imports them in production, so a renamed export or
// a changed hook shape would be found by whoever next opens the gallery — the person least
// able to fix it. This suite is the gate the gallery was missing: mount each experiment,
// assert it rendered its own root, then unmount it cleanly.
//
// It is deliberately shallow. jsdom cannot judge a drag or a morph (no layout, no pointer
// capture), and a suite that pretends to would fail for reasons nobody can see on screen. What
// it does prove is that the wiring is live: the engine calls are real, the cleanup runs, and no
// example throws on mount.

import { StrictMode, act, createElement, type ComponentType, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { EXPERIMENTS, EXPERIMENT_GROUPS } from "./experiments/index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Array<() => void> = [];

afterEach(() => {
  for (const dispose of mounted.splice(0)) dispose();
  document.body.replaceChildren();
});

/** Mounts one experiment under StrictMode — the app does, so the test should see what it does. */
function mount(Component: ComponentType): HTMLElement {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(createElement(StrictMode, null, createElement(Component)));
  });
  mounted.push(() => {
    act(() => root.unmount());
    // React removes its tree, not the container this test appended: leaving it would make the
    // teardown assertion below measure the harness rather than the experiment.
    container.remove();
  });
  return container;
}

const demos = EXPERIMENTS.map((entry) => [entry.id, entry] as const);

describe("the experiments", () => {
  it("registers every example with the metadata the gallery renders", () => {
    expect(EXPERIMENTS.length).toBeGreaterThanOrEqual(20);
    const ids = EXPERIMENTS.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    const official = EXPERIMENTS.filter((entry) => entry.official === true);
    expect(official).toHaveLength(153);
    expect(new Set(official.map((entry) => entry.sourceFile)).size).toBe(153);
    for (const entry of official) {
      expect(entry.category).toBeDefined();
      expect(entry.sourceFile).toMatch(/\.tsx$/);
    }
    expect(official.filter((entry) => entry.dependency !== undefined)).toHaveLength(1);
    for (const entry of EXPERIMENTS) {
      expect(entry.title.length).toBeGreaterThan(3);
      expect(entry.blurb.length).toBeGreaterThan(10);
      expect(entry.uses.length).toBeGreaterThan(0);
      expect(EXPERIMENT_GROUPS.some((group) => group.id === entry.group)).toBe(true);
    }
  });

  it.each(demos)("mounts %s and renders its own root", (id, entry) => {
    const container = mount(entry.Component);
    expect(container.querySelector(`[data-example="${id}"]`)).not.toBeNull();
  });

  it("tears every example down without leaving an element behind", () => {
    for (const entry of EXPERIMENTS) mount(entry.Component);
    expect(document.body.children.length).toBe(EXPERIMENTS.length);
    for (const dispose of mounted.splice(0)) dispose();
    expect(document.body.children.length).toBe(0);
  });
});
