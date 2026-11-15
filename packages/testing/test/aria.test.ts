import { tabs } from "@ui-kit/core";
import type { TabItem } from "@ui-kit/core";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { AriaError, checkAria } from "../src/aria";
import { mount } from "../src/mount";

afterEach(() => {
  document.body.innerHTML = "";
});

function render(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

function ariaFailure(run: () => unknown): AriaError {
  try {
    run();
  } catch (error) {
    if (error instanceof AriaError) {
      return error;
    }
    throw error;
  }
  throw new Error("expected checkAria to throw");
}

const items: TabItem[] = [
  { value: "one", label: "One", content: [{ tag: "p", children: ["First"] }] },
  { value: "two", label: "Two", content: [{ tag: "p", children: ["Second"] }] },
  { value: "three", label: "Three" },
];

const TABS = `
  <div role="tablist" aria-label="Sections">
    <button role="tab" id="tab-one" aria-selected="true" aria-controls="panel-one" tabindex="0">One</button>
    <button role="tab" id="tab-two" aria-selected="false" aria-controls="panel-two" tabindex="-1">Two</button>
  </div>
  <div role="tabpanel" id="panel-one" aria-labelledby="tab-one" tabindex="0">First</div>
  <div role="tabpanel" id="panel-two" aria-labelledby="tab-two" tabindex="0" hidden>Second</div>
`;

describe("checkAria", () => {
  it("passes on a correct component and returns an empty report", () => {
    const mounted = mount(tabs, {
      id: "tabs-check",
      items,
      label: "Sections",
      mountAllPanels: true,
    });

    const report = checkAria(
      mounted.root,
      [
        { selector: '[role="tablist"]', role: "tablist", name: "Sections" },
        { selector: '[role="tab"]', role: "tab", count: 3 },
        {
          selector: '[role="tab"][aria-selected="true"]',
          name: "One",
          attrs: { "aria-selected": "true" },
        },
        { selector: '[role="tabpanel"]', role: "tabpanel", count: 3 },
      ],
      { tabStop: '[role="tab"]' },
    );

    expect(report).toEqual({ ok: true, problems: [] });
    mounted.dispose();
  });

  it("checks a hand-written fixture, including names from aria-labelledby", () => {
    const root = render(TABS);
    const report = checkAria(
      root,
      [
        { selector: '[role="tablist"]', role: "tablist", name: "Sections" },
        { selector: "#panel-two", role: "tabpanel", name: "Two", attrs: { hidden: true } },
      ],
      { tabStop: '[role="tab"]' },
    );
    expect(report.ok).toBe(true);
  });

  it("reports every problem in one failure instead of stopping at the first", () => {
    const root = render(`
      <div id="dup"></div>
      <div id="dup"></div>
      <div role="button" tabindex="0" aria-controls="missing">Broken</div>
      <div aria-hidden="true"><button>Hidden</button></div>
      <div role="tablist" aria-label="Tabs">
        <div role="tab" tabindex="0">A</div>
        <div role="tab" tabindex="0">B</div>
      </div>
    `);

    const error = ariaFailure(() => checkAria(root, [], { tabStop: '[role="tab"]' }));
    const found = error.report.problems.map((problem) => problem.code);

    expect(error.report.ok).toBe(false);
    expect(found).toContain("duplicate-id");
    expect(found).toContain("dangling-reference");
    expect(found).toContain("hidden-focusable");
    expect(found).toContain("tab-stop-count");
    expect(error.report.problems.length).toBeGreaterThanOrEqual(4);
    expect(error.message).toMatch(/duplicate id "dup"/u);
    expect(error.message).toMatch(/aria-controls="missing" does not resolve/u);
    expect(error.message).toMatch(/is focusable but .* is aria-hidden/u);
    expect(error.message).toMatch(/found 2/u);
  });

  it("reports a dangling aria-labelledby", () => {
    const root = render('<div role="tabpanel" aria-labelledby="nope"></div>');
    const error = ariaFailure(() => checkAria(root));
    const dangling = error.report.problems.filter(
      (problem) => problem.code === "dangling-reference",
    );
    expect(dangling).toHaveLength(1);
    expect(dangling[0]?.message).toMatch(/aria-labelledby="nope"/u);
  });

  it("reports an empty ID reference", () => {
    const root = render('<div role="tablist" aria-controls=""></div>');
    const error = ariaFailure(() => checkAria(root));
    expect(error.report.problems.map((problem) => problem.code)).toContain("empty-reference");
  });

  it("reports an aria-hidden ancestor of a focusable element", () => {
    const root = render('<div aria-hidden="true"><a href="#target">link</a></div>');
    const error = ariaFailure(() => checkAria(root));
    const hidden = error.report.problems.find(
      (problem) => problem.code === "hidden-focusable",
    );
    expect(hidden?.message).toMatch(/focusable but .*aria-hidden/u);
  });

  it("does not treat tabindex=-1 as keyboard-focusable", () => {
    const root = render(
      '<div aria-hidden="true"><button tabindex="-1">Hidden but unreachable</button></div>',
    );
    expect(checkAria(root).ok).toBe(true);
  });

  it("reports a group with no roving tab stop and one with two", () => {
    const none = render(
      '<div role="tablist"><div role="tab" tabindex="-1">A</div><div role="tab" tabindex="-1">B</div></div>',
    );
    const noneError = ariaFailure(() => checkAria(none, [], { tabStop: '[role="tab"]' }));
    expect(noneError.report.problems[0]?.code).toBe("tab-stop-count");
    expect(noneError.message).toMatch(/found 0/u);

    document.body.innerHTML = "";
    const two = render(
      '<div role="tablist"><div role="tab" tabindex="0">A</div><div role="tab" tabindex="0">B</div></div>',
    );
    const twoError = ariaFailure(() => checkAria(two, [], { tabStop: '[role="tab"]' }));
    expect(twoError.report.problems[0]?.code).toBe("tab-stop-count");
    expect(twoError.message).toMatch(/found 2/u);

    document.body.innerHTML = "";
    const missing = render('<div role="tablist"></div>');
    const missingError = ariaFailure(() =>
      checkAria(missing, [], { tabStop: '[role="tab"]' }),
    );
    expect(missingError.message).toMatch(/matched no elements/u);
  });

  it("reports role, name, count and attribute mismatches", () => {
    const root = render(TABS);
    const error = ariaFailure(() =>
      checkAria(root, [
        {
          selector: '[role="tablist"]',
          role: "tab",
          name: "Wrong",
          attrs: { "aria-label": "Other", "data-missing": true },
        },
        { selector: '[role="tab"]', count: 3 },
        { selector: '[role="slider"]' },
      ]),
    );
    const found = error.report.problems.map((problem) => problem.code);
    expect(found).toContain("role-mismatch");
    expect(found).toContain("name-mismatch");
    expect(found).toContain("attribute-mismatch");
    expect(found).toContain("count-mismatch");
    expect(found).toContain("missing-element");
    expect(error.message).toMatch(/should have role "tab"/u);
    expect(error.message).toMatch(/should be named "Wrong"/u);
  });

  it("resolves references inside a detached root", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <button role="tab" id="tab-a" aria-controls="panel-a" tabindex="0">A</button>
      <div role="tabpanel" id="panel-a" aria-labelledby="tab-a"></div>
    `;

    const report = checkAria(
      root,
      [{ selector: '[role="tabpanel"]', role: "tabpanel", name: "A" }],
      { tabStop: '[role="tab"]' },
    );
    expect(report.ok).toBe(true);
  });

  it("checks the root element itself, not only its descendants", () => {
    const root = render('<div role="separator" aria-orientation="vertical"></div>');
    const report = checkAria(root, [
      { selector: '[role="separator"]', role: "separator", attrs: { "aria-orientation": "vertical" } },
    ]);
    expect(report.ok).toBe(true);
  });
});
