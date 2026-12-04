import { mountExample } from "../example";
import * as example from "../../../../../examples/components/sortable/web/basic";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "sortable-basic", example);
}
