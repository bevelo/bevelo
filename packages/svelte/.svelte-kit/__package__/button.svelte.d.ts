import type { Child } from "@bevelo/core";
type $$ComponentProps = {
    label?: string;
    disabled?: boolean;
    focusableWhenDisabled?: boolean;
    type?: string;
    variant?: string;
    children?: import("svelte").Snippet | readonly Child[];
    onclick?: unknown;
    onpress?: unknown;
    onClick?: unknown;
    onPress?: unknown;
    [key: string]: unknown;
};
declare const Button: import("svelte").Component<$$ComponentProps, {}, "">;
type Button = ReturnType<typeof Button>;
export default Button;
