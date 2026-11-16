// A card: a titled surface with a body, header actions and a footer.
//
// `children` is React content: the core component renders a content slot, so the
// host's nodes are portalled into the card body and a kit component (<Button>,
// <Badge>) can live there. `action` and `footer` are description-list props with
// no slot of their own, so a host writes them with `toChildren(...)` from
// ./children - the module that also owns the refusal message.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { card } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const Card = createReactComponent(card, { channels: true });

/** Props for `Card`. */
export type CardProps = PropsOfComponent<typeof Card>;
