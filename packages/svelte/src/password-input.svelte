<script lang="ts">
  // The Svelte adapter for `PasswordInput` on the headless path: the primitive
  // owns the reveal machine, the strength meter and the caps-lock hint; Svelte
  // owns the elements and the caret choreography — the toggle press saves the
  // selection, and the reveal swap restores it after the type flip.
  import { passwordInputPrimitive } from "@ui-kit/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte";

  let {
    value = undefined, defaultValue = undefined, disabled = undefined,
    label = undefined, visible = undefined, id = undefined, showStrength = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(passwordInputPrimitive, () => ({
    value, defaultValue, disabled, label, visible, id, showStrength,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never));

  let controlNode = $state<HTMLInputElement | null>(null);
  let caret: { start: number; end: number } | null = null;
  let previousShown: boolean | null = null;

  $effect(() => {
    handle.revision;
    const shown = (handle.instance.get() as { shown?: boolean }).shown === true;
    if (previousShown === null) {
      previousShown = shown;
      return;
    }
    if (previousShown === shown) return;
    previousShown = shown;
    const node = controlNode;
    const saved = caret;
    caret = null;
    if (node === null || saved === null) return;
    node.focus();
    node.setSelectionRange(saved.start, saved.end);
  });

  const root = $derived(handle.part("root"));
  const control = $derived(handle.part("control"));
  const toggle = $derived(handle.part("toggle"));
  const strength = $derived(handle.part("strength"));
  const capsLock = $derived(handle.part("caps-lock"));
  const hint = $derived(handle.part("hint"));
  const hintState = $derived((hint as { state?: { text?: string } } | undefined)?.state);
  const state = $derived(handle.state as { shown?: boolean });

  function saveCaret(): void {
    const node = controlNode;
    if (node === null) return;
    caret =
      document.activeElement === node
        ? { start: node.selectionStart ?? 0, end: node.selectionEnd ?? 0 }
        : null;
  }
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if control}<svelte:element this={control.tag} bind:this={controlNode} use:bindPartAction={{ handle: handle as never, name: "control", revision: handle.revision }} {...partProps(control)}></svelte:element>{/if}{#if toggle}<svelte:element this={toggle.tag} use:bindPartAction={{ handle: handle as never, name: "toggle", revision: handle.revision }} {...partProps(toggle, { onmousedown: saveCaret })}>{state.shown === true ? "Hide" : "Show"}</svelte:element>{/if}{#if strength}<svelte:element this={strength.tag} {...partProps(strength)}>{#each [0, 1, 2, 3] as index (index)}{@const bar = handle.part("strength-level", { index })}{#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}{/each}</svelte:element>{/if}{#if capsLock}<svelte:element this={capsLock.tag} {...partProps(capsLock)}>Caps Lock is on.</svelte:element>{/if}{#if hint}<svelte:element this={hint.tag} {...partProps(hint)}>{hintState?.text ?? ""}</svelte:element>{/if}</svelte:element>
{/if}
