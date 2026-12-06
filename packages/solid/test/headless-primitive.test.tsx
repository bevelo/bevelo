// The Solid headless adapter's contract.
//
// These tests assert what the adapter promises a host: the primitive's own
// element is the one on screen (no adapter container), its attributes and
// listeners are on that element, host props merge instead of replacing, a
// repeated part can be addressed, a portal still follows state, and a server
// render produces real markup. The last block compiles the same adapter for SSR
// through a throwaway Vite server, because the suite itself runs the DOM
// transform (the rest of the suite renders into jsdom).

import { createSignal } from "solid-js";
import type { JSX } from "solid-js";
import { render } from "solid-js/web";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { createServer, defaultServerConditions } from "vite-plus";
import solid from "vite-plugin-solid";
import { buttonPrimitive, definePrimitive, setLayerRoot, switchPrimitive } from "@bevelo/core";
import { createParts, usePart, usePrimitive } from "../src/headless";

let container: HTMLDivElement | undefined;
let dispose: (() => void) | undefined;

function renderView(node: () => JSX.Element): HTMLDivElement {
  container = document.createElement("div");
  document.body.append(container);
  dispose = render(node, container);
  return container;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = "";
  container = undefined;
  setLayerRoot(undefined);
});

function control(root: ParentNode, selector: string): HTMLElement {
  const element = root.querySelector<HTMLElement>(selector);
  if (element === null) {
    throw new Error(`expected to find \`${selector}\` inside the container`);
  }
  return element;
}

const Button = createParts(buttonPrimitive, { root: "button" });
const Switch = createParts(switchPrimitive, { root: "button", thumb: "span" });

// A primitive that repeats one part name, so index/scope have something to
// select. The kernel never interprets either; the slot sees them as an address.
const starPrimitive = definePrimitive<
  { count?: number },
  { count: number },
  Record<string, never>
>({
  name: "stars",
  defaults: { count: 3 },
  optionNames: ["count"],
  state: (options) => ({ count: options.count ?? 3 }),
  slots: (state) => ({
    root: {
      tag: "div",
      attrs: () => ({ "data-count": String(state.count), class: "kit" }),
    },
    star: {
      tag: "span",
      attrs: (_current, _options, address) => ({
        "data-index": String(address.index ?? 0),
        ...(address.scope === undefined ? {} : { "data-scope": address.scope }),
      }),
      state: (_current, _options, address) => ({
        index: address.index,
        scope: address.scope,
      }),
    },
  }),
});
const Stars = createParts(starPrimitive, { root: "div", star: "span" });

// A primitive with a part that only exists some of the time, so the Show the
// adapter builds for an optional part is exercised.
const disclosurePrimitive = definePrimitive<
  { open?: boolean },
  { open: boolean },
  { toggle(): void }
>({
  name: "disclosure",
  defaults: { open: false },
  optionNames: ["open"],
  state: (options) => ({ open: options.open === true }),
  api: ({ get, set }) => ({
    toggle() {
      set({ open: !get().open });
    },
  }),
  slots: () => ({
    root: {
      tag: "div",
      attrs: (current) => ({ "data-open": current.open ? "true" : "false" }),
      on: (_current, _options, ctx) => ({ click: () => ctx.api.toggle() }),
    },
    panel: {
      tag: "section",
      when: (current) => current.open,
      attrs: () => ({ "data-part": "panel" }),
    },
  }),
});
const Disclosure = createParts(disclosurePrimitive, { root: "div", panel: "section" });

// A primitive that asks the adapter for an id seed, the way a component with
// generated ids does.
const idPrimitive = definePrimitive<
  { idSeed?: string },
  { idSeed: string },
  Record<string, never>
>({
  name: "id-probe",
  optionNames: ["idSeed"],
  state: (options) => ({ idSeed: options.idSeed ?? "" }),
  slots: (state) => ({
    root: { tag: "span", attrs: () => ({ "data-id-seed": state.idSeed }) },
  }),
});
const IdProbe = createParts(idPrimitive, { root: "span" });

describe("createParts", () => {
  it("renders the primitive's own element with no adapter container", () => {
    let presses = 0;
    const view = renderView(() => (
      <Button.Root
        onClick={() => {
          presses += 1;
        }}
      >
        Save
      </Button.Root>
    ));
    const button = control(view, "button");
    expect(view.firstElementChild).toBe(button);
    expect(button.textContent).toBe("Save");
    expect(button.getAttribute("data-state")).toBe("idle");
    expect(button.hasAttribute("aria-busy")).toBe(false);
    button.click();
    expect(presses).toBe(1);
    // A synchronous press settles in the same gesture, so the machine is idle
    // again — `pending` is only visible while an async handler is in flight.
    expect(button.getAttribute("data-state")).toBe("idle");
  });

  it("composes a switch from host-owned root and thumb", () => {
    const changes: boolean[] = [];
    const view = renderView(() => (
      <Switch.Root
        defaultChecked
        onChange={(checked) => {
          changes.push(checked);
        }}
      >
        <Switch.Thumb />
      </Switch.Root>
    ));
    const root = control(view, 'button[role="switch"]');
    const thumb = control(view, 'span[data-part="thumb"]');
    expect(root.getAttribute("aria-checked")).toBe("true");
    expect(thumb.getAttribute("data-state")).toBe("on");
    root.click();
    expect(root.getAttribute("aria-checked")).toBe("false");
    expect(thumb.getAttribute("data-state")).toBe("off");
    expect(changes).toEqual([false]);
  });

  it("lets the host choose the tag and take over the element with render", () => {
    const view = renderView(() => (
      <Switch.Root defaultChecked>
        <Switch.Thumb
          tag="i"
          render={(props, state) => (
            <i {...props} data-host-state={String(state.state)} />
          )}
        />
      </Switch.Root>
    ));
    const thumb = control(view, 'i[data-part="thumb"]');
    expect(thumb.getAttribute("data-host-state")).toBe("on");
    expect(view.querySelector('span[data-part="thumb"]')).toBeNull();
    control(view, 'button[role="switch"]').click();
    expect(thumb.getAttribute("data-host-state")).toBe("off");
  });

  it("passes the part state to function children", () => {
    const view = renderView(() => (
      <Switch.Root defaultChecked>
        {(state) => <b data-child-state={String(state.state)}>{String(state.state)}</b>}
      </Switch.Root>
    ));
    const child = control(view, "b");
    expect(child.textContent).toBe("on");
    expect(child.getAttribute("data-child-state")).toBe("on");
    control(view, 'button[role="switch"]').click();
    expect(child.textContent).toBe("off");
    expect(child.getAttribute("data-child-state")).toBe("off");
  });

  it("delivers the primitive's listeners natively, not through delegation", () => {
    const view = renderView(() => <Switch.Root />);
    const root = control(view, 'button[role="switch"]');
    expect(root.getAttribute("aria-checked")).toBe("false");
    // keydown is one of Solid's delegated types; a non-bubbling event would
    // never reach a document-level listener. The adapter uses `on:keydown`, so
    // it fires on the element itself.
    root.dispatchEvent(new KeyboardEvent("keydown", { key: " " }));
    expect(root.getAttribute("aria-checked")).toBe("true");
  });

  it("chains a host listener after the primitive's own", () => {
    const hostClicks = vi.fn();
    const view = renderView(() => <Switch.Root onClick={hostClicks} />);
    const root = control(view, 'button[role="switch"]');
    root.click();
    expect(hostClicks).toHaveBeenCalledTimes(1);
    expect(root.getAttribute("aria-checked")).toBe("true");
  });

  it("joins a host class onto the primitive's instead of replacing it", () => {
    const view = renderView(() => (
      <Stars.Root class="host">
        <Stars.Star index={0} />
      </Stars.Root>
    ));
    expect(control(view, "div").className).toBe("kit host");
  });

  it("portals a part into core's layer root and keeps it live", () => {
    const layer = document.createElement("div");
    document.body.append(layer);
    setLayerRoot(layer);

    const view = renderView(() => (
      <Switch.Root defaultChecked>
        <Switch.Thumb portal />
      </Switch.Root>
    ));
    const root = control(view, 'button[role="switch"]');
    expect(view.querySelector('[data-part="thumb"]')).toBeNull();
    const thumb = control(layer, 'span[data-part="thumb"]');
    expect(thumb.getAttribute("data-state")).toBe("on");
    root.click();
    expect(thumb.getAttribute("data-state")).toBe("off");
  });

  it("renders a part only while the primitive's when() says so", () => {
    const view = renderView(() => (
      <Disclosure.Root>
        <Disclosure.Panel />
      </Disclosure.Root>
    ));
    const root = control(view, "div");
    expect(root.getAttribute("data-open")).toBe("false");
    expect(view.querySelector('section[data-part="panel"]')).toBeNull();
    root.click();
    expect(root.getAttribute("data-open")).toBe("true");
    expect(control(view, 'section[data-part="panel"]')).not.toBeNull();
    root.click();
    expect(view.querySelector('section[data-part="panel"]')).toBeNull();
  });

  it("forwards a host ref to the part's element", () => {
    const refs: unknown[] = [];
    const view = renderView(() => (
      <Switch.Root>
        <Switch.Thumb
          ref={(element: unknown) => {
            refs.push(element);
          }}
        />
      </Switch.Root>
    ));
    expect(refs).toContain(control(view, 'span[data-part="thumb"]'));
  });

  it("selects a repetition with index and scope", () => {
    const view = renderView(() => (
      <Stars.Root count={3}>
        <Stars.Star tag="b" index={0} />
        <Stars.Star
          index={1}
          scope="row-a"
          render={(props, state) => (
            <i {...props} data-host-index={String(state.index)} />
          )}
        />
        <Stars.Star index={2} />
      </Stars.Root>
    ));
    expect(control(view, 'b[data-index="0"]')).not.toBeNull();
    expect(control(view, 'span[data-index="2"]')).not.toBeNull();
    const overridden = control(view, "i[data-index]");
    expect(overridden.getAttribute("data-index")).toBe("1");
    expect(overridden.getAttribute("data-host-index")).toBe("1");
    expect(overridden.getAttribute("data-scope")).toBe("row-a");
    expect(view.querySelector('span[data-scope="row-a"]')).toBeNull();
  });

  it("follows a changed option without recreating the element", () => {
    const [disabled, setDisabled] = createSignal(false);
    const presses = vi.fn();
    const view = renderView(() => (
      <div>
        <button data-host type="button" onclick={() => setDisabled(true)}>
          host
        </button>
        <Button.Root disabled={disabled()} onClick={presses}>
          Go
        </Button.Root>
      </div>
    ));
    const button = control(view, "div > button[data-state]");
    expect(button.hasAttribute("disabled")).toBe(false);
    control(view, "[data-host]").click();
    expect(button.hasAttribute("disabled")).toBe(true);
    button.click();
    expect(presses).not.toHaveBeenCalled();
  });

  it("keeps a controlled option controlled when the prop goes away", () => {
    const changes: boolean[] = [];
    const [checked, setChecked] = createSignal<boolean | undefined>(true);
    const view = renderView(() => (
      <div>
        <button data-clear type="button" onclick={() => setChecked(undefined)}>
          clear
        </button>
        <Switch.Root
          checked={checked()}
          onChange={(next) => {
            changes.push(next);
          }}
        />
      </div>
    ));
    const root = control(view, 'button[role="switch"]');
    expect(root.getAttribute("aria-checked")).toBe("true");
    root.click();
    // The kernel refuses a write to a controlled field: the state the host owns
    // has not changed, so the element has not either.
    expect(changes).toEqual([false]);
    expect(root.getAttribute("aria-checked")).toBe("true");

    control(view, "[data-clear]").click();
    // The option was supplied once and removed; the adapter resends it as
    // undefined, and core keeps the field controlled instead of releasing it.
    root.click();
    expect(changes).toEqual([false, false]);
    expect(root.getAttribute("aria-checked")).toBe("true");

    setChecked(false);
    expect(root.getAttribute("aria-checked")).toBe("false");
  });

  it("gives a primitive that declares idSeed a stable, distinct seed", () => {
    const view = renderView(() => (
      <div>
        <IdProbe.Root />
        <IdProbe.Root />
      </div>
    ));
    const seeds = [...view.querySelectorAll<HTMLElement>("span[data-id-seed]")].map(
      (element) => element.getAttribute("data-id-seed") ?? "",
    );
    expect(seeds).toHaveLength(2);
    expect(seeds[0]).not.toBe("");
    expect(seeds[0]).not.toBe(seeds[1]);
  });

  it("uses the host's idSeed over the adapter's", () => {
    const view = renderView(() => <IdProbe.Root idSeed="host-seed" />);
    expect(control(view, "span").getAttribute("data-id-seed")).toBe("host-seed");
  });

  it("disposes the instance when Solid disposes the component", () => {
    let probe:
      | {
          subscribe(listener: () => void): () => void;
          toggle(): void;
        }
      | undefined;
    function Probe(): JSX.Element {
      const handle = usePrimitive(switchPrimitive, {});
      probe = {
        subscribe: handle.instance.subscribe,
        toggle: handle.instance.api.toggle,
      };
      return <span />;
    }
    renderView(() => <Probe />);
    const spy = vi.fn();
    probe?.subscribe(spy);
    dispose?.();
    dispose = undefined;
    probe?.toggle();
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("usePrimitive + usePart", () => {
  it("composes directly from the kernel's own elements", () => {
    function Direct(): JSX.Element {
      const handle = usePrimitive(switchPrimitive, { defaultChecked: true });
      return <>{usePart(handle, "root", { children: usePart(handle, "thumb") })}</>;
    }
    const view = renderView(() => <Direct />);
    const root = control(view, 'button[role="switch"]');
    expect(root.getAttribute("aria-checked")).toBe("true");
    expect(control(view, 'span[data-part="thumb"]').getAttribute("data-state")).toBe("on");
    root.click();
    expect(root.getAttribute("aria-checked")).toBe("false");
    expect(control(view, 'span[data-part="thumb"]').getAttribute("data-state")).toBe("off");
  });

  it("reads parts reactively through the handle accessor", () => {
    function Reader(): JSX.Element {
      const handle = usePrimitive(switchPrimitive, { defaultChecked: true });
      // Reading part() inside a JSX expression is what subscribes it: the call
      // reads the handle's revision, so the expression updates on a notify.
      return (
        <div>
          <span data-read>{String(handle.part("root")?.state.state)}</span>
          <span data-state-read>{String(handle.state().state)}</span>
          <button data-toggle type="button" onclick={() => handle.instance.api.toggle()}>
            toggle
          </button>
        </div>
      );
    }
    const view = renderView(() => <Reader />);
    expect(control(view, "[data-read]").textContent).toBe("on");
    expect(control(view, "[data-state-read]").textContent).toBe("on");
    control(view, "[data-toggle]").click();
    expect(control(view, "[data-read]").textContent).toBe("off");
    expect(control(view, "[data-state-read]").textContent).toBe("off");
  });
});

// ---------------------------------------------------------------------------
// SSR
// ---------------------------------------------------------------------------

// The slice of Vite's dev server this test uses. Typing it structurally keeps
// the package's typecheck out of `createServer`'s overload resolution (which
// crashes tsc 5.9.3 with these options) without changing what runs.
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
  // The suite's own transform generates DOM code (vite-plugin-solid keeps DOM
  // output in tests). A second, short-lived server compiles the same adapter
  // with `generate: "ssr"`, which is what a server build does.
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
  fixture = await ssr.ssrLoadModule("/test/headless-ssr.fixture.tsx");
}, 30_000);

afterAll(async () => {
  await ssr?.close();
});

async function renderFixture(name: "renderButton" | "renderSwitch" | "renderPortalledSwitch"): Promise<string> {
  if (fixture === undefined) {
    throw new Error("the SSR fixture was not loaded");
  }
  const render = fixture[name] as () => string;
  return render();
}

describe("SSR", () => {
  it("server-renders the switch with real markup", async () => {
    const html = await renderFixture("renderSwitch");
    expect(html).toContain("<button");
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('data-part="thumb"');
    expect(html).toContain('data-state="on"');
  });

  it("server-renders a button's attributes and no listeners", async () => {
    const html = await renderFixture("renderButton");
    expect(html).toContain('type="button"');
    expect(html).toContain('data-slot="button"');
    expect(html).toContain('data-state="idle"');
    expect(html).toContain(">Save</button>");
    expect(html).not.toContain("on:click");
  });

  it("has no server markup for a portalled part", async () => {
    const html = await renderFixture("renderPortalledSwitch");
    expect(html).toContain('role="switch"');
    expect(html).not.toContain('data-part="thumb"');
  });
});
