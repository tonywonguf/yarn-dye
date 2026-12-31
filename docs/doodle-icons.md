# Doodle icons: style guide

The UI icons of the app are in `src/icon-paths.js`. They are drawn by code in the style of the free icon set @oreo-design/doodle-icons 0.3.2 (MIT, by Nicole Tang; notice in docs/doodle-icons-LICENSE.txt). The free set is the style source only. No path of the free set is in the app. No icon of the Pro set was opened, copied or traced.

## Numbers from the 204 free icons

Measured with a script over every SVG in the package (`icons/*.svg`, 204 files, 705 paths).

| Item | Value in the free set | Rule for our icons |
|---|---|---|
| Grid | 48 x 48 viewBox in all icons | 48 x 48 |
| Stroke width | 3.4 in all icons | Draw at 3.4. In the app, `strokeFor(size)` sets the width so that the line renders at `ICON_PX` (2.4 px) at every size |
| Line caps and joins | round and round in all icons | round and round |
| Fill | none (stroke only) | none. Only the saved bookmark fills (a path that starts with `*`) |
| Color | `currentColor` in the still SVGs, ink #2b2a33 in the animated SVGs | `currentColor`. The default is the app ink (`--ink`, #2b2a33, the same ink as the free set) |
| Commands | 2788 C, 705 M, 225 Z, 50 l, 31 L. No arcs, no quadratic curves, no H or V | Use M, C and Z. Use `l .01 0` for a dot. Use L only for a sharp tooth |
| Closed shapes | 225 of 705 paths | Close a shape with Z at its start point |
| Dots | 48 dots (`M x y l .01 0`) | Same |
| Paths per icon | median 3, 10th percentile 2, 90th percentile 5, max 14 | 1 to 5 paths |
| Margin | most points between 7.9 and 40.3; median box 9.5 to 38.6 (x), 9.4 to 38.8 (y); extremes 6 and 45.5 | Keep points between 8 and 40. Never go out of 6 to 44 (a test checks this) |
| Line bow | control points sit off the chord by 4% of the segment length (median); 1% at the 10th percentile, 30% at the 90th (corners and round parts) | A "straight" line is one cubic whose control points sit 0.2 to 1 grid unit off the line. A box has four sides that bow outward a little and turn softly at the corners |
| Segment length | median 9.5 units, 10th percentile 4.8, 90th percentile 24 | Long straight sides are one segment; round parts use four segments |
| Circles | four cubics whose end points sit a little off the true circle | Same. No `<circle>` and no arcs |

## Boil (the wobble)

| | Free set | This app |
|---|---|---|
| Filter | feTurbulence fractalNoise, baseFrequency 0.055, 2 octaves, feDisplacementMap scale 4 | the shared `Boil` filter: fractalNoise, baseFrequency 0.035, 2 octaves, scale 2.6 |
| Motion | the seed steps through 6 values in 0.86 s, forever | static (DESIGN.md: calm and cheap) |
| Draw-on | each path draws in with `pathLength="1"` and a stroke-dashoffset animation | not used in the app |

Every icon uses the app `Boil` filter (`style="filter:url(#boil)"`), the same filter as the jars, skeins, bags and the yarn ball. The filter works in CSS pixels, so the wobble is the same at every icon size.

## How to draw a new icon

1. Check the name. It must not be in docs/doodle-icons-free-names.txt (copy risk is low, but use the free set as a style reference only).
2. Draw the outline first, with M and C only, in the 8 to 40 box. Start a closed shape at the middle of its top side.
3. Bow every straight side by 0.2 to 1 unit. Make the two halves of a shape a little different. Do not use symmetric numbers.
4. Keep the detail low: 1 to 5 paths. A small inner detail (a dot, a short line) carries the meaning.
5. Look at it at 24 px and at 96 px on the cream paper, next to the free icons, with the boil on. Fix what looks machine-made.
6. Add it to `ICONS` only when the app uses it. Spare drawings go in `SPARE` in src/icon-extra.js, so they do not ship.

## Sizes in the app

| Place | Size (px) |
|---|---|
| Nav: Journal, Shelf | 28 |
| Nav and camera tools: camera | 40 |
| Header buttons: back, save, about (info) | 28 |
| Remove and close X, search, fold chevron, photo, stepper plus and minus | 26 |
| Help ("?") button | 30 in a 32 px button with a 48 px tap area |
| Icon before a button label: add (plus) | 22 |
| Icon before a button label: bag, trash | 24 |
| Status check | 22 |
| Quill next to a name (name this color, rename) | 22 |

Every icon-only button keeps its `aria-label` and a tap area of 44 px or more. The icon is `aria-hidden`.

## The icon set

App (`ICONS`, src/icon-paths.js): camera, journal, shelf (jar), back, chevron, save (bookmark), search, x, plus, minus, check, info, help, image, bag, trash, quill (a pen: name or rename a color).

Spare (`SPARE`, src/icon-extra.js, not shipped): folder, gear, question.

Test icons (`EXTRA`, src/icon-extra.js, not shipped): jar, yarn-ball, skein, dropper, swatch-card, gloves, ladle, tote, knitting-needles, measuring-cup. None of these names is in the free set or in the Pro catalog.

## Use with the npm package

The paths use the same data shape as the package (`{ name, paths }` on a 48 grid), so `DoodleIcon icon={{ name: 'skein', paths: EXTRA.skein }}` in a React page draws them with `currentColor`, its `BoilFilter` and the `draw` entrance. The app does not use the package: it needs React, and the app uses Preact only.
