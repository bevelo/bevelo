type $$ComponentProps = Record<string, unknown> & {
    renderRow?: (index: number) => unknown;
};
declare const VirtualList: import("svelte").Component<$$ComponentProps, {}, "">;
type VirtualList = ReturnType<typeof VirtualList>;
export default VirtualList;
