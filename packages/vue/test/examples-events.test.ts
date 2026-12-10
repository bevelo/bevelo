// The Vue examples listen with `@event` and bind with `v-model`, and every
// event or model they use is one the component declares, as an emit or as an
// `onX` function prop (a press handler whose returned promise matters). An
// undeclared listener would fall through to the root element as a native
// listener and silently never fire.

import { expect, it } from "vite-plus/test";
import * as Vue from "../src/index";

const EXAMPLES = import.meta.glob<string>("../../../examples/components/*/vue/*.vue", {
  eager: true,
  query: "?raw",
  import: "default",
});

function camel(name: string): string {
  return name.replace(/-([a-z])/gu, (_match, letter: string) => letter.toUpperCase());
}

it("examples use only declared events and models, never callback props", () => {
  const problems: string[] = [];
  let checked = 0;
  for (const [path, source] of Object.entries(EXAMPLES)) {
    const template = source.slice(source.indexOf("<template>"));
    for (const tag of template.matchAll(/<([A-Z][A-Za-z]*)\b((?:"[^"]*"|[^>"])*?)\/?>/gsu)) {
      const component = (Vue as unknown as Record<string, { readonly emits?: object; readonly props?: object }>)[tag[1]!];
      if (component === undefined) continue;
      const emits = Object.keys(component.emits ?? {});
      const props = Object.keys(component.props ?? {});
      for (const use of tag[2]!.matchAll(/(?:@([a-z:-]+)|v-model(?::([a-zA-Z]+))?)=/gu)) {
        const event = use[1] !== undefined ? camel(use[1]) : `update:${use[2] ?? "modelValue"}`;
        checked += 1;
        const handlerProp = `on${event.charAt(0).toUpperCase()}${event.slice(1)}`;
        if (!emits.includes(event) && !props.includes(handlerProp)) problems.push(`${path}: <${tag[1]}> does not emit ${event}`);
      }
      for (const prop of tag[2]!.matchAll(/:on-([a-z-]+)=/gu)) {
        problems.push(`${path}: <${tag[1]}> passes :on-${prop[1]} as a prop`);
      }
    }
  }
  expect(problems).toEqual([]);
  expect(checked).toBeGreaterThan(100);
});
