// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@bevelo/react/accordion"
import { createRoot } from "react-dom/client"
import { mountWhenAsked, perfSize } from "../../../tests/fixtures/perf"

// An accordion of N items, like a long FAQ.
// Every item starts closed. With ?found, closed panels stay in the page for
// find in page.
const items = Array.from({ length: perfSize(200) }, (_, index) => index)
const found = new URLSearchParams(location.search).has("found")

function Fixture() {
  return (
    <div
      className="fixture"
      style={{ flexDirection: "column", alignItems: "start" }}
    >
      <button>Before</button>
      <Accordion className="accordion" hiddenUntilFound={found}>
        {items.map((index) => (
          <AccordionItem
            key={index}
            className="accordion-item"
            value={`item-${index}`}
          >
            <AccordionHeader className="accordion-header">
              <AccordionTrigger className="accordion-trigger">
                Question {index + 1}
              </AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel className="accordion-panel">
              Answer {index + 1}
            </AccordionPanel>
          </AccordionItem>
        ))}
      </Accordion>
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
  component: "accordions-perf",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: accordions-perf",
  source: "source-kit:apps/playground/src/fixtures/accordions-perf/react.tsx",
};
