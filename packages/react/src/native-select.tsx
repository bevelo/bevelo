// A native select: the browser's own dropdown with the kit's label and styling.
//
// The options are data (`options`, `value`/`defaultValue`), because the element
// is a real <select> and the browser paints the list. `onChange` is the
// canonical name and `onValueChange` its alias, derived from the schema's own
// declaration, so no event map is needed here.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { nativeSelect } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const NativeSelect = createReactComponent(nativeSelect, { channels: true });

/** Props for `NativeSelect`. */
export type NativeSelectProps = PropsOfComponent<typeof NativeSelect>;

export { NativeSelectRoot, NativeSelectIcon } from "./native-select-parts";
export type { NativeSelectRootProps } from "./native-select-parts";
