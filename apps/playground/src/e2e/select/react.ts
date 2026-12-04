import { mountExample } from "../example";
import * as fixture from "../../fixtures/select/react";

export function mount(root: HTMLElement): Promise<void> {
  return mountExample(root, "select-basic", fixture);
}
