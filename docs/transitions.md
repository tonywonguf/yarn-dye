# Transitions

Made by `bun scripts/transitions.mjs`. Do not edit by hand. The frame harness (`e2e/frames`) has one scenario for each id, and `test/transitions.test.js` fails when one is missing.

Count: 38 (1 dialog, 11 fold, 9 route, 16 sheet, 1 toast).

| Id | Kind | Code | Triggers | First triggers |
|---|---|---|---|---|
| dialog:viewer | dialog | src/ui/photo-viewer.jsx:87 | 2 | PhotoViewer in colors.jsx (src/ui/colors.jsx:386)<br>PhotoViewer in ref-photo.jsx (src/ui/ref-photo.jsx:84) |
| fold:color-more | fold | src/ui/colors.jsx:328 | 1 | more about this color (src/ui/colors.jsx:328) |
| fold:lot | fold | src/ui/colors.jsx:113 | 1 | lot options (src/ui/colors.jsx:113) |
| fold:meta-grid | fold | src/ui/recipe.jsx:236 | 1 | color data (src/ui/recipe.jsx:236) |
| fold:other-mixes | fold | src/ui/mix-picker.jsx:47 | 1 | other ways to mix this color (src/ui/mix-picker.jsx:47) |
| fold:pv-more | fold | src/ui/preview-more.jsx:23 | 1 | more (src/ui/preview-more.jsx:23) |
| fold:recipe-more | fold | src/ui/recipe.jsx:194 | 1 | more (src/ui/recipe.jsx:194) |
| fold:recipe-settings | fold | src/ui/recipe-pot.jsx:114 | 1 | recipe settings (src/ui/recipe-pot.jsx:114) |
| fold:shelf-reach | fold | src/ui/shelf.jsx:92 | 1 | mixable colors (src/ui/shelf.jsx:92) |
| fold:type-color | fold | src/ui/camera.jsx:438 | 1 | type a color (src/ui/camera.jsx:438) |
| fold:yarn-more | fold | src/ui/yarn.jsx:363 | 1 | more about this yarn (src/ui/yarn.jsx:363) |
| fold:yp-fold | fold | src/ui/profile.jsx:109 | 2 | Close the yarn color picker (src/ui/profile.jsx:109)<br>color-row (src/ui/profile.jsx:144) |
| route:add | route | src/ui/shelf.jsx:61 | 1 | ? (src/ui/shelf.jsx:61) |
| route:camera | route | src/actions/mix.js:90 | 5 | ? (src/actions/mix.js:90)<br>Sample a color (src/ui/colors.jsx:57)<br>? (src/ui/colors.jsx:176)<br>... |
| route:color | route | src/actions/save.js:171 | 5 | ? (src/actions/save.js:171)<br>color-card (src/ui/colors.jsx:70)<br>Back to (src/ui/colors.jsx:165)<br>... |
| route:guide | route | src/ui/guide.jsx:18 | 4 | ? (src/ui/guide.jsx:18)<br>? (src/ui/guide.jsx:184)<br>? (src/ui/guide.jsx:213)<br>... |
| route:journal | route | src/actions/bins.js:19 | 7 | ? (src/actions/bins.js:19)<br>? (src/actions/save.js:65)<br>? (src/actions/save.js:73)<br>... |
| route:profile | route | src/ui/avatar.jsx:27 | 3 | me-btn (src/ui/avatar.jsx:27)<br>Back to my profile (src/ui/camera-screen.jsx:64)<br>? (src/ui/main.jsx:130) |
| route:recipe | route | src/ui/colors.jsx:284 | 6 | base-row (src/ui/colors.jsx:284)<br>Add a yarn base (src/ui/colors.jsx:294)<br>? (src/ui/colors.jsx:340)<br>... |
| route:shelf | route | src/actions/shelf.js:25 | 4 | ? (src/actions/shelf.js:25)<br>? (src/actions/shelf.js:35)<br>? (src/ui/nav-bar.jsx:63)<br>... |
| route:yarn | route | src/actions/shelf.js:32 | 5 | ? (src/actions/shelf.js:32)<br>Add a yarn (src/ui/colors.jsx:183)<br>? (src/ui/yarn.jsx:49)<br>... |
| sheet:AddPartSheet@journal | sheet | src/ui/journal.jsx:217 | 1 | Bins (src/ui/journal.jsx:122) |
| sheet:BaseChooser@colors | sheet | src/ui/colors.jsx:387 | 2 | Set the target from a new photo (src/ui/colors.jsx:251)<br>Log a batch (src/ui/colors.jsx:273) |
| sheet:bin-h | sheet | src/ui/journal.jsx:231 | 1 | bin options (src/ui/journal.jsx:111) |
| sheet:bin-style-h | sheet | src/ui/journal.jsx:203 | 1 | bin-style-btn (src/ui/journal.jsx:240) |
| sheet:ColorNameSheet@colors | sheet | src/ui/colors.jsx:385 | 1 | ? (src/ui/colors.jsx:234) |
| sheet:ColorNameSheet@naming-sheet | sheet | src/ui/naming-sheet.jsx:7 | 4 | ? (src/actions/colors.js:30)<br>? (src/actions/colors.js:31)<br>? (src/actions/colors.js:33)<br>... |
| sheet:explain-h | sheet | src/ui/explain-sheet.jsx:15 | 14 | colorway: Add one more color. (src/ui/binmix.jsx:120)<br>colorway:  (src/ui/colorway.jsx:112)<br>yarn:  (src/ui/profile.jsx:168)<br>... |
| sheet:JarSheet@shelf | sheet | src/ui/shelf.jsx:105 | 1 | jar-row (src/ui/shelf.jsx:76) |
| sheet:MoveSheet:entry@journal | sheet | src/ui/journal.jsx:259 | 2 | ? (src/ui/journal.jsx:67)<br>card-move (src/ui/journal.jsx:173) |
| sheet:MoveSheet:move@journal | sheet | src/ui/journal.jsx:275 | 1 | Move to another bin (src/ui/journal.jsx:237) |
| sheet:MoveSheet@colors | sheet | src/ui/colors.jsx:388 | 1 | ? (src/ui/colors.jsx:315) |
| sheet:MoveSheet@ref-photo | sheet | src/ui/ref-photo.jsx:65 | 1 | ? (src/ui/ref-photo.jsx:57) |
| sheet:NameSheet:new+rename@journal | sheet | src/ui/journal.jsx:185 | 3 | ? (src/ui/journal.jsx:106)<br>bin-new-card (src/ui/journal.jsx:134)<br>Rename (src/ui/journal.jsx:234) |
| sheet:NameSheet@recipe | sheet | src/ui/recipe.jsx:255 | 1 | ? (src/ui/recipe.jsx:129) |
| sheet:photo-h | sheet | src/ui/photo-sheet.jsx:63 | 1 | ? (src/ui/use-lost-photo.js:18) |
| sheet:preview-h | sheet | src/ui/see-knitted.jsx:36 | 2 | ? (src/ui/see-knitted.jsx:26)<br>? (src/ui/see-knitted.jsx:36) |
| toast | toast | src/ui/components.jsx | 41 | That bin could not be made here. (src/actions/bins.js:14)<br>New bin made (src/actions/bins.js:18)<br>A bin cannot go inside itself or nest deeper tha (src/actions/bins.js:26)<br>... |
