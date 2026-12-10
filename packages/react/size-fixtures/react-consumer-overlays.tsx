// A realistic packed-consumer probe for the shared overlay pair. Dialog and
// Popover share the layer stack, so measuring them together avoids counting it twice.

import { Dialog, Popover } from "@bevelo/react";

export const probe = [Dialog, Popover];
