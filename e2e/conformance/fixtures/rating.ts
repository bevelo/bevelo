// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
// The ratings every implementation renders. Names and scores are the contract
// the specs rely on, so change them here and nowhere else.
const ratingFixture = {
  // Whole stars, in a form, with a default score.
  quality: { label: "Quality", name: "quality", defaultValue: 3 },
  // Half stars that a press on the checked one clears.
  value: { label: "Value for money", name: "value", step: 0.5 },
  // An average that only shows, named by its label.
  average: {
    value: 4.2,
    getValueLabel: (value: number, max: number) =>
      `Average rating: ${value} out of ${max}`,
  },
}

// Options a spec can set through the URL: ?disabled, and ?cancel=<score>
// cancels the change to that score.
function ratingOptions() {
  const params = new URLSearchParams(location.search)
  const cancel = params.get("cancel")
  return {
    disabled: params.has("disabled"),
    cancel: cancel === null ? null : Number(cancel),
  }
}

export { ratingFixture, ratingOptions }
