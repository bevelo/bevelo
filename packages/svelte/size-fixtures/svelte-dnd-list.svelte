<!--
  Size fixture and example: a sortable list. Rows reorder by pointer and keyboard; the drop is
  applied to the app's state by key, and the engine settles once the new order renders.
-->
<script lang="ts">
  import { animateSettle } from "@bevelo/dnd/animate-settle";
  import { applyListDrop } from "@bevelo/dnd/apply";
  import { useDnd, useDropZone } from "../src/dnd.svelte.js";
  import SortableRow from "./svelte-dnd-list-row.svelte";

  type Task = { readonly id: string; readonly title: string };

  let tasks = $state.raw<Task[]>([
    { id: "a", title: "Write the brief" },
    { id: "b", title: "Review the design" },
    { id: "c", title: "Ship it" },
  ]);

  const dnd = useDnd(() => ({
    operations: ["move"],
    settle: animateSettle(),
    label: (id: string) => tasks.find((task) => task.id === id)?.title ?? id,
    onDrop(result) {
      tasks = applyListDrop(tasks, result, { key: (task) => task.id });
    },
  }));
  const zone = useDropZone(dnd, () => ({ id: "tasks", items: tasks.map((task) => task.id) }));
</script>

<ul {@attach zone.attach} class="tasks" data-over={zone.over || undefined}>
  {#each tasks as task (task.id)}
    <SortableRow {dnd} id={task.id} title={task.title} />
  {/each}
</ul>
