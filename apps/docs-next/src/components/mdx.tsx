import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import { ComponentIndex } from "./component-index";
import { ComponentMeta } from "./component-meta";
import { ComponentNotes, ComponentTable } from "./component-table";
import { Example } from "./example";
import { PropsTable } from "./props-table";
import { Stats } from "./stats";

/**
 * The MDX components a generated component page can use. Each one reads the
 * registry, so a page cannot show an example, a key binding, a note or a prop
 * the component does not have.
 */
export function getMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...defaultMdxComponents,
    ComponentIndex,
    ComponentMeta,
    ComponentNotes,
    ComponentTable,
    Example,
    PropsTable,
    Stats,
    ...components,
  };
}
