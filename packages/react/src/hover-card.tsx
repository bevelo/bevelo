/**
 * @stable
 */
import { hoverCard } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const HoverCard = createReactComponent(hoverCard);

/** Props for `HoverCard`. */
export type HoverCardProps = PropsOfComponent<typeof HoverCard>;
