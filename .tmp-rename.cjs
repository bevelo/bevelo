
const { readFileSync, writeFileSync, readdirSync } = require("node:fs");
const dir = "/Users/milo/work/ui-next-engine-wt/examples/experiments/dnd";
const renames = [
  ["list", "dnd-list"],
  ["row", "dnd-row"],
  ["grip", "dnd-grip"],
  ["label", "dnd-label"],
  ["card", "dnd-card"],
  ["stack", "dnd-stack"],
  ["grid", "dnd-grid"],
  ["tile", "dnd-tile"],
];
const files = readdirSync(dir).filter((f) => f.endsWith(".tsx") || f.endsWith(".css") || f.endsWith(".ts"));
for (const file of files) {
  const path = dir + "/" + file;
  let text = readFileSync(path, "utf8");
  let changes = 0;
  for (const [from, to] of renames) {
    const pattern = new RegExp('data-slot="' + from + '"', "g");
    const before = text;
    text = text.replace(pattern, 'data-slot="' + to + '"');
    if (text !== before) changes += (before.match(pattern) || []).length;
  }
  if (changes > 0) {
    writeFileSync(path, text);
    console.log(file + ": " + changes);
  }
}
