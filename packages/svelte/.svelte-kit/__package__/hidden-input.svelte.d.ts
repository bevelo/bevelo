import type { PrimitivePart, PartAddress } from "@bevelo/core";
import type { PrimitiveHandle } from "./headless.svelte";
type $$ComponentProps = {
    part: PrimitivePart<{
        checked?: boolean;
        indeterminate?: boolean;
    }> | undefined;
    handle: PrimitiveHandle<unknown>;
    name?: string;
    address?: PartAddress;
};
declare const HiddenInput: import("svelte").Component<$$ComponentProps, {}, "">;
type HiddenInput = ReturnType<typeof HiddenInput>;
export default HiddenInput;
