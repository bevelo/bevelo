// A card: a titled surface with a body and a footer.
//
// The card owns the surface, the heading relationship and the three parts a
// stylesheet selects; it does not own a composition API. A header with two
// actions is "action", a rich footer is "footer", and the body is the content
// slot — the host's nodes arrive there and the card's own children follow it.
// With five Card/CardHeader/CardTitle/CardContent/CardFooter components, every
// host would spell out three nested divs to describe one surface; the part hooks
// they would exist for are written once here instead.
//
// A titled card is a named "group", so a screen reader can enter it by name. An
// untitled card carries no role: a nameless group is an announcement with
// nothing in it.
//
// Internal module: not a public subpath.
