type $$ComponentProps = {
    value?: number;
    min?: number;
    max?: number;
    label?: string;
    valueText?: string;
    showValue?: boolean;
    showLabel?: boolean;
    [key: string]: unknown;
};
declare const Progress: import("svelte").Component<$$ComponentProps, {}, "">;
type Progress = ReturnType<typeof Progress>;
export default Progress;
