import { mountExample } from "../example";
import * as example from "../../../../../examples/components/popover/web/basic";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "popover-basic", example);
}
