import { animateSettle } from "@bevelo/dnd/animate-settle";
import { applyListDrop } from "@bevelo/dnd/apply";
import { For, createSignal } from "solid-js";
import { createDragDrop, createDragItem, createDropZone } from "../src/dnd";

interface Task {
  readonly id: string;
  readonly title: string;
}

export default function SortableList(props: { tasks: readonly Task[] }) {
  const [tasks, setTasks] = createSignal(props.tasks);
  const dnd = createDragDrop(() => ({
    operations: ["move"],
    settle: animateSettle(),
    label: (id) => tasks().find((task) => task.id === id)?.title ?? id,
    onDrop: (result) => setTasks((current) => applyListDrop(current, result, { key: (task) => task.id })),
  }));
  const zone = createDropZone(dnd, () => ({ id: "tasks", items: tasks().map((task) => task.id) }));
  return (
    <ul ref={zone.ref} data-over={zone.over() ? "" : undefined}>
      <For each={tasks()}>
        {(task) => {
          const item = createDragItem(dnd, () => task.id);
          return (
            <li ref={item.ref} data-dragging={item.dragging() ? "" : undefined}>
              <span ref={item.handleRef} {...item.attrs()}>
                ⠿
              </span>
              {task.title}
            </li>
          );
        }}
      </For>
    </ul>
  );
}
