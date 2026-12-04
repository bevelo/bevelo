import { mountExample } from "../example";
import * as example from "../../../../../examples/components/virtual-list/web/basic";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "virtual-list-basic", example);
}
