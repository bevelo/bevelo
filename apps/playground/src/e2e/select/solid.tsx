import { mountExample } from "../example";
import * as fixture from "../../fixtures/select/solid";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "select-basic", fixture);
}
