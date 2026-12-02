<!--
  The Svelte port of components/autocomplete/react/form.tsx (autocomplete-form): the same
  props and visible behaviour, using @bevelo/svelte.
-->
<script lang="ts">
  import { Autocomplete } from "@bevelo/svelte";

  const fruits = [
    "Apple",
    "Apricot",
    "Avocado",
    "Banana",
    "Blackberry",
    "Blueberry",
    "Cherry",
    "Grape",
    "Lemon",
    "Mango",
    "Orange",
    "Peach",
    "Pear",
    "Pineapple",
    "Strawberry",
  ];

  let log = $state("");

  function submitted(event: SubmitEvent): void {
    event.preventDefault();
    const data = [...new FormData(event.currentTarget as HTMLFormElement)].map(
      ([name, value]) => `${name}=${String(value)}`,
    );
    log = `Submitted ${data.join("&")}`;
  }
</script>

<form id="order" class="stack" onsubmit={submitted}>
  <Autocomplete
    label="Fruit"
    showLabel
    name="fruit"
    form="order"
    required
    defaultValue="Apple"
    options={fruits}
    emptyText="No fruits found."
  />
  <p>Any fruit, listed or not.</p>
  <div data-slot="row">
    <button type="submit" data-variant="solid">Submit</button>
    <button type="reset">Reset</button>
  </div>
  <p data-log>{log}</p>
</form>
