// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@bevelo/react/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@bevelo/react/select"
import * as React from "react"
import { createRoot } from "react-dom/client"

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Dialog container={document.body} presentation="sheet">
        <DialogTrigger>Open filters</DialogTrigger>
        <DialogContent
          className="popup"
          style={{ height: "60dvh", width: "100%" }}
        >
          <DialogTitle>Filters</DialogTitle>
          <Select presentation="sheet" defaultValue="all">
            <SelectTrigger aria-label="Date range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="popup" style={{ width: "100%" }}>
              <SelectItem value="all">All time</SelectItem>
              <SelectItem value="week">Last 7 days</SelectItem>
            </SelectContent>
          </Select>
        </DialogContent>
      </Dialog>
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
  component: "dialog-nested-sheet",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: dialog-nested-sheet",
  source: "source-kit:apps/playground/src/fixtures/dialog-nested-sheet/react.tsx",
};
