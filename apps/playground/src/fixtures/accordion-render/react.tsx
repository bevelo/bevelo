// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@bevelo/react/accordion"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { describeValue } from "../../../tests/fixtures/accordion"

function Fixture() {
  const [action, setAction] = React.useState("")
  return (
    <div className="fixture">
      <button>Before</button>
      <Accordion
        className="accordion"
        defaultValue={["overview"]}
        onChange={(value) => setAction(describeValue(value))}
      >
        <AccordionItem
          value="overview"
          className={(state) =>
            `accordion-item ${state.open ? "is-open" : "is-closed"}`
          }
        >
          <AccordionHeader className="accordion-header" render={<h2 />}>
            <AccordionTrigger
              className="accordion-trigger"
              render={(props, state) => (
                <button {...props}>
                  {props.children}
                  <span aria-hidden> {state.open ? "−" : "+"}</span>
                  <span className="index" hidden>
                    {state.index}
                  </span>
                </button>
              )}
            >
              Overview
            </AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel className="accordion-panel" render={<section />}>
            The overview panel.
          </AccordionPanel>
        </AccordionItem>
        <AccordionItem value="details" className="accordion-item">
          <AccordionHeader className="accordion-header">
            <AccordionTrigger className="accordion-trigger" render={<div />}>
              Details
            </AccordionTrigger>
          </AccordionHeader>
          <AccordionPanel className="accordion-panel">
            The details panel.
          </AccordionPanel>
        </AccordionItem>
      </Accordion>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
    </div>
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(<Fixture />)
}

export { mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "accordion-render",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: accordion-render",
  source: "source-kit:apps/playground/src/fixtures/accordion-render/react.tsx",
};
