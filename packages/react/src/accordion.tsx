/**
 * @stable
 */
import { accordion } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Accordion = createReactComponent(accordion);

/** Props for `Accordion`. */
export type AccordionProps = PropsOfComponent<typeof Accordion>;
