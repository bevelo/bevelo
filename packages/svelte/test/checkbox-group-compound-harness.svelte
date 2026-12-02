<script lang="ts">
  import Checkbox from "../src/checkbox.svelte";
  import CheckboxGroup from "../src/checkbox-group.svelte";

  let { onChange }: { onChange?: (ids: string[]) => void } = $props();
</script>

<CheckboxGroup label="Toppings" defaultValue={["a"]} allValues={["a", "b"]} name="toppings" {onChange}>
  <Checkbox parent label="All" />
  <Checkbox value="a" label="A" />
  <Checkbox value="b" label="B" />
</CheckboxGroup>
