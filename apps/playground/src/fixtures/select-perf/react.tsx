// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@bevelo/react/select"
import { createRoot } from "react-dom/client"
import {
  countRender,
  mountWhenAsked,
  perfItems,
  perfSize,
} from "../../../tests/fixtures/perf"

// A long select for the counts specs. Every other option reads
// `highlighted` in its render function, so specs can tell plain options'
// renders from watched ones.
const items = perfItems(perfSize())

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Select defaultValue={items[0].value}>
        <SelectTrigger aria-label="Pick" className="trigger">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="popup list-popup">
          {items.map((item, index) =>
            index % 2 ? (
              <SelectItem
                key={item.value}
                className="item"
                value={item.value}
                label={item.label}
                render={(props, state) => {
                  countRender("watched")
                  return (
                    <div {...props}>
                      {state.highlighted ? "→ " : ""}
                      {props.children}
                    </div>
                  )
                }}
              >
                {item.label}
              </SelectItem>
            ) : (
              <SelectItem
                key={item.value}
                className="item"
                value={item.value}
                label={item.label}
                render={(props) => {
                  countRender("plain")
                  return <div {...props} />
                }}
              >
                {item.label}
              </SelectItem>
            )
          )}
        </SelectContent>
      </Select>
      <button>After</button>
    </div>
  )
}

function mount(root: HTMLElement) {
  mountWhenAsked(root, (target) => createRoot(target).render(<Fixture />))
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "select-perf",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: select-perf",
  source: "source-kit:apps/playground/src/fixtures/select-perf/react.tsx",
};
