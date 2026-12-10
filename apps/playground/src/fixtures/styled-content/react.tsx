// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import * as React from "react"
import { createRoot } from "react-dom/client"
import {
  Select,
  SelectContent,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@bevelo/react/select"
import { styledContentFixture as f } from "../../../tests/fixtures/styled-content"

function StyledSelectContent() {
  return <SelectContent className="popup styled" />
}

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Select items={f.items} defaultOpen>
        <SelectLabel>{f.label}</SelectLabel>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <StyledSelectContent />
      </Select>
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
  component: "styled-content",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: styled-content",
  source: "source-kit:apps/playground/src/fixtures/styled-content/react.tsx",
};
