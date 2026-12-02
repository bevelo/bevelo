<script module lang="ts">
  // @stable — follows semver.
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
        /** Refuses edits while staying focusable; lands on the native input. */
        readOnly?: boolean | undefined;
        /** Blocks form submission while empty; lands on the native input. */
        required?: boolean | undefined;
        /** Marks the native input `aria-invalid`. */
        invalid?: boolean | undefined;
        /** The native input's form field name. */
        name?: string | undefined;
        /** The id of a form elsewhere in the page that the native input joins. */
        form?: string | undefined;
        /** The native input's `autocomplete` hint, such as `current-password`. */
        autocomplete?: string | undefined;
        /** The characters became readable (`true`) or masked again (`false`). */
        onVisibleChange?: ((visible: boolean) => void) | undefined;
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
  import type { PrimitivePasswordInputApi } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let {
    value = $bindable(),
    showLabel = "Show",
    hideLabel = "Hide",
    capsLockMessage = "Caps Lock is on.",
    readOnly = false,
    required = false,
    invalid = false,
    name,
    form,
    autocomplete,
    onVisibleChange,
    ...rest
  }: PasswordInputProps = $props();

  const split = $derived(splitOptions(passwordInputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(passwordInputPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: string) => {
        value = next;
        report?.(next);
      },
    };
  }, _uid);

  let controlElement = $state<HTMLElement | undefined>();
  const read = (): { shown?: boolean; capsLock?: boolean } =>
    handle.instance.get() as { shown?: boolean; capsLock?: boolean };
  const shown = (): boolean => read().shown === true;

  /** The primitive's api plus the visibility, Caps Lock and focus verbs. */
  export function api() {
    const kernel = handle.api as PrimitivePasswordInputApi;
    return {
      ...kernel,
      getValue: () => kernel.value(),
      clear: () => kernel.setValue(""),
      isVisible: shown,
      revealed: shown,
      setVisible: (next: boolean) => (next ? kernel.reveal() : kernel.hide()),
      toggleVisible: () => kernel.toggleReveal(),
      capsLock: () => read().capsLock === true,
      focus: () => controlElement?.focus(),
    };
  }

  // The primitive keeps the visibility as state and reports no change, so the
  // wrapper watches it.
  $effect(() => {
    let lastShown = shown();
    return handle.instance.subscribe(() => {
      const next = shown();
      if (next === lastShown) return;
      lastShown = next;
      onVisibleChange?.(next);
    });
  });

  const field = $derived({
    ...(name === undefined ? {} : { name }),
    ...(form === undefined ? {} : { form }),
    ...(autocomplete === undefined ? {} : { autocomplete }),
    ...(required ? { required: true } : {}),
    ...(readOnly ? { readonly: true } : {}),
    ...(invalid ? { "aria-invalid": "true" } : {}),
  });
  const root = $derived(handle.part("root"));
  const control = $derived(handle.part("control"));
  const toggle = $derived(handle.part("toggle"));
  const strength = $derived(handle.part("strength"));
  const capsLock = $derived(handle.part("caps-lock"));
  const hint = $derived(handle.part("hint"));
  const hintState = $derived(hint?.state as { text?: string } | undefined);
  const machine = $derived(handle.state as { shown?: boolean });
  const toggleContent = $derived(machine.shown === true ? hideLabel : showLabel);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if control}<svelte:element this={control.tag} bind:this={controlElement} use:bindPartAction={{ handle, name: "control", revision: handle.revision }} {...partProps(control, field)}></svelte:element>{/if}{#if toggle}<svelte:element this={toggle.tag} use:bindPartAction={{ handle, name: "toggle", revision: handle.revision }} {...partProps(toggle)}>{#if typeof toggleContent === "function"}{@render toggleContent()}{:else}{toggleContent}{/if}</svelte:element>{/if}{#if strength}<svelte:element this={strength.tag} {...partProps(strength)}>{#each [0, 1, 2, 3] as index (index)}{@const bar = handle.part("strength-level", { index })}{#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}{/each}</svelte:element>{/if}{#if capsLock}<svelte:element this={capsLock.tag} {...partProps(capsLock)}>{#if typeof capsLockMessage === "function"}{@render capsLockMessage()}{:else}{capsLockMessage}{/if}</svelte:element>{/if}{#if hint}<svelte:element this={hint.tag} {...partProps(hint)}>{hintState?.text ?? ""}</svelte:element>{/if}</svelte:element>
{/if}
