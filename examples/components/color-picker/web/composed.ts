import "@bevelo/web/elements/color-picker";
import { log } from "../../../mount/web-log";

const PRESETS = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#0ea5e9", "#6366f1", "#a855f7", "#ec4899"];

export function mount(root: HTMLElement) {
  const picker = document.createElement("bevelo-color-picker");
  picker.label = "Brand colour";
  picker.setAttribute("name", "brand");
  picker.setAttribute("parts", "");
  picker.defaultValue = "#0ea5e9";
  picker.presets = PRESETS;
  picker.innerHTML = `
    <div data-color-picker-part="area"><span data-color-picker-part="area-thumb"></span></div>
    <div class="row">
      <button data-color-picker-part="eye-dropper" aria-label="Pick from screen"></button>
      <div data-slot="color-picker-sliders">
        <div data-color-picker-part="slider"><span data-color-picker-part="slider-thumb"></span></div>
        <div data-color-picker-part="slider" data-channel="alpha"><span data-color-picker-part="alpha-thumb"></span></div>
      </div>
      <span data-color-picker-part="swatch"></span>
    </div>
    <div class="row"><input data-color-picker-part="input" aria-label="Color"></div>
    <div data-color-picker-part="swatches" aria-label="Presets">
      ${PRESETS.map((preset) => `<button data-color-picker-part="swatch-item" data-value="${preset}"></button>`).join("")}
    </div>`;
  picker.addEventListener("bevelo-change", (event) => log(root, "colour: " + event.detail));
  root.append(picker);
}
