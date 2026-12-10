// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import { createTabsController } from "@bevelo/react/tabs";
import {
  Tabs,
  TabsIndicator,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@bevelo/react/tabs"
import * as React from "react"
import { createRoot } from "react-dom/client"
import { indicatorOptions, tabsOptions } from "../../../tests/fixtures/page"
import { tabsFixture } from "../../../tests/fixtures/tabs"

const controller = createTabsController()

function Fixture() {
  const [action, setAction] = React.useState("")
  const { cancel, keepMounted, ...options } = tabsOptions()
  return (
    <div className="fixture">
      <button>Before</button>
      <Tabs
        className="tabs"
        controller={controller}
        {...options}
        mountAllPanels={keepMounted}
        onChange={(value, details) => {
          if (value === cancel) {
            return details.cancel()
          }
          setAction(value)
        }}
      >
        <TabsList className="tablist" aria-label={tabsFixture.label}>
          {tabsFixture.tabs.map((tab) => (
            <TabsTab
              key={tab.value}
              className="tab"
              value={tab.value}
              disabled={tab.disabled}
            >
              {tab.label}
            </TabsTab>
          ))}
          <TabsIndicator className="indicator" {...indicatorOptions()} />
        </TabsList>
        {tabsFixture.tabs.map((tab) => (
          <TabsPanel key={tab.value} className="panel" value={tab.value}>
            {tab.content}
            {tab.field && (
              <label>
                {" "}
                {tab.field} <input type="password" />
              </label>
            )}
          </TabsPanel>
        ))}
      </Tabs>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <button onClick={() => controller.select("notifications")}>
        Show notifications
      </button>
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
  component: "sdk-tabs",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: tabs",
  source: "source-kit:apps/playground/src/fixtures/tabs/react.tsx",
};
