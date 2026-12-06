// The six static-markup wrappers, through their public Solid surface.
//
// What a host can see: the component's own element (no adapter container), the
// attributes and children it renders, the host's own props on that element, the
// parts appearing and disappearing with state — all reactive, because a Solid component body runs once and the primitives are
// driven by props/signals after it. The primitives themselves are covered in
// core; this file covers the Solid surface, plus a server render of the same
// wrappers.

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { createServer, defaultServerConditions } from "vite-plus";
import solid from "vite-plugin-solid";
import { Kbd } from "../src/kbd";
import type { KbdProps } from "../src/kbd";
import { Label } from "../src/label";
import { Meter } from "../src/meter";
import type { MeterProps } from "../src/meter";
import { Progress } from "../src/progress";
import type { ProgressProps } from "../src/progress";
import { Separator } from "../src/separator";
import { Skeleton } from "../src/skeleton";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

function element(root: ParentNode, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (found === null) {
    throw new Error("expected to find " + selector);
  }
  return found;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
});

describe("Kbd", () => {
  it("renders a kbd element directly, with the chord inside it", () => {
    const root = renderView(() => <Kbd keys={["Ctrl", "K"]} />);
    const kbd = root.children[0] as HTMLElement;
    expect(kbd.tagName.toLowerCase()).toBe("kbd");
    expect(kbd.getAttribute("data-slot")).toBe("kbd");
    expect(kbd.getAttribute("data-keys")).toBe("2");
    expect(kbd.querySelectorAll('[data-slot="kbd-key"]')).toHaveLength(2);
    expect(kbd.querySelectorAll('[data-slot="kbd-separator"]')).toHaveLength(1);
    expect(kbd.textContent).toBe("Ctrl+K");
  });

  it("renders one key as the element's own text", () => {
    const root = renderView(() => <Kbd label="Esc" />);
    const kbd = root.children[0] as HTMLElement;
    expect(kbd.textContent).toBe("Esc");
    expect(kbd.hasAttribute("aria-label")).toBe(false);
    expect(kbd.hasAttribute("data-keys")).toBe(false);
  });

  it("merges the host's class and forwards data attributes", () => {
    const root = renderView(() => (
      <Kbd keys={["K"]} class="host-name" data-testid="kb" data-kind="shortcut" />
    ));
    const kbd = root.children[0] as HTMLElement;
    expect(kbd.classList.contains("host-name")).toBe(true);
    expect(kbd.getAttribute("data-testid")).toBe("kb");
    expect(kbd.getAttribute("data-kind")).toBe("shortcut");
  });

  it("follows keys and label reactively, updating rows in place", () => {
    let setProps!: (next: Partial<KbdProps>) => void;
    function Harness(): JSX.Element {
      const [options, setOptions] = createSignal<KbdProps>({
        keys: ["Ctrl", "K"],
        label: "Control K",
      });
      setProps = (next) => setOptions((previous) => ({ ...previous, ...next }));
      return <Kbd {...options()} />;
    }
    const root = renderView(() => <Harness />);
    const kbd = () => root.children[0] as HTMLElement;
    expect(kbd().getAttribute("data-keys")).toBe("2");
    setProps({ keys: ["J"], label: "J key", size: "sm" });
    expect(kbd().getAttribute("data-keys")).toBe("1");
    expect(kbd().getAttribute("data-size")).toBe("sm");
    expect(kbd().textContent).toBe("J");
    expect(kbd().getAttribute("aria-label")).toBe("J key");
    // The root node is the same element: the row changed, not the component.
    expect(root.children).toHaveLength(1);
  });

  it("lets the host put content in the keycap, dropping the chord form", () => {
    const root = renderView(() => (
      <Kbd keys={["K"]}>
        <span data-icon="">K</span>
      </Kbd>
    ));
    const kbd = root.children[0] as HTMLElement;
    expect(kbd.querySelector("[data-slot=kbd-key]")).toBeNull();
    expect(kbd.querySelector("[data-icon]")).not.toBeNull();
  });
});

describe("Label", () => {
  it("renders a label element wired to its control", () => {
    const root = renderView(() => (
      <div>
        <input id="email" type="checkbox" />
        <Label label="Email" for="email" />
      </div>
    ));
    const label = element(root, "label");
    expect(label.getAttribute("for")).toBe("email");
    expect(label.getAttribute("data-slot")).toBe("label");
    expect(label.textContent).toBe("Email");
    expect((label as HTMLLabelElement).control).toBe(element(root, "input"));
  });

  it("adds the required marker, hidden from the accessible name", () => {
    const root = renderView(() => <Label label="Email" required />);
    const label = root.children[0] as HTMLElement;
    const marker = element(label, "[data-required-marker]");
    expect(marker.getAttribute("aria-hidden")).toBe("true");
    expect(marker.textContent).toBe("*");
    expect(label.getAttribute("data-required")).toBe("");
  });

  it("activates its control when enabled and stops the click when disabled", () => {
    const root = renderView(() => (
      <div>
        <input id="agree" type="checkbox" />
        <Label label="Agree" for="agree" />
      </div>
    ));
    const input = element(root, "input") as HTMLInputElement;
    element(root, "label").dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(input.checked).toBe(true);

    dispose?.();
    dispose = undefined;
    document.body.innerHTML = "";
    const disabledRoot = renderView(() => (
      <div>
        <input id="agree" type="checkbox" />
        <Label label="Agree" for="agree" disabled />
      </div>
    ));
    const disabledInput = element(disabledRoot, "input") as HTMLInputElement;
    element(disabledRoot, "label").dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    expect(disabledInput.checked).toBe(false);
    expect(element(disabledRoot, "label").getAttribute("data-disabled")).toBe("");
  });

  it("follows its text and required state reactively", () => {
    let setProps!: (next: Partial<{ label: string; required: boolean }>) => void;
    function Harness(): JSX.Element {
      const [options, setOptions] = createSignal({ label: "One", required: false });
      setProps = (next) => setOptions((previous) => ({ ...previous, ...next }));
      return <Label {...options()} />;
    }
    const root = renderView(() => <Harness />);
    const label = () => root.children[0] as HTMLElement;
    expect(label().textContent).toBe("One");
    setProps({ label: "Two", required: true });
    expect(label().textContent).toBe("Two*");
    expect(label().getAttribute("data-required")).toBe("");
  });
});

describe("Separator", () => {
  it("renders a semantic horizontal separator by default", () => {
    const root = renderView(() => <Separator />);
    const separator = root.children[0] as HTMLElement;
    expect(separator.tagName.toLowerCase()).toBe("div");
    expect(separator.getAttribute("role")).toBe("separator");
    expect(separator.getAttribute("aria-orientation")).toBe("horizontal");
  });

  it("is removed from the accessibility tree when decorative", () => {
    const root = renderView(() => <Separator decorative label="ignored" />);
    const separator = root.children[0] as HTMLElement;
    expect(separator.getAttribute("role")).toBe("none");
    expect(separator.hasAttribute("aria-orientation")).toBe(false);
    expect(separator.hasAttribute("aria-label")).toBe(false);
    expect(separator.hasAttribute("data-decorative")).toBe(true);
  });

  it("follows orientation and meaning reactively", () => {
    let setProps!: (next: Partial<{ orientation: "horizontal" | "vertical"; decorative: boolean }>) => void;
    function Harness(): JSX.Element {
      const [options, setOptions] = createSignal<{ orientation: "horizontal" | "vertical"; decorative: boolean }>({
        orientation: "horizontal",
        decorative: false,
      });
      setProps = (next) => setOptions((previous) => ({ ...previous, ...next }));
      return <Separator {...options()} />;
    }
    const root = renderView(() => <Harness />);
    const separator = () => root.children[0] as HTMLElement;
    setProps({ orientation: "vertical" });
    expect(separator().getAttribute("aria-orientation")).toBe("vertical");
    setProps({ decorative: true });
    expect(separator().getAttribute("role")).toBe("none");
    expect(separator().hasAttribute("aria-orientation")).toBe(false);
  });
});

describe("Skeleton", () => {
  it("is invisible to assistive technology and merges the host's style", () => {
    const root = renderView(() => (
      <Skeleton width="60%" height="1.5rem" style={{ width: "40%" }} />
    ));
    const skeleton = root.children[0] as HTMLElement;
    expect(skeleton.getAttribute("aria-hidden")).toBe("true");
    expect(skeleton.getAttribute("data-slot")).toBe("skeleton");
    expect(skeleton.style.width).toBe("40%");
    expect(skeleton.style.height).toBe("1.5rem");
  });

  it("renders one span per line only for a multi-line text skeleton", () => {
    const root = renderView(() => <Skeleton lines={3} />);
    const skeleton = root.children[0] as HTMLElement;
    expect(skeleton.getAttribute("data-lines")).toBe("3");
    expect(skeleton.querySelectorAll("[data-slot=skeleton-line]")).toHaveLength(3);
  });

  it("follows the shape and line count reactively", () => {
    let setProps!: (next: Partial<{ shape: "text" | "circular"; lines: number }>) => void;
    function Harness(): JSX.Element {
      const [options, setOptions] = createSignal<{ shape: "text" | "circular"; lines: number }>({
        shape: "text",
        lines: 2,
      });
      setProps = (next) => setOptions((previous) => ({ ...previous, ...next }));
      return <Skeleton {...options()} />;
    }
    const root = renderView(() => <Harness />);
    const skeleton = () => root.children[0] as HTMLElement;
    expect(skeleton().querySelectorAll("[data-slot=skeleton-line]")).toHaveLength(2);
    setProps({ lines: 4 });
    expect(skeleton().querySelectorAll("[data-slot=skeleton-line]")).toHaveLength(4);
    setProps({ shape: "circular" });
    expect(skeleton().children).toHaveLength(0);
    expect(skeleton().hasAttribute("data-lines")).toBe(false);
  });

  it("drops a length that is not a CSS length and marks a still skeleton", () => {
    const root = renderView(() => (
      <Skeleton width="12px; background: red" animated={false} />
    ));
    const skeleton = root.children[0] as HTMLElement;
    expect(skeleton.hasAttribute("style")).toBe(false);
    expect(skeleton.hasAttribute("data-animated")).toBe(false);
  });
});

describe("Meter", () => {
  it("renders the range, the bar and the computed state", () => {
    const root = renderView(() => <Meter value={75} />);
    const meter = root.children[0] as HTMLElement;
    expect(meter.getAttribute("role")).toBe("meter");
    expect(meter.getAttribute("aria-valuenow")).toBe("75");
    expect(meter.getAttribute("data-percent")).toBe("75");
    const track = element(meter, '[data-part="track"]');
    const bar = element(meter, '[data-part="bar"]');
    expect(track.parentElement).toBe(meter);
    expect(bar.parentElement).toBe(track);
    expect(bar.getAttribute("data-percent")).toBe("75");
  });

  it("adds the visible label only when asked", () => {
    const root = renderView(() => <Meter value={40} label="Disk" showLabel />);
    const label = element(root, '[data-part="label"]');
    expect(label.textContent).toBe("Disk");
    expect(label.getAttribute("aria-hidden")).toBe("true");
  });

  it("follows the value reactively", () => {
    let setProps!: (next: Partial<MeterProps>) => void;
    function Harness(): JSX.Element {
      const [options, setOptions] = createSignal<MeterProps>({
        value: 10,
        low: 20,
        high: 80,
      });
      setProps = (next) => setOptions((previous) => ({ ...previous, ...next }));
      return <Meter {...options()} />;
    }
    const root = renderView(() => <Harness />);
    const meter = () => root.children[0] as HTMLElement;
    expect(meter().getAttribute("data-state")).toBe("critical");
    setProps({ value: 50 });
    expect(meter().getAttribute("data-state")).toBe("optimal");
    expect(meter().getAttribute("aria-valuenow")).toBe("50");
    expect(element(meter(), '[data-part="bar"]').getAttribute("data-percent")).toBe("50");
  });
});

describe("Progress", () => {
  it("is indeterminate by default, with no number to announce", () => {
    const root = renderView(() => <Progress />);
    const progress = root.children[0] as HTMLElement;
    expect(progress.getAttribute("role")).toBe("progressbar");
    expect(progress.hasAttribute("aria-valuenow")).toBe(false);
    expect(progress.getAttribute("data-indeterminate")).toBe("");
    expect(element(progress, '[data-part="bar"]').hasAttribute("data-percent")).toBe(false);
  });

  it("renders a determinate value, including zero", () => {
    const root = renderView(() => <Progress value={0} />);
    const progress = root.children[0] as HTMLElement;
    expect(progress.getAttribute("aria-valuenow")).toBe("0");
    expect(progress.getAttribute("data-percent")).toBe("0");
    expect(progress.hasAttribute("data-indeterminate")).toBe(false);
  });

  it("renders the label and the value readout only when asked", () => {
    const root = renderView(() => (
      <Progress value={40} label="Upload" valueText="four tenths" showLabel showValue />
    ));
    const progress = root.children[0] as HTMLElement;
    expect(element(progress, '[data-part="label"]').textContent).toBe("Upload");
    expect(element(progress, '[data-part="value"]').textContent).toBe("four tenths");
    expect(element(progress, '[data-part="value"]').getAttribute("aria-hidden")).toBe("true");
  });

  it("follows the value, including back to indeterminate", () => {
    let setProps!: (next: { value?: number | undefined }) => void;
    function Harness(): JSX.Element {
      const [options, setOptions] = createSignal<ProgressProps>({ value: 10, showValue: true });
      setProps = (next) => setOptions((previous) => ({ ...previous, ...next }) as ProgressProps);
      return <Progress {...options()} />;
    }
    const root = renderView(() => <Harness />);
    const progress = () => root.children[0] as HTMLElement;
    expect(progress().getAttribute("aria-valuenow")).toBe("10");
    setProps({ value: 80 });
    expect(progress().getAttribute("aria-valuenow")).toBe("80");
    setProps({ value: undefined });
    expect(progress().hasAttribute("aria-valuenow")).toBe(false);
    expect(progress().getAttribute("data-indeterminate")).toBe("");
    expect(progress().querySelector('[data-part="value"]')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// SSR
// ---------------------------------------------------------------------------

// The slice of Vite's dev server this test uses. Typing it structurally keeps
// the package's typecheck out of `createServer`'s overload resolution without
// changing what runs.
interface SsrServer {
  ssrLoadModule(id: string): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

const startServer = createServer as unknown as (
  config: Record<string, unknown>,
) => Promise<SsrServer>;

let ssr: SsrServer | undefined;
let fixture: Record<string, unknown> | undefined;

beforeAll(async () => {
  ssr = await startServer({
    root: ".",
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    plugins: [solid({ ssr: true })],
    server: { middlewareMode: true, hmr: false },
    ssr: {
      noExternal: [/^@bevelo\//],
      resolve: {
        conditions: ["dev", ...defaultServerConditions],
        externalConditions: ["dev", ...defaultServerConditions],
      },
    },
  });
  // Compile the fixture once, in the hook. Paying the cold Vite transform in
  // the first test made that test's budget depend on machine load.
  fixture = await ssr.ssrLoadModule("/test/primitives-static-ssr.fixture.tsx");
}, 30_000);

afterAll(async () => {
  await ssr?.close();
});

async function renderFixture(
  name:
    | "renderKbd"
    | "renderKbdSingle"
    | "renderLabel"
    | "renderSeparator"
    | "renderSkeleton"
    | "renderMeter"
    | "renderProgress",
): Promise<string> {
  if (fixture === undefined) {
    throw new Error("the SSR fixture was not loaded");
  }
  const render = fixture[name] as () => string;
  return render();
}

describe("SSR", () => {
  it("server-renders a kbd chord with real markup and no listeners", async () => {
    const html = await renderFixture("renderKbd");
    expect(html).toContain("<kbd");
    expect(html).toContain('data-slot="kbd"');
    expect(html).toContain('data-keys="2"');
    expect(html).toContain('aria-label="Control K"');
    expect(html).toContain('data-slot="kbd-key"');
    expect(html).toContain('data-slot="kbd-separator"');
    expect(html).not.toContain("on:click");
  });

  it("server-renders a single key as text", async () => {
    const html = await renderFixture("renderKbdSingle");
    expect(html).toContain(">Esc</kbd>");
    expect(html).not.toContain("aria-label");
  });

  it("server-renders a required label with its marker", async () => {
    const html = await renderFixture("renderLabel");
    expect(html).toContain('for="email"');
    expect(html).toContain('data-required-marker=""');
    expect(html).toContain(">Email<");
    expect(html).toContain(">*</span>");
  });

  it("server-renders a decorative separator with no ARIA role", async () => {
    const html = await renderFixture("renderSeparator");
    expect(html).toContain('data-slot="separator"');
    expect(html).toContain('role="none"');
    expect(html).not.toContain("aria-orientation");
    expect(html).not.toContain("aria-label");
  });

  it("server-renders a skeleton's lines hidden from the tree", async () => {
    const html = await renderFixture("renderSkeleton");
    expect(html).toContain('data-slot="skeleton"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('style="width: 80%"');
    expect(html.match(/data-slot="skeleton-line"/gu)).toHaveLength(3);
  });

  it("server-renders a meter's range and state", async () => {
    const html = await renderFixture("renderMeter");
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuenow="75"');
    expect(html).toContain('data-state="optimal"');
    expect(html).toContain('data-part="bar"');
    expect(html).toContain('data-part="label"');
  });

  it("server-renders a progress bar's value", async () => {
    const html = await renderFixture("renderProgress");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="40"');
    expect(html).toContain('data-part="value"');
    expect(html).toContain("40%");
  });
});
