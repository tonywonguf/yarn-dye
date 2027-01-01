# Gestures: direct manipulation audit

Each object on the screen, the direct gestures it has, and the keyboard and VoiceOver way to do the same thing. When an object does not have a gesture, the table gives the reason. Rules: src/gesture.js. Tests: e2e/gestures.spec.mjs, e2e/picker.spec.mjs, e2e/journal.spec.mjs.

Shared rules (src/gesture.js):

- A touch becomes a drag only after it moves 8 px (SLOP). A vertical move first is a scroll, so a fast fling never drags.
- Long press: 380 ms (LONG_MS) without a move lifts an item. A mouse lifts after 6 px (MOUSE_LIFT).
- Near the top or bottom 72 px of the screen during a drag, the list scrolls by itself, faster near the edge (EDGE, EDGE_MAX). A card that the user lifts inside this zone scrolls the list only when their finger moves toward the edge or leaves the zone first (edgeFree).
- A row is removed by a swipe past 40 percent of its width or a flick faster than 0.5 px/ms (SWIPE_FRACTION, SWIPE_FLICK). Every remove has Undo in the toast.
- Motion uses transform and opacity only, can be stopped at any time, and is off with reduced motion. Curves, durations and press scales come from FEEL.md (test/feel-css.test.js checks the style sheet).

| Object | Move | Reorder | Swipe to remove | Pinch zoom | Drag a sheet | Long press | Keyboard and VoiceOver |
|---|---|---|---|---|---|---|---|
| Camera shutter (nav button) | not applicable | not applicable | not applicable | not applicable | not applicable | no: one tap must be enough with wet hands | Button with a name that says what it does: "Open the camera", "Take the photo", "Take a new photo" |
| Sample ring on the photo | yes: drag the ring, a loupe above the finger shows the pixels and the live color | not applicable | not applicable | no on the viewfinder: two fingers would fight the ring drag. The saved photo opens in the viewer, which zooms | not applicable | no | Arrow keys move the ring 1 px (Shift: 10 px), Enter samples the middle; the live hex is announced |
| White-card square | yes: drag it like the ring | not applicable | not applicable | as above | not applicable | no | The card chip button and the same arrow keys after a tap on the card |
| Result sheet on the camera screen | not applicable | not applicable | not applicable | not applicable | no: it is part of the page and scrolls with it. A drag handle would hide the photo the user is checking | no | It is normal page content in reading order |
| Modal sheets (explainers, About, move to bin, rename, name a color, color of a colorway part) | not applicable | not applicable | not applicable | not applicable | yes: drag down to close (90 px or a fast flick) | no | Escape closes; focus stays in the sheet; Close button |
| Dye jar rows on the shelf | not applicable | no: the shelf is grouped by role (cyan, magenta, yellow, black), so a manual order would be lost | yes, with Undo | not applicable | not applicable | no | Remove button on each row ("Remove NAME"), role menu |
| Yarn rows | not applicable | no: the list is sorted and filtered by search and chips | yes, with Undo | not applicable | not applicable | no | Remove button on each row, Edit opens the form |
| Journal color cards | yes: long-press (touch) or drag (mouse) onto a bin card; the bin lights up, the card drops in with a spring, Undo in the toast | no: the journal is newest first, the order is the history | no: cards sit in a grid, where a sideways swipe is too easy to trigger by mistake. Delete is on the saved recipe, with Undo | no: thumbnails; the photo viewer zooms | not applicable | yes: a hold without a move opens "Move to bin" | Hidden "Move NAME to a bin" button shows on focus; the move sheet lists every bin and has "New bin" |
| Bin cards | no drag: bins move with "bin options" > Move. Bins are drop targets for colors | no: bins are in the order in which the user made them | no: removing a bin is "Unpack", which needs a choice, so it is in bin options with Undo | not applicable | not applicable | no | Bin options button: rename, move, unpack |
| "New bin" in the move sheet | not applicable | not applicable | not applicable | not applicable | not applicable | no | Text field "New bin name": Enter makes the bin and moves the color in one step, one Undo |
| Photo viewer | yes: pan | not applicable | not applicable | yes: pinch, and a double tap zooms | not applicable | no | Close button, Escape |
| Item in "See it knitted" | yes: one finger that starts to the side turns it 1:1, with a short coast; a finger that starts up or down scrolls the sheet | not applicable | not applicable | yes: two fingers, down to single stitches; a double tap goes back to the start view | the handle of the sheet, not the item | no | Arrow keys turn, plus and minus zoom, Home goes back; the same as buttons in "more" |
| Line between wanted and mixed | yes: drag it, 1:1 | not applicable | not applicable | not applicable | not applicable | no | Slider with arrow keys |
| Avatar yarn color picker | yes: drag the knot around the ring (hue) and the dot on the ball (shade) | not applicable | not applicable | not applicable | not applicable | no | Ring and pad are sliders with arrow keys; hex field; it folds after a pick and the avatar button opens it again (aria-expanded) |
| Shelf tabs, chips, steppers | not applicable | not applicable | not applicable | not applicable | not applicable | no | Buttons and links with aria-pressed or aria-current |
| Colorway part row | not applicable | yes: drag the grip; the row follows the finger 1:1, the others move aside, the drop settles on the spring (FEEL.md 6b) | no: a remove button with Undo, so a swipe does not fight the drag | not applicable | not applicable | no | The grip is a button: Arrow Up and Arrow Down move the part, focus stays; move up and move down buttons show on focus; the live region says the new place |
| Toast | not applicable | not applicable | no: it goes away by itself after a few seconds, and a swipe on it would be too close to the nav | not applicable | not applicable | no | It is a status message; Undo is a button in it |
