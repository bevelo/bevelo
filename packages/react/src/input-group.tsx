// An input group: a control with an addon on either side and an optional trailing button.
//
// `children` is the control itself, portalled into the group's content slot, so
// a React <Input>, <NativeSelect> or <Textarea> sits between the addons. The
// trailing button is core's own button, mounted by the group, so its press
// arrives as `onButtonClick`.
//
// @experimental — the core primitive is new; the shape may change in any minor
// release.

import { inputGroup } from "@ui-kit/core";
import { createReactComponent } from "./component";
import type { PropsOfComponent } from "./component";

export const InputGroup = createReactComponent(inputGroup, { channels: true });

/** Props for `InputGroup`. */
export type InputGroupProps = PropsOfComponent<typeof InputGroup>;

export { InputGroupRoot, InputGroupAddonStart, InputGroupControl, InputGroupAddonEnd, InputGroupButton } from "./input-group-parts";
export type { InputGroupRootProps } from "./input-group-parts";
