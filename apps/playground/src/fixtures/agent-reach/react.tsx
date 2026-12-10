// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { Button } from "@bevelo/react/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react/dialog"
import { Input } from "@bevelo/react/input"
import { Meter } from "@bevelo/react/meter"
import {
  Slider,
  SliderControl,
  SliderThumb,
  SliderTrack,
} from "@bevelo/react/slider"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { agentReachFixture } from "../../../tests/fixtures/agent-reach"

const { shown, hidden, inert, contents, dialog } = agentReachFixture

function Controls({
  name,
  onAction,
}: {
  name: string
  onAction: (action: string) => void
}) {
  return (
    <>
      <Input
        aria-label={`${name} field`}
        onChange={() => onAction(`${name} set`)}
      />
      <Button onClick={() => onAction(`${name} pressed`)}>
        {`${name} button`}
      </Button>
    </>
  )
}

function Fixture() {
  const [action, setAction] = React.useState("")
  return (
    <div className="fixture">
      <button>Before</button>
      <section>
        <Controls name={shown} onAction={setAction} />
      </section>
      {hidden.map(({ name, props }) =>
        name === "Details" ? (
          <details key={name}>
            <summary>More</summary>
            <Controls name={name} onAction={setAction} />
          </details>
        ) : (
          <section key={name} {...props}>
            <Controls name={name} onAction={setAction} />
          </section>
        )
      )}
      <section inert>
        <Controls name={inert} onAction={setAction} />
      </section>
      <Meter
        aria-label={contents.shown}
        value={42}
        style={{ display: "contents" }}
      >
        <span>42</span>
      </Meter>
      <Meter
        aria-label={contents.hidden}
        value={42}
        style={{ display: "contents" }}
      >
        <span hidden>42</span>
      </Meter>
      <Slider
        aria-label={contents.inert}
        defaultValue={20}
        onChange={() => setAction(`${contents.inert} set`)}
        style={{ display: "contents" }}
      >
        <div inert>
          <SliderControl>
            <SliderTrack className="slider-track">
              <SliderThumb className="slider-thumb" />
            </SliderTrack>
          </SliderControl>
        </div>
      </Slider>
      <Dialog>
        <DialogTrigger>{dialog.trigger}</DialogTrigger>
        <DialogContent className="dialog">
          <DialogTitle className="title">{dialog.title}</DialogTitle>
          <Controls name={dialog.name} onAction={setAction} />
          <DialogClose>Close</DialogClose>
        </DialogContent>
      </Dialog>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>
  )
}

export { Fixture, mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "agent-reach",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: agent-reach",
  source: "source-kit:apps/playground/src/fixtures/agent-reach/react.tsx",
};
