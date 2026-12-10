// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@bevelo/react/combobox"
import { createRoot } from "react-dom/client"
import { countRender, perfItems, perfSize } from "../../../tests/fixtures/perf"

// A long combobox for the counts specs. Every other option
// reads `highlighted` in its render function, so specs can tell plain
// options' renders from watched ones.
const items = perfItems(perfSize())

function Fixture() {
  return (
    <div className="fixture">
      <button>Before</button>
      <Combobox>
        <ComboboxInput aria-label="Search" className="input" />
        <ComboboxContent className="popup list-popup">
          <ComboboxList>
            {items.map((item, index) =>
              index % 2 ? (
                <ComboboxItem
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
                </ComboboxItem>
              ) : (
                <ComboboxItem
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
                </ComboboxItem>
              )
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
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
  component: "combobox-perf",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: combobox-perf",
  source: "source-kit:apps/playground/src/fixtures/combobox-perf/react.tsx",
};
