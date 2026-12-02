<!--
@component
Writes each `createAttributePreference` value to a `data-*` attribute so stylesheets can match it on first paint.
A global preference lands on `<html>`; any other lands on this component's own wrapper, which uses `display: contents`.
During server rendering the first child is an inline script built by `preferencesScript`; it applies stored values while
the page is still loading, ahead of hydration. Components reading a value with `usePreference` update once hydrated.
@experimental
-->
<script lang="ts">
  import { preferencesScript, type AttributePreference } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  type WrapperAttributes = Omit<HTMLAttributes<HTMLDivElement>, "children">;

  let {
    preferences,
    nonce,
    children,
    ...rest
  }: WrapperAttributes & {
    /** Preferences created with `createAttributePreference`. */
    preferences: readonly AttributePreference<string>[]
    /** CSP nonce to put on the inline startup script. */
    nonce?: string
    children?: Snippet
  } = $props()

  let element = $state<HTMLDivElement>()
  // Only the server's HTML carries the startup script, and it is dropped once
  // the component mounts. Browsers do not execute a script element that Svelte
  // creates on the client, so a client-only render never needs it.
  let mounted = $state(false)

  const attributeText = (preference: AttributePreference<string>, value: string) =>
    preference.attributeText(value)

  const write = (list: readonly AttributePreference<string>[]) => {
    for (const preference of list) {
      const target = preference.global ? document.documentElement : element
      const text = attributeText(preference, preference.get())
      if (text === null) {
        target?.removeAttribute(preference.attribute)
      } else {
        target?.setAttribute(preference.attribute, text)
      }
    }
  }

  // On the server the wrapper's attributes hold each initial value. In the
  // browser they stay empty and the effect sets them instead: if the template
  // carried them, hydration would overwrite what the startup script applied.
  const server = $derived.by(() => {
    const attrs: Record<string, string> = {}
    if (typeof window === "undefined") {
      for (const preference of preferences) {
        if (!preference.global) {
          const text = attributeText(preference, preference.initialValue)
          if (text !== null) {
            attrs[preference.attribute] = text
          }
        }
      }
    }
    return attrs
  })

  // `{@html}` inserts the markup verbatim, so the nonce is entity-encoded first.
  const encode = (value: string) => value.replace(/[&"<>]/g, (char) => `&#${char.charCodeAt(0)};`)
  const nonceAttribute = $derived(nonce ? ` nonce="${encode(nonce)}"` : "")
  const script = $derived(
    "<script" + nonceAttribute + ">" + preferencesScript(preferences) + "<\/script>"
  )

  $effect(() => {
    const list = preferences
    // Subscribe before the first write so each preference has loaded its stored value.
    const stops = list.map((preference) => preference.subscribe(() => write(list)))
    write(list)
    mounted = true
    return () => {
      for (const stop of stops) stop()
    }
  })
</script>

<div
  {...rest}
  {...server}
  data-slot="preferences"
  style="display: contents"
  bind:this={element}
>
  {#if !mounted}{@html script}{/if}
  {@render children?.()}
</div>
