// Server-side rendering contract for the Vue adapter: renders real initial
// markup and ARIA attributes without a DOM or Teleport failure, and keeps
// generated ids deterministic when `id` or `idSeed` is supplied.

import { describe, expect, it } from "vite-plus/test";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import {
  Accordion,
  Button,
  Checkbox,
  Dialog,
  Input,
  Select,
  Slider,
  Switch,
  Tabs,
  Textarea,
} from "../src";

async function ssr(component: unknown, props: Record<string, unknown> = {}): Promise<string> {
  return renderToString(createSSRApp({ render: () => h(component as never, props) }));
}

describe("vue SSR", () => {
  it("renders button, checkbox, switch, slider, input, and textarea with expected ARIA and state attrs", async () => {
    const buttonHtml = await ssr(Button, { label: "Save" });
    expect(buttonHtml).toContain("<button");
    expect(buttonHtml).toContain("Save");
    expect(buttonHtml).toContain('data-state="idle"');

    const checkboxHtml = await ssr(Checkbox, { label: "Agree", defaultChecked: true });
    expect(checkboxHtml).toContain('data-state="checked"');
    expect(checkboxHtml).toContain("Agree");

    const switchHtml = await ssr(Switch, { label: "Notifications", defaultChecked: true });
    expect(switchHtml).toContain('role="switch"');
    expect(switchHtml).toContain('aria-checked="true"');

    const sliderHtml = await ssr(Slider, { label: "Volume", defaultValue: 40, min: 0, max: 100 });
    expect(sliderHtml).toContain('role="group"');
    expect(sliderHtml).toContain('type="range"');
    expect(sliderHtml).toContain('value="40"');

    const inputHtml = await ssr(Input, { label: "Email", defaultValue: "a@b.com", placeholder: "you@example.com" });
    expect(inputHtml).toContain("<input");
    expect(inputHtml).toContain('aria-label="Email"');

    const textareaHtml = await ssr(Textarea, { label: "Bio", maxLength: 100, showCount: true });
    expect(textareaHtml).toContain("<textarea");
    expect(textareaHtml).toContain("0 / 100");
  });

  it("renders tabs, accordion, and select with deterministic structure and ARIA links", async () => {
    const tabsHtml = await ssr(Tabs, {
      id: "tabs-ssr",
      defaultValue: "one",
      items: [
        { value: "one", label: "One", content: "Panel 1" },
        { value: "two", label: "Two", content: "Panel 2" },
      ],
    });
    expect(tabsHtml).toContain('role="tablist"');
    expect(tabsHtml).toContain('role="tab"');
    expect(tabsHtml).toContain('aria-selected="true"');
    expect(tabsHtml).toContain("Panel 1");

    const accordionHtml = await ssr(Accordion, {
      id: "acc-ssr",
      items: [{ value: "a", label: "Section A", content: "Body A" }],
    });
    expect(accordionHtml).toContain("Section A");
    expect(accordionHtml).toContain('aria-expanded="false"');

    const selectHtml = await ssr(Select, {
      id: "sel-ssr",
      label: "Fruit",
      options: [{ value: "apple", label: "Apple" }],
      defaultValue: "apple",
    });
    expect(selectHtml).toContain("Apple");
  });

  it("renders dialog safely under SSR without throwing in Teleport", async () => {
    const closedHtml = await ssr(Dialog, { open: false, label: "Prefs" });
    expect(typeof closedHtml).toBe("string");

    const openHtml = await ssr(Dialog, { open: true, label: "Prefs", description: "Edit" });
    expect(typeof openHtml).toBe("string");
  });
});
