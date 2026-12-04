// Mounts an example module inside the examples' style scope, so a scenario page can reuse a
// generated fixture (or a web example) and add only what its spec needs around it.

export interface MountableExample {
  mount(root: HTMLElement): void | (() => void) | Promise<void>;
}

/** A `[data-example]` stage with its `[data-example-content]` root, appended to `root`. */
export async function mountExample(root: HTMLElement, id: string, example: MountableExample): Promise<void> {
  const stage = document.createElement("div");
  stage.className = "fixture";
  stage.dataset.example = id;
  const content = document.createElement("div");
  content.dataset.exampleContent = "";
  stage.append(content);
  root.append(stage);
  await example.mount(content);
}
