// A card: a titled surface with a body, header actions and a footer.
//
// `children` is React content: the core component renders a content slot, so the
// host's nodes are portalled into the card body and a kit component (<Button>,
// <Badge>) can live there. `action` and `footer` are named slots: the core card
// renders each part's element and records it on `instance.slots`, so a host
// writes `action={<Button>Open</Button>}` and React mounts the button inside the
// header's action row. The description form keeps working - a Child[] list, or
// text - and one value may not mix the two.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { card } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Card = createReactComponent(card, { channels: true, slots: ["action", "footer"] });

/** Props for `Card`. */
export type CardProps = PropsOfComponent<typeof Card>;

export { CardRoot, CardAction, CardTitle, CardDescription, CardFooter, CardContent } from "./card-parts";
export type { CardRootProps } from "./card-parts";
