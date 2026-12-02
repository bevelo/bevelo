import { StrictMode, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { buttonPrimitive, switchPrimitive } from "@bevelo/core";
import { createParts } from "@bevelo/react/headless";
import "./headless.css";

// Exactly the UI SDK shape: a primitive and the tags its parts render as.
// Everything below is host-owned React; core supplies state, attrs and api.
const Switch = createParts(switchPrimitive, {
  root: "button",
  thumb: "span",
});

const Button = createParts(buttonPrimitive, {
  root: "button",
});

const SWITCH_CODE = `const Switch = createParts(switchPrimitive, {
  root: "button",
  thumb: "span",
});

<Switch.Root defaultChecked onChange={setChecked}>
  <Switch.Thumb />
</Switch.Root>`;

const RENDER_CODE = `<Switch.Root
  defaultChecked
  render={(props, state) => (
    <a {...props} href="#wifi" data-state={state.state}>
      {props.children}
    </a>
  )}
>
  <Switch.Thumb>{(state) => state.state}</Switch.Thumb>
</Switch.Root>`;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="hl-row">
      <span className="hl-row-label">{label}</span>
      <span className="hl-row-value">{children}</span>
    </div>
  );
}

export function HeadlessDemo(): ReactNode {
  const [wifi, setWifi] = useState(true);
  const [bluetooth, setBluetooth] = useState(false);
  const [presses, setPresses] = useState(0);

  return (
    <main className="hl-page">
      <header className="hl-header">
        <p className="hl-kicker">UI Next · headless core</p>
        <h1>Parts are host-owned. Core is state.</h1>
        <p className="hl-lede">
          No <code>view()</code>, no description tree, no DOM created by core. The primitive
          supplies <code>attrs</code>, <code>on</code>, <code>state</code> and <code>api</code>;
          React renders every element.
        </p>
      </header>

      <section className="hl-card">
        <div className="hl-card-head">
          <div>
            <h2>Switch</h2>
            <p>Root and thumb are ordinary React elements. The host picks the tags.</p>
          </div>
          <span className="hl-badge">composed</span>
        </div>

        <div className="hl-demo">
          <Switch.Root
            defaultChecked
            onChange={setWifi}
            aria-label="Wi-Fi"
            className="hl-switch"
          >
            <Switch.Thumb />
          </Switch.Root>
          <span className="hl-state" data-on={wifi ? "" : undefined}>
            Wi-Fi {wifi ? "on" : "off"}
          </span>
        </div>

        <div className="hl-demo">
          <Switch.Root
            checked={bluetooth}
            onChange={setBluetooth}
            aria-label="Bluetooth"
            className="hl-switch"
          >
            <Switch.Thumb />
          </Switch.Root>
          <span className="hl-state" data-on={bluetooth ? "" : undefined}>
            Bluetooth {bluetooth ? "on" : "off"} · controlled
          </span>
        </div>

        <pre className="hl-code">
          <code>{SWITCH_CODE}</code>
        </pre>
      </section>

      <section className="hl-card">
        <div className="hl-card-head">
          <div>
            <h2>Render delegation</h2>
            <p>
              The root can become an anchor; the thumb’s children can read the part’s real
              state. No wrapper component and no extra DOM.
            </p>
          </div>
          <span className="hl-badge">render</span>
        </div>

        <div className="hl-demo">
          <Switch.Root
            defaultChecked
            render={(props, state) => (
              <a
                {...props}
                href="#wifi"
                data-state={state.state}
                className="hl-switch hl-switch-link"
                onClick={(event) => {
                  event.preventDefault();
                  (props.onClick as ((event: unknown) => void) | undefined)?.(event);
                }}
              >
                {props.children as ReactNode}
              </a>
            )}
          >
            <Switch.Thumb>{(state) => <span className="hl-thumb-text">{String(state.state)}</span>}</Switch.Thumb>
          </Switch.Root>
          <span className="hl-state">anchor root · span thumb</span>
        </div>

        <pre className="hl-code">
          <code>{RENDER_CODE}</code>
        </pre>
      </section>

      <section className="hl-card">
        <div className="hl-card-head">
          <div>
            <h2>Button</h2>
            <p>Same model. No view, just a root part and api.</p>
          </div>
          <span className="hl-badge">primitive</span>
        </div>

        <div className="hl-demo">
          <Button.Root
            className="hl-button"
            onClick={() => setPresses((count) => count + 1)}
          >
            Press me
          </Button.Root>
          <span className="hl-state">{presses} presses</span>
        </div>

        <pre className="hl-code">
          <code>{`const Button = createParts(buttonPrimitive, { root: "button" });

<Button.Root onClick={press}>Press me</Button.Root>`}</code>
        </pre>
      </section>

      <footer className="hl-footer">
        <Row label="core">{`definePrimitive({ options, state, api, slots })`}</Row>
        <Row label="react">{`createParts(primitive, { root, thumb })`}</Row>
        <Row label="source">{`packages/core/src/primitive.ts`}</Row>
      </footer>
    </main>
  );
}

/** Mount the headless composition demo at /?headless. */
export function renderHeadless(root: HTMLElement): void {
  document.documentElement.dataset.view = "headless";
  createRoot(root).render(
    <StrictMode>
      <HeadlessDemo />
    </StrictMode>,
  );
}
