<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitivePasswordInputOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `PasswordInput`. `value` is bindable. */
  export interface PasswordInputProps
    extends PrimitiveProps<
      PrimitivePasswordInputOptions,
      {
        /** The toggle's content while the password is masked. */
        showLabel?: string | Snippet | undefined;
        /** The toggle's content while the password is readable. */
        hideLabel?: string | Snippet | undefined;
        /** The hint shown while Caps Lock is on. */
        capsLockMessage?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `PasswordInput` on the headless path: the primitive
  // owns the reveal machine, the strength meter and the caps-lock hint; Svelte
  // owns the elements and the caret choreography — the toggle press saves the
  // selection, and the reveal swap restores it after the type flip.
  import { passwordInputPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let {
    value = $bindable(),
    showLabel = "Show",
    hideLabel = "Hide",
    capsLockMessage = "Caps Lock is on.",
    ...rest
  }: PasswordInputProps = $props();

  const split = $derived(splitOptions(passwordInputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(passwordInputPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value,
      onChange: (next: string) => {
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const control = $derived(handle.part("control"));
  const toggle = $derived(handle.part("toggle"));
  const strength = $derived(handle.part("strength"));
  const capsLock = $derived(handle.part("caps-lock"));
  const hint = $derived(handle.part("hint"));
  const hintState = $derived(hint?.state as { text?: string } | undefined);
  const state = $derived(handle.state as { shown?: boolean });
  const toggleContent = $derived(state.shown === true ? hideLabel : showLabel);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if control}<svelte:element this={control.tag} use:bindPartAction={{ handle, name: "control", revision: handle.revision }} {...partProps(control)}></svelte:element>{/if}{#if toggle}<svelte:element this={toggle.tag} use:bindPartAction={{ handle, name: "toggle", revision: handle.revision }} {...partProps(toggle)}>{#if typeof toggleContent === "function"}{@render toggleContent()}{:else}{toggleContent}{/if}</svelte:element>{/if}{#if strength}<svelte:element this={strength.tag} {...partProps(strength)}>{#each [0, 1, 2, 3] as index (index)}{@const bar = handle.part("strength-level", { index })}{#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}{/each}</svelte:element>{/if}{#if capsLock}<svelte:element this={capsLock.tag} {...partProps(capsLock)}>{#if typeof capsLockMessage === "function"}{@render capsLockMessage()}{:else}{capsLockMessage}{/if}</svelte:element>{/if}{#if hint}<svelte:element this={hint.tag} {...partProps(hint)}>{hintState?.text ?? ""}</svelte:element>{/if}</svelte:element>
{/if}
