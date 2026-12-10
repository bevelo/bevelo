// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@bevelo/react/scroll-area"
import { createRoot } from "react-dom/client"
import {
  countRender,
  mountWhenAsked,
  perfItems,
  perfSize,
} from "../../../tests/fixtures/perf"

// A scroll area of N items for the counts specs, with its
// scrollbar always shown. The content, the thumb and every item count their
// renders.
const items = perfItems(perfSize())

function Item({ label }: { label: string }) {
  countRender("item")
  return <p className="scroll-area-item">{label}</p>
}

function Fixture() {
  return (
    <div className="fixture scroll-fixture">
      <button>Before</button>
      <ScrollArea className="scroll-area" type="always">
        <ScrollAreaViewport
          className="scroll-area-viewport"
          role="region"
          aria-label="Items"
        >
          <ScrollAreaContent
            render={(props) => {
              countRender("content")
              return <div {...props} />
            }}
          >
            {items.map((item) => (
              <Item key={item.value} label={item.label} />
            ))}
          </ScrollAreaContent>
        </ScrollAreaViewport>
        <ScrollAreaScrollbar className="scroll-area-scrollbar">
          <ScrollAreaThumb
            className="scroll-area-thumb"
            render={(props) => {
              countRender("thumb")
              return <div {...props} />
            }}
          />
        </ScrollAreaScrollbar>
      </ScrollArea>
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
  component: "scroll-area-perf",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: scroll-area-perf",
  source: "source-kit:apps/playground/src/fixtures/scroll-area-perf/react.tsx",
};
