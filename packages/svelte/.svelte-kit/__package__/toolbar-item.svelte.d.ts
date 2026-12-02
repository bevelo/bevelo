import type { Child } from "@bevelo/core";
type $$ComponentProps = {
    item: {
        value: string;
        kind?: string;
        label?: string;
        icon?: readonly Child[];
        items?: readonly never[];
    };
    partOf: (name: string, scope: string) => {
        tag: string;
        attrs: Record<string, unknown>;
        on: Record<string, unknown>;
    } | undefined;
};
declare const ToolbarItem: import("svelte").Component<$$ComponentProps, {}, "">;
type ToolbarItem = ReturnType<typeof ToolbarItem>;
export default ToolbarItem;
