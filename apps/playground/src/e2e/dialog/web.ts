import { mountExample } from "../example";
import * as example from "../../../../../examples/components/dialog/web/basic";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "dialog-basic", example);
}
