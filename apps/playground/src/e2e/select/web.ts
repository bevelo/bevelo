import { mountExample } from "../example";
import * as example from "../../../../../examples/components/select/web/basic";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "select-basic", example);
}
