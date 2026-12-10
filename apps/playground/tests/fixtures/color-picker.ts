// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
// The color picker every implementation renders. Labels, values and order
// are the contract the specs rely on, so change them here and nowhere else.
const colorPickerFixture = {
  label: "Brand color",
  name: "color",
  inputLabel: "Color value",
  swatches: ["#ef4444", "#22c55e", "oklch(0.7 0.2 250)"],
}

export { colorPickerFixture }
