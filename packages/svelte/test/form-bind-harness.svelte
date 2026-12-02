<script lang="ts">
  // Binds a form control's controlled state the way a host does: `bind:` writes
  // the next value back, and with `refuse` a function binding keeps `initial`.
  // `props` carries the rest of the control's props.
  import Checkbox from "../src/checkbox.svelte";
  import CheckboxGroup from "../src/checkbox-group.svelte";
  import FileInput from "../src/file-input.svelte";
  import NumberInput from "../src/number-input.svelte";
  import OtpInput from "../src/otp-input.svelte";
  import PasswordInput from "../src/password-input.svelte";
  import TokenInput from "../src/token-input.svelte";

  type Kind = "checkbox" | "checkbox-group" | "file-input" | "number-input" | "otp-input" | "password-input" | "token-input";

  let {
    kind,
    initial,
    refuse = false,
    props = {},
  }: { kind: Kind; initial: unknown; refuse?: boolean; props?: Record<string, unknown> } = $props();

  let bound = $state(initial);
  const get = (): never => (refuse ? initial : bound) as never;
  const set = (next: never): void => {
    if (!refuse) bound = next;
  };
</script>

{#if kind === "checkbox"}
  <Checkbox bind:checked={get, set} {...props} />
{:else if kind === "checkbox-group"}
  <CheckboxGroup bind:value={get, set} {...props} />
{:else if kind === "file-input"}
  <FileInput bind:value={get, set} {...props} />
{:else if kind === "number-input"}
  <NumberInput bind:value={get, set} {...props} />
{:else if kind === "otp-input"}
  <OtpInput bind:value={get, set} {...props} />
{:else if kind === "password-input"}
  <PasswordInput bind:value={get, set} {...props} />
{:else if kind === "token-input"}
  <TokenInput bind:inputValue={get, set} {...props} />
{/if}
<output>{JSON.stringify(bound)}</output>
