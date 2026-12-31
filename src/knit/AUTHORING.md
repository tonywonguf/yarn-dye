# How to add a yarn, a stitch or an item

Each thing that the user can see is one file with plain data in `src/knit/data/`. The engine knows none of them by name. `schema.js` checks each file and says in words what is wrong. After you add a file, put it in the list of `src/knit/data/index.js`.

| You want | Folder | What the file says |
|---|---|---|
| a fiber (merino, silk) | `fibers/` | the color of the bare fiber, the share of dye that it takes, shine, hairs |
| a yarn (worsted, 3 plies) | `yarns/` | fibers in percent, radius in the fabric (cm), plies, twist, meters in 100 g. Heather yarn has `heather` (a second color in each ply), tweed has `flecks` (knots of other fibers, and how much dye each one holds) |
| a stitch | `stitches/` | a shape from `shapes/`, and `uses`: how many stitch widths of yarn it takes |
| an item | `items/` | its slots (one for each color), its parts in cm, and how it looks at them (`view`) |
| a way to dye | `placements/` | which color is at each place of the skein |
| a lamp | `lights.js` | run `scripts/knit-lab/lights.mjs`; do not write the numbers by hand |

## A new item

Copy `items/swatch-knit.js`. An item is a list of parts:

- `form: 'flat'` is worked back and forth. `form: 'round'` is worked in rounds.
- Sizes are in cm. The number of stitches follows from the gauge of their yarn. Do not write stitch counts.
- `options` are the things that the user can change. They show in "more" without a change of the screen.
- An item lies on the paper and turns like a ball in their hand. With `stands: true` it stands there, looks at them and turns around its upright axis.
- Use a function `pieces` only when parts cannot say the form, as for a toy.

Then make its first picture: `node scripts/knit-lab/first.mjs` (see the top of that file).

## A new stitch

1. Write the path of the yarn in `scripts/knit-lab/topology.mjs`.
2. Run `bun scripts/knit-lab/shapes.mjs ID`. It relaxes the yarn like a set of soft rods, and writes `shapes/ID.js`.
3. Add `stitches/ID.js`. `uses` comes from a measured piece: the yarn of 100 stitches, divided by 100 and by the width of one stitch.
4. Measure its color answers, or its color is not true. `node scripts/knit-lab/answers.mjs --shots ID` gives the lines for `shoot.mjs`, and `answers.mjs out/report.json` writes the file. Then add a line for the stitch to `test/knit-truth.test.js`. `src/knit/data/answers.js` holds the answers, for the smallest and the largest yarn (its width in pixels) of each level of detail: from near, the user sees more light hairs than from far away.
   A stitch of cut ends can keep a part of its own dark: `deep`, 0 to 1.

## Rules

- A color is true or it is not in the app: mean CIEDE2000 of 2 or less, worst 4 or less.
- A fiber that takes no acid dye keeps `takes` near 0. The screen then says why, and shows the bare yarn.
- Do not copy a photo, a model or a pattern. All shapes here come from our own calculation.
