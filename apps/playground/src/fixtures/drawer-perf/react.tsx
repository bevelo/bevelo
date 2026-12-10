// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@bevelo/react/drawer"
import { createRoot } from "react-dom/client"
import { drawerOptions } from "../../../tests/fixtures/drawer"
import { perfItems, perfSize } from "../../../tests/fixtures/perf"

// A drawer whose content has many lines, for the counts specs. ?driver picks its driver.
const items = perfItems(perfSize())

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Drawer {...drawerOptions()}>
        <DrawerTrigger>Open</DrawerTrigger>
        <DrawerBackdrop className="drawer-backdrop" />
        <DrawerContent className="drawer">
          <DrawerTitle className="title">Drawer</DrawerTitle>
          {items.map((item) => (
            <p key={item.value}>{item.label}</p>
          ))}
          <DrawerClose>Close</DrawerClose>
        </DrawerContent>
      </Drawer>
      <button>After</button>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />)
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "drawer-perf",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: drawer-perf",
  source: "source-kit:apps/playground/src/fixtures/drawer-perf/react.tsx",
};
