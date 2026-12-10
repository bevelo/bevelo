// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  Tabs,
  TabsIndicator,
  TabsList,
  TabsPanel,
  TabsTab,
  createTabsController,
} from "@bevelo/react/tabs";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  indicatorOptions,
  tabsFixture,
  tabsOptions,
} from "../../../../../e2e/conformance/fixtures/tabs";
import "./styles.css";

const controller = createTabsController();

function Fixture() {
  const [action, setAction] = React.useState("");
  const { cancel, mountAllPanels, activationMode, defaultValue, ...options } = tabsOptions();
  return (
    <div className="fixture">
      <button>Before</button>
      <div className="tabs">
        <Tabs
          controller={controller}
          {...options}
          {...(defaultValue === undefined ? {} : { defaultValue })}
          {...(activationMode === undefined ? {} : { activationMode })}
          mountAllPanels={mountAllPanels}
          onChange={(value, details) => {
            if (value === cancel) {
              return details.cancel();
            }
            setAction(value ?? "");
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
      </div>
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <button onClick={() => controller.select("notifications")}>
        Show notifications
      </button>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { mount };
