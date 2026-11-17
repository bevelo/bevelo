/**
 * The runtime half of the direct-candidate report.
 *
 * `report-direct-candidates.mjs` classifies by reading source, which answers
 * "could this component's root be rendered by React" but not "does it work". A
 * component may satisfy both static conditions and still fail at runtime — a
 * definition that needs an id, a view that renders a fragment, an element that
 * re-renders in a way the adapter does not expect. This probe mounts each
 * candidate through the direct path and asserts the two things the option
 * promises: exactly one node, and that node is the component's own tag rather
 * than a container.
 *
 * It is a probe, not a gate: it prints what breaks so the decision to widen the
 * option is made against evidence. Nothing here fails the build.
 *
 * Run: npx vp test run --config vitest.direct-candidates.config.ts
 */
import { describe, expect, it } from "vite-plus/test";
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import * as core from "@ui-kit/core";
import { createReactComponent } from "../src/component";

/** The 56 components the static scan calls ready, with props each needs to render. */
const CANDIDATES: readonly [name: string, props: Record<string, unknown>][] = [
  ["accordion", {}],
  ["attached-tabs", {}],
  ["autocomplete", {}],
  ["avatar", { name: "Ada Lovelace" }],
  ["breadcrumb", { items: [{ id: "a", label: "A" }, { id: "b", label: "B" }] }],
  ["calendar", {}],
  ["carousel", {}],
  ["checkbox", { label: "Agree" }],
  ["checkbox-group", { label: "Choices", options: [{ value: "a", label: "A" }] }],
  ["collapsible", { label: "More", children: ["Body"] }],
  ["date-input", { label: "Date" }],
  ["field", { label: "Name" }],
  ["file-input", { label: "File" }],
  ["icon-button", { label: "More" }],
  ["image", { alt: "A picture", src: "" }],
  ["image-cropper", {}],
  ["input", { label: "Name" }],
  ["kbd", { keys: ["K"] }],
  ["label", { children: ["A label"] }],
  ["listbox", { label: "Options", options: [{ value: "a", label: "A" }] }],
  ["loader", { loading: true }],
  ["menubar", {}],
  ["meter", { value: 40, label: "Usage" }],
  ["native-select", { label: "Pick", options: [{ value: "a", label: "A" }] }],
  ["number-input", { label: "Count" }],
  ["otp-input", { label: "Code" }],
  ["pagination", { pageCount: 5, page: 1, label: "Pages" }],
  ["password-input", { label: "Password" }],
  ["progress", { value: 40, label: "Loading" }],
  ["radio", { label: "One" }],
  ["rating", { label: "Rating" }],
  ["resizable", { panels: [{ id: "a" }, { id: "b" }] }],
  ["scroll-area", {}],
  ["segmented-control", { label: "View", options: [{ value: "a", label: "A" }] }],
  ["separator", {}],
  ["skeleton", {}],
  ["slider", { label: "Volume" }],
  ["sortable", { items: [{ id: "a", label: "A" }] }],
  ["spinner", {}],
  ["steps", { items: [{ id: "a", label: "A" }], current: "a" }],
  ["switch", { label: "Enable" }],
  ["table", {}],
  ["tabs", { items: [{ value: "a", label: "A" }], label: "Tabs" }],
  ["textarea", { label: "Notes" }],
  ["time-input", { label: "Time" }],
  ["timeline", { items: [{ id: "a", label: "A" }] }],
  ["toggle", { label: "Bold" }],
  ["toggle-group", { label: "Style", options: [{ value: "a", label: "A" }] }],
  ["token-input", { label: "Tags" }],
  ["toolbar", { label: "Tools" }],
  ["tree", { label: "Tree", items: [] }],
  ["tree-grid", {}],
  ["virtual-list", { count: 10, itemSize: 24 }],
  ["waterfall", {}],
  ["waterfall-chart", {}],
];

function mount(node: ReturnType<typeof createElement>): { host: HTMLElement; root: Root } {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return { host, root };
}

interface Finding {
  readonly name: string;
  readonly outcome: string;
  readonly detail: string;
}

const findings: Finding[] = [];

describe("direct candidates, rendered", () => {
  for (const [name, props] of CANDIDATES) {
    it(name, () => {
      // A component file is kebab-case; its factory export is camelCase
      // (`native-select` -> `nativeSelect`), which is the name the barrel
      // publishes.
      const exported = name.replace(/-([a-z])/gu, (_whole, letter: string) => letter.toUpperCase());
      const factory = (core as unknown as Record<string, unknown>)[exported];
      if (typeof factory !== "function") {
        findings.push({ name, outcome: "not a factory", detail: "no export by that name" });
        return;
      }
      const Wrapped = createReactComponent(factory as never, { element: "direct" });
      let mounted: { host: HTMLElement; root: Root } | undefined;
      try {
        mounted = mount(createElement(Wrapped as never, props as never));
        const host = mounted.host;
        const children = [...host.children];
        if (children.length === 0) {
          findings.push({ name, outcome: "rendered nothing", detail: "" });
          return;
        }
        if (children.length > 1) {
          findings.push({
            name,
            outcome: "more than one root",
            detail: children.map((child) => child.tagName.toLowerCase()).join(" + "),
          });
          return;
        }
        const element = children[0] as HTMLElement;
        // Compare against the same component rendered the default way: if the
        // direct root has the same tag and attributes as the element inside the
        // default container, React really is rendering the component's root. A
        // bare div whose only child differs from what the container path places
        // is a component whose view renders more than one root, which the option
        // cannot represent and which needs a human look rather than a guess.
        const control = mount(createElement(createReactComponent(factory as never), props as never));
        const controlInner = control.host.firstElementChild?.firstElementChild as HTMLElement | null;
        act(() => {
          control.root.unmount();
        });
        document.body.innerHTML = "";
        const sameAsControl =
          controlInner !== null &&
          controlInner.tagName === element.tagName &&
          controlInner.getAttribute("data-slot") === element.getAttribute("data-slot");
        // The container the default path renders carries no data-slot at all: it
        // is a bare div whose only child is the component's own root. A
        // component whose own root is a div (input, listbox) does carry one, and
        // its children are the component's parts, not a wrapper's payload — so
        // "no data-slot" is the signal, not "is a div".
        if (!sameAsControl) {
          findings.push({
            name,
            outcome: "differs from the container path",
            detail:
              "<" + element.tagName.toLowerCase() + "> vs <" + (controlInner?.tagName.toLowerCase() ?? "nothing") + ">",
          });
          return;
        }
        if (element.tagName.toLowerCase() === "div" && !element.hasAttribute("data-slot") && !sameAsControl) {
          const inner = element.firstElementChild as HTMLElement | null;
          findings.push({
            name,
            outcome: "container still present",
            detail:
              "bare div > " +
              (inner === null
                ? "(empty)"
                : inner.tagName.toLowerCase() + "[data-slot=" + (inner.getAttribute("data-slot") ?? "") + "]"),
          });
          return;
        }
        findings.push({
          name,
          outcome: "ok",
          detail: "<" + element.tagName.toLowerCase() + "> " + (element.getAttribute("data-slot") ?? ""),
        });
      } catch (error) {
        findings.push({
          name,
          outcome: "threw",
          detail: error instanceof Error ? error.message.slice(0, 120) : String(error).slice(0, 120),
        });
      } finally {
        if (mounted !== undefined) {
          act(() => {
            mounted?.root.unmount();
          });
        }
        document.body.innerHTML = "";
      }
    });
  }

  it("summary", () => {
    const ok = findings.filter((finding) => finding.outcome === "ok");
    const broken = findings.filter((finding) => finding.outcome !== "ok");
    // eslint-disable-next-line no-console
    console.log("\ndirect candidates: " + String(ok.length) + " ok, " + String(broken.length) + " not\n");
    if (broken.length > 0) {
      // eslint-disable-next-line no-console
      console.table(broken);
    }
    expect(findings.length).toBe(CANDIDATES.length);
  });
});
