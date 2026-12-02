import type { Snippet } from "svelte";
import type { Child } from "@bevelo/core";
type $$ComponentProps = Record<string, unknown> & {
    children?: Snippet | readonly Child[];
};
declare const ScrollArea: import("svelte").Component<$$ComponentProps, {}, "">;
type ScrollArea = ReturnType<typeof ScrollArea>;
export default ScrollArea;
