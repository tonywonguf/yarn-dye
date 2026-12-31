# FEEL.md: how yarn-dye responds and moves

Source of truth for response and motion, next to DESIGN.md.

## 1. Scope

- This file holds the numbers for response and motion. DESIGN.md holds the look. Tokens live in `src/ui/tokens.css`. Shared components live in `src/ui/components.jsx`, `src/ui/kit.jsx`, `src/ui/sheet.jsx` and `src/ui/text-fields.jsx`. Components use tokens, never raw values.
- Each rule has an id. Each id names its proof: a component test (`test/`), an end-to-end test (`e2e/feel.spec.mjs`), or a manual check on a real iPhone (section 11).
- A rule without a proof is not a rule. Remove it or add the proof.
- Tests gate on behavior that is the same on every run. Frame rates and INP are a report (the persona run), not a gate.

## 2. The reference

The numbers come from one 60 Hz screen recording of a native iPhone app, tracked frame by frame. Times are from the last still frame, with an error of one frame (17 ms).

| Event | Measured |
|---|---|
| Tab switch | The bar reacts first. The content swaps in one frame, 2 frames (33 ms) later. No cross-fade. The marker slides for about 130 ms |
| Sheet open | A short ease-in, then a long soft landing. 50% at 81 ms, 80% at 151 ms, 90% at 200 ms, 99% at 350 ms. It fits a critically damped spring (stiffness 400, damping 40) within 1 point |
| Sheet close by its button | It speeds up for 50 ms, then slows down. 50% at 90 ms, 80% at 148 ms, 97% at 215 ms, gone at about 240 ms |

The recording shows no finger. So every drag rule below is our own design choice, not a copy.

## 3. Curves and durations

One row per class of motion. A component picks a class. It does not invent a curve.

| Class | Curve | Duration | Shape | Used by |
|---|---|---|---|---|
| Press in and out | `--ease-out` | `--dur-press` 120 ms | monotone | every pressable |
| Screen cross-fade | `--ease-out` | `--dur` 180 ms | monotone | push and pop screens only, never tabs |
| Soft spring | `--spring-crit` (stiffness 400, damping 40, mass 1) | `--dur-crit` 460 ms | monotone, no overshoot; 50% at 84 ms, 80% at 150 ms, inside 2% from 292 ms | sheet open, nav marker, a new dye in the jar |
| Sheet close | `--ease-sheet-out` = `cubic-bezier(0.3, 0, 0.3, 1)` | `--dur-sheet-out` 260 ms | monotone; 50% at 91 ms, 80% at 142 ms | close by button, tap outside, Escape |
| Release after a sheet drag | computed, rule S6 | 120 to 260 ms | monotone, no overshoot | fling close, snap back |
| Settle with a small bounce | `--spring` (design curve, peak 1.031 at 35% of the duration) | `--dur-spring` 380 ms | overshoot 3.1% | drop in a bin, swipe row settle, picker fold, picker knot and ball, toast enter, drag ghost |

- **C1** Overshoot is only for things that the user threw or dropped (last row). A button, a key, a tab and a sheet never bounce. Test: `feel-css` static test (the `--spring` token appears only in the allowed selectors).
- **C2** `--spring-crit` in `tokens.css` equals the output of `src/spring.js` for 400 / 40 / 460 ms. The piecewise curve is within 0.5% of the exact spring at every point, also in the last segment. Test: `spring.test`.
- **C3** Tokens that use CSS `linear()` sit inside `@supports (animation-timing-function: linear(0, 1))`. Without it, `--spring-crit` is `--ease-drawer` and `--spring` is `--ease-out`. Test: `feel-css` static test.
- **C4** No class is longer than 460 ms. Every class is at least 98% done by 300 ms. Test: `spring.test` (values at 300 ms).
- **C5** "Settled" means: inside 2% of the end, from that time on.
- **C6** Only `transform` and `opacity` animate. No `transition: all`. No layout property in a transition. Test: `feel-css` static test, with a short named allowlist.

## 4. Response

- **R1 Press feedback.** At the first frame callback after `pointerdown`, the pressed element matches `:active` and its transform transition runs to its press token in `--dur-press`. Test: `feel-press.spec` "press shows in the next frame" (nav item, camera button, button). On a real phone: M2.
- **R2 Tap result.** At the first frame callback after the tap, the result has started: the sheet is in the DOM as open, the toggle has its new state. Test: `feel.spec` "tap result in the next frame".
- **R3 Tab swap.** At the first frame callback after a tap on a nav item, the new screen heading is in the DOM, the title is new, the nav item is current, and no view transition runs. If the code of the screen is not loaded yet, the skeleton shows in that frame and the content follows when it arrives. Tests: `feel.spec` "tab swap warm", "tab swap cold", and "delayed chunk is seen" (this last test proves that the probe can fail).
- **R4 Drag tracking.** After each pointer move, the dragged sheet is within 1 px of the last pointer position that the page received. During a sheet drag nothing in the sheet DOM changes except the panel style. Test: `feel-sheet.spec` "sheet follows the finger".
- **R5 Speed report.** `npm run personas` prints INP and frame gaps at 4x CPU. The rule (INP 100 ms at most) still holds.

These tests look at the DOM just before the paint. They do not prove what the screen showed. Only the iPhone recording does (section 11).

Known exception: the camera preview updates the result sheet at most once per 120 ms during a drag of the sample ring. This is by design and is not covered by R4.

## 5. Tab bar

- **T1** A change from the nav bar, and any change between two tab screens (camera, journal, shelf), updates the screen directly. No cross-fade. Test: `modern-web.test` (`changeKind` table), `feel.spec` "tab swap warm".
- **T2** Other changes of screen (open a recipe, add a dye, edit a yarn, profile, and back) keep the 180 ms cross-fade. Test: `feel.spec` "push still fades".
- **T3** When the browser already showed its own transition (iPhone edge swipe: `popstate` with `hasUAVisualTransition`, Safari 18 and later), we run none. Tests: `feel.spec` "flagged popstate", "fast back and forward". On a real phone: M7.
- **T4** The marker under the open tab is one element. It moves by `translateX` only, with the soft spring. Test: `feel.spec` "marker curve" (the animation is paused and its clock is set to 100, 150 and 200 ms; the progress is 59%, 80% and 91%, each within 1 point).
- **T5** State table. Test: `feel.spec` "marker matrix".

| Screen | Current nav item | Marker |
|---|---|---|
| journal | Journal | under Journal |
| shelf, yarn shelf, add a dye, add or edit a yarn | Shelf | under Shelf |
| camera, recipe | the shutter (inverted, as today) | hidden |
| profile | none | hidden |

- **T6** Journal to Shelf and back: the marker slides behind the shutter. From hidden to shown: it appears in place in one frame, with no slide. To hidden: it is gone in one frame.
- **T7** A second tap while the marker moves sends it to the new place from where it is. The position does not jump. (It is a CSS transition, so the speed starts again from zero. That is accepted.) Test: `feel.spec` "marker retarget".
- **T8** No marker motion on the first paint, on reload, on resize or on a text size change. The place comes from the measured nav item, not from fixed numbers. Tests: `feel.spec` "marker first paint", "marker resize and 200% text".
- **T9** The icon and the label of the new tab take the ink color in the same frame as the screen swap.
- **T10** After a tab swap, focus goes to the new heading, but only if the screen is still the same when the heading arrives. Test: `feel.spec` "focus after cold swap".

## 6. Sheet

The sheet is the modal bottom sheet (`Sheet` in `sheet.jsx`, class `.sheet-panel`). The camera result sheet is not part of these rules.

- **S1 Start.** A drag starts on the header, not on its buttons. It can start at any time, also while the sheet opens, closes or snaps back (S8).
- **S2 Follow.** Down: the sheet follows the finger 1:1. Up: it resists, offset = `-min(40, 2 * sqrt(-dy))` px. A 40 px strip of the card color under the panel covers the gap. Tests: `gesture.test` (`rubberUp`), `feel-sheet.spec` "no gap at the top limit".
- **S3 Scrim.** The dark background is ink at 25 percent (`--scrim`, DESIGN.md "What a sheet shows"). It has opacity `1 - dy / height` (limits 0 and 1), set in the same frame as the sheet position. Its own transition is off during the drag. In a browser where the backdrop cannot read the value, it stays dark until the close, as today. Test: `feel-sheet.spec` "scrim follows". On a real phone: M6.
- **S4 One finger.** The first pointer owns the drag. Every event of another pointer is ignored. Test: `feel-sheet.spec` "second finger ignored".
- **S5 Cancel is not a close.** When the system cancels the touch, or the capture is lost by surprise, the sheet goes back to open. It never closes. Test: `feel-sheet.spec` "cancelled touch stays open".
- **S6 Release rule.** `sheetCloses(dy, v, h)` in `src/gesture.js`. `dy` is the distance down in px, `h` the sheet height, `v` the speed in px/ms (down is positive).
  - Far enough: `dy >= max(90, 0.25 * h)` and `v > -0.2` closes. (The user did not push it back up.)
  - Flick: `v >= 0.4` and `dy >= 12` closes.
  - Else the sheet goes back to open.
  - `v` comes from `releaseVelocity`: the change of position over the last 100 ms before the finger lifts, by event time stamps. A pause of 100 ms before the lift gives 0.
  - Tests: `gesture.test` (89 and 90 px; 11 and 12 px; 0.39 and 0.4; -0.2 and -0.19; heights 240, 360, 740; pause after a flick; reversal; short history; equal time stamps). `feel-sheet.spec` "slow drag closes", "short drag returns", "flick closes", "down then up stays open".
- **S7 Release motion.** `releaseCurve(remaining, v)` in `src/gesture.js`. `remaining` is the distance to the target in px. `v` is the speed toward the target; a speed away from it counts as 0.
  - `remaining <= 0.5`: no motion, finish at once.
  - Duration: `2 * remaining / v`, limited to 120 to 260 ms. With `v = 0`: 260 ms.
  - Start slope `s = min(3, v * duration / remaining)`. Curve: `cubic-bezier(0.3333, s/3, 0.6667, 1)`.
  - Result: the sheet starts at the finger speed or slower, never faster. It never passes the target. A fast fling only slows down. A slow release speeds up gently and still ends within 260 ms.
  - Tests: `gesture.test` (for a grid of distances and speeds: start speed is not above the finger speed, progress never goes back, progress stays between 0 and 1, zero and negative speed give 260 ms, zero distance gives 0 ms). `feel-sheet.spec` "release starts at finger speed" (reads the duration and the curve that the code set).
- **S8 Catch.** A pointer down on the header during any sheet motion stops the sheet where it is shown, in that frame. The drag goes on from there. A close that the user catches and pushes up stays open. Test: `feel-sheet.spec` "catch during open", "catch during close stays open" (the test waits longer than the first close time).
- **S9 End of a close.** The close ends on the `transitionend` of the panel transform, or on a backup timer (duration + 100 ms), which comes first. An end that belongs to an older motion does nothing. A motion of 0 ms ends at once. Tests: `feel-sheet.spec` "reopen right after close", "parent closes during a drag".
- **S10 Ways to close.** Close button, tap outside, Escape and swipe down all close the sheet. Focus stays in the sheet until it is really closed, then returns to the opener once. Tests: `feel-sheet.spec` "Escape closes", "tap outside closes", "focus returns once".
- **S11 Curves.** Open: soft spring. Close by button, tap outside or Escape: sheet close class. Test: `feel-sheet.spec` "sheet curves" (paused animation, clock set to 84 and 150 ms for the open and to 91 and 142 ms for the close; progress 50% and 80%, each within 2 points).
- **S12 Clip.** The panel moves inside a box (`.sheet-clip`) that clips with `overflow: clip` and never scrolls, with a scroll reset as a backup. The dialog stays the scroll container that holds the scroll. Else iPhone Safari scrolls it to show the focused close button while the panel is still down, and a band of sheet text shows before the open and after the close. Tests: `feel-sheet.spec` "iPhone band bug", `sheet-clip.test`.

## 6b. Reorder of colorway parts

The color parts of a colorway are rows in a list (`useReorder` in `src/ui/use-reorder.js`, rules in `src/colorway.js`). A drag starts only on the grip, so a scroll on the rest of the card stays a scroll.

- **O1 Follow.** The held row follows the finger 1:1, with no transition, written once per pointer event. It lifts with `--lift-shadow`. Test: `colorway.spec` "the row follows the finger 1:1".
- **O2 One finger.** The first pointer owns the drag. Every event of another pointer is ignored. Test: `colorway.spec` "a second finger is ignored".
- **O3 Cancel is not a move.** A system cancel or a lost capture puts every row back. The order does not change. Test: `colorway.spec` "a cancelled touch change nothing".
- **O4 Target.** `reorderTarget(from, dy, heights)`: the row passes a neighbor when it covers more than half of that neighbor's height (with the gap). The other rows move aside by the held row height (`shiftFor`) on `--spring-crit` in `--dur-crit`. Tests: `colorway.test` (exact half, half + 1, first and last row, rows of different heights), `colorway.spec` "the others move aside".
- **O5 Drop.** The new order is saved at once. The dropped row then moves from where the finger left it to its slot on `--spring` in `--dur-spring` (FLIP), and the grip keeps focus. A drop in the same slot is the same as O3.
- **O6 Keyboard and VoiceOver.** The grip is a button: Arrow Up and Arrow Down move the part one place, and focus stays on its grip. The "move up" and "move down" buttons show on focus. The live region says "NAME moved to place K of N". Test: `colorway.spec` "keyboard reorder".
- **O7 Reduced motion.** With reduced motion, the drop and the move aside jump with no animation. Test: `colorway.spec` "reduced motion: the drop jumps".

## 6c. Another mix in the dye jar

The user picks another mix under the dye jar of the recipe card (`src/jar.js`, `src/tint.js`, `src/ui/dye-jar.jsx`, `src/ui/swap.jsx`). The method gives the same grams for each mix. So only colors and names change, and nothing on the page moves.

- **J1 One size.** The glass has one size for all mixes, all colors and all numbers of dyes, at a given screen width and text size. The liquid always fills it to the same line, and each layer is its share of the grams. Longer text goes on below the glass. Tests: `jar.test`, `mix-steady.spec` "one size of the jar".
- **J2 Nothing moves.** On a pick, the page does not scroll, and the glass, the borders, the lines, the dye lines, the rows and the cards stay where they are (1 px or less, in each frame). Each text that follows the mix has the space of its longest version (`Swap`). Tests: `mix-steady.spec` "each switch of the mix", "ten fast taps", the frame gate (shift).
- **J3 The color fades.** In the layer, in its dot and in the predicted sample, the new color fades in over the old one, which stays solid (`--spring-crit`, `--dur-crit`). The texts cross-fade at the same time (`--ease-out`, `--dur`), so that two names overlap for about two frames only. We compared this with a rising liquid: a rise moves a hard edge over the full layer and looks as if more dye goes in. Tests: `mix-pick.spec` "the new color fades in", the frame gate (pop, back).
- **J4 Interrupt.** A pick during a fade goes on from the color that shows at that moment. A layer has two shapes at any time. Tests: `tint.test`, `mix-pick.spec` "fast taps go on".
- **J5 Other shares slide.** When the grams change (depth, rounding, a dye factor, a very small dye that comes in), the borders, the lines and the dots slide to their new place on `--spring-crit` in `--dur-crit`. They are CSS transitions, so a second change goes on from the present place. All lines have the same way in x and the same order at both ends, so they never cross. A new screen width, text size or font does not slide. Tests: `mix-steady.spec` "other shares".
- **J6 Reduced motion.** Everything is in its place, with its color, at once. Tests: `mix-pick.spec` and `mix-steady.spec` "with reduced motion".

## 6d. An item in "See it knitted"

The item in the sheet is an object that the user holds (`src/knit/hands.js`, `src/knit/orbit.js`, `src/knit/grip.js`, `src/knit/player.js`).

- **K1 Turn 1:1.** The stitch under their finger stays under their finger (1 pixel or less in 60), from the first pixel and in each direction. Each move goes to the place of the finger, not on from the last move. The next frame shows it. An item that lies on the paper turns like a ball in their hand, because it has no upright axis that the user can see: a turn around that axis spins it on the paper, 46 pixels away from the finger. A toy that stands turns around its upright axis. Tests: `knit-grip.test`, `knit-hands.test`, `yarn-preview.spec` "one finger turns the item in each direction", "the next frame follows the finger".
- **K2 Page or item.** A finger on the item belongs to the item, in each direction. A finger next to it that starts up or down scrolls the sheet (`touch-action: pan-y`), and one that starts to the side turns the item. The handle and the title of the sheet still close it with a swipe. Tests: the same.
- **K3 Coast.** After the user lets go, the item goes on for 1 to 2.5 seconds, slower and slower (`FRICTION` in `orbit.js`), with a speed limit (`FAST`). A touch stops it at once. A finger that rests for 70 ms before it goes up gives no coast. When the item comes to its lowest view, it lands softly. The finger that stays after a pinch turns the item. Test: `knit-hands.test`.
- **K4 Zoom.** The point between two fingers stays between them. Past both ends the item gives way a little and comes back. A double tap goes back to the start view. Test: `knit-hands.test`.
- **K5 Fast, then sharp.** While it moves, the picture has 2 pixels for one point with four samples in each, on a canvas that keeps its size. After a slow time it comes back to its best level. When it stops, the sharp picture comes over it in one fade of 180 ms with the same light and color. Then nothing draws. Tests: `yarn-preview.spec` "at rest nothing draws", `knit-hands.test` (levels).
- **K6 First picture.** A picture in their color shows in the frame after the tap, at the place and size of the live item. Test: `yarn-preview.spec` "the first picture has the right color".
- **K7 Line.** The line between two colors follows their finger 1:1. The page does not render for it. Test: `yarn-preview.spec` "a line that the user drags".
- **K8 Reduced motion.** No coast and no fade. Test: `knit-hands.test`.

## 7. Press

- **P1** Every pressable has a pressed state made of `transform: scale()` only. Scales are tokens: `--press-sm` 0.95 (chips, icon buttons, tools, nav items), `--press-md` 0.97 (buttons, rows), `--press-lg` 0.98 (cards), `--press-shutter` 0.9. The base rule of a pressable uses the press class (`--dur-press`, `--ease-out`), never `--spring`. Test: `feel-css` static test (no raw scale in a pressed rule, no bounce on a pressable).
- **P2** Press uses CSS `:active`. No script delays a tap and no script holds a pressed state after the finger is gone. Test: `feel-press.spec` "P2" (`:active` is gone at the first frame after `pointerup`). On a real phone: M2.
- **P3** Hover styles are inside `@media (hover: hover) and (pointer: fine)`. Test: `feel-css` static test.
- **P4** Touch targets are 44 px or more (`--tap`). Test: the persona run (small targets count is 0).

## 8. What must not animate

- **N1** Tab content. It swaps in one frame (T1).
- **N2** Typed text, recipe numbers and hints. No count-up.
- **N3** Colors. A chip, an icon or a data color changes in one frame. One exception: the dye colors when the user picks another mix (J3), because there the color is the only thing that changes, on a large area.
- **N4** Screen load. No stagger and no list entrance.
- **N5** Scroll. It is native. No scroll handler writes styles.
- **N6** An idle screen runs no animation, except the skeleton shimmer during a load. Test: `feel.spec` "idle screens are still" (`document.getAnimations()` is empty on each screen).
- **N7** `will-change` is set only while an element moves. Test: `feel-css` static test (allowlist: the open photo viewer, the drag ghost, and the loupe while it shows). The lift shadow of the drag ghost fades by opacity on a pseudo-element, not by a `box-shadow` transition.

## 9. Reduced motion

When the system asks for reduced motion, nothing animates. This is DESIGN rule 5 and it does not change.

- **RM1** After every action in the feel tests (tab tap, sheet open, sheet close, drag release, press), `document.getAnimations()` is empty. Test: `feel.spec` "reduced motion" (the same flows, run again with the setting on).
- **RM2** A sheet opens and closes in one frame. A drag still follows the finger. On release the sheet jumps to its end place.
- **RM3** The nav marker jumps.
- **RM4** The pressed state still shows, at once. Test: `feel-press.spec` "press with reduced motion".
- **RM5** No script waits for the end of a transition that does not run. Test: `feel-sheet.spec` "reduced motion: close completes".
- On a real phone: M8.

## 10. What the web cannot match

| Native | Limit on the web | What we do |
|---|---|---|
| System haptics | iPhone Safari has no vibration API | Nothing in this version. Every signal is visual |
| 120 Hz for script-driven frames | Safari runs script frames at 60 Hz | Timed motion is CSS, so the browser can run it off the main thread. Only the finger drag is script |
| Edge swipe back | Safari owns the gesture | We do not fake it. We skip our fade after it (T3) |
| Sheet sizes and drag from the sheet body | Possible, but fragile on iPhone | One size, header drag |
| Glass that bends light | Not in Safari | The docked paper bar stays |

## 11. Manual checks on a real iPhone

One session, with the screen recording on. Note the phone model, the iOS version and whether Low Power Mode is on.

- **M1** Tap Journal, Shelf, Journal fast. The screen changes at once with no fade. The marker slides.
- **M2** Press and hold a chip and a button. Each shrinks while held.
- **M3** Open an explainer. Close it with the X, then with a tap outside.
- **M4** Drag the sheet down a little and let go: it comes back. Drag far: it closes. Flick: it closes and keeps the speed of the finger.
- **M5** Start a close, catch the sheet and push it up: it stays open.
- **M6** During the drag the dark background gets lighter.
- **M7** Open a recipe and swipe back from the screen edge: there is no second fade.
- **M8** Turn on Reduce Motion: tabs and sheets change with no motion.
- **M9** Turn on Low Power Mode: repeat M1 and M3 and note any stutter. Pull the journal past its top and its bottom: nothing odd happens.

The recording is measured with the same tracker as the reference. Targets: the content swaps 2 frames or less after the bar reacts, with no cross-fade frame; the sheet open reaches 50% and 80% within 2 frames of the reference times; no position repeats in the middle of a motion.

## 12. Transitions without frame artifacts

Each transition (a sheet, the photo viewer, a toast, a fold, a change of screen) is checked frame by frame, open and close. `docs/transitions.md` lists them, with the code that starts each one (`bun scripts/transitions.mjs`).

- **F1 Hand-off.** A sheet that replaces an open sheet takes over its backdrop at full strength in the same frame. The old backdrop goes at once. The screen does not get lighter between the two sheets. When the new sheet closes, the old one gets its backdrop back.
- **F2 Close by an action.** A close that the parent starts (a button in the sheet, a save, another sheet) slides out like a close by the X. Only a close motion that already ended closes at once.
- **F3 Backdrop with the panel.** The backdrop uses the curve and the time of the panel: the soft spring on open, the sheet close class on close, the release curve after a drag. It never leads or trails the panel by more than 30% of the motion. It ends in the same frame as the panel, 40 ms before the end of the transition (`atEnd` in src/fold.js), so WebKit does not show its start value for one frame. Test: `no-jitter.spec` "the scrim gets dark one time".
- **F4 First frame.** The first frame of a sheet open and of a fold open holds still: the panel stays down and the backdrop clear (a sheet), or the content under the fold stays at its old place (a fold). The motion starts in the next frame. Safari can need 70 ms or more for the first frame of a new sheet or of the yarn picker, and a motion that starts in that frame jumps.
- **F5 Focus.** The first focus of a sheet goes to its title (no focus ring after a tap). The close button gets focus only from the keyboard.
- **F6 Toast.** A toast rises and fades in, and fades out with a short drop (`--dur`, `--ease-out`). It never shows or goes in one frame. It does not cover the nav bar or the row "more" of the recipe card, and "Saved" on the card is in its own free place. Its time is in src/toast.js: 2.5 s or more, 6 s with an action, 7 s for a failure, and it waits while a finger, the mouse or the focus is on it. Tests: `toast`, `toast-card`, `ux-feedback.spec`, `photo-to-recipe.spec`.
- **F7 Fold.** A fold (color data, the yarn picker) changes its height in one frame, because layout does not animate (C6). The content under it moves from its old place on the soft spring by transform (FLIP, `src/fold.js`), and the fold fades in (180 ms) or fades out first (120 ms). The time of the fade out starts at its first frame, so a busy phone gives it up to 100 ms more. The open starts at opacity 0.01, not 0, so WebKit paints the fold in the held frame. The fade starts in the held frame too, so the first frame of the move has only the move. The frame callbacks write the transform of each frame from the exact spring (`src/spring.js`, as the sheet drag does), and one frame moves by at most 34 ms of the curve. Not a CSS transition and not a Web Animation: in WebKit both sometimes painted the last frame of the move at its start place (the content under the yarn picker jumped 588 px and came back), with each curve that we tried.
- **F8 Keyboard.** A sheet has its place from its first frame. A name sheet opens with its field in focus, so it keeps room for the keyboard from the start: its card goes down to the bottom of the screen, the keyboard comes over the empty part, and no control moves. The phone keeps the size of its keyboard (`src/viewport.js`), and an iPhone starts with a guess. The room only grows: a higher keyboard moves the sheet up one time, on the soft spring (`flip` in `src/fold.js`), and Done moves nothing. In a sheet with a list, a tap on its field makes the room on the soft spring, and the room goes with the keyboard. When Safari moves the visible part over the page, the sheet moves with it in the same frame, so it stays still on the glass. A close takes the full card down, and no keyboard event moves it then. Measured in Mobile Safari (iOS 27.2 Simulator): one resize for the full keyboard, near the end of its motion. Test: `keyboard-sheet` (component and e2e), `no-jitter`.
- **F9 Its place first.** What can come has its place before it shows: a message under a field is in the gap under it, a second unit is in the line of the label, a text that takes the place of another one has the size of the larger one (`Swap`), and a note that takes the place of a button has the height of the button. A save, a wrong value or a wait then moves nothing. A row of picks keeps its length while the picker is open. Proof: `e2e/in-place.spec.mjs` and the sweep (`playwright.sweep.config.mjs`), which uses each control and gives a flag for each move that is not in `e2e/sweep/planned.mjs`.
- **F10 A list makes room.** When their tap puts a part in a list or takes one away, what is under it goes from its old place to its new one on the soft spring by transform, as under a fold. A new part fades in, and it waits 120 ms when something makes room for it, so no text is over other text (`src/soft.js`, attribute `data-soft`). The control that the user tapped stays at its place on the screen: when content comes or goes over it, the page scrolls by that much. Only for a tap, a choice in a list of the phone, or a card that the user drops in a bin, not for typing, a scroll, a sync, another screen or more than 6 parts. Use it only where content really comes or goes. A message or a state has its place from the start.

Frame gate. `e2e/frames/probe.js` reads each frame in the page (after all frame callbacks); `e2e/frames/analyze.mjs` gives flags:

| Flag | Meaning |
|---|---|
| jump | one frame moves a panel, a dye in the jar or the content under a fold more than 40% of its travel |
| back | a panel or a dye moves more than 2 px against its direction |
| pop | a panel, toast, fold or new dye shows or goes in one frame, with no motion |
| flash | the backdrop gets lighter during an open or darker during a close by more than 0.15; a view transition on a tab swap |
| lead | the backdrop differs from the shown part of the panel by more than 0.3 |
| band | the dialog or the clip box scrolled (S12) |
| double | two dialogs that stay, two screens, two toasts, or a part made again while it shows |
| shift | the heading or the nav bar moves under an overlay, or the nav bar moves on a change of screen; the jar, a dye line or a row of the mixes moves or gets another height when the user picks another mix |
| overlap | a toast covers the nav bar |
| stuck | a dialog, the scroll lock or a toast is still there after a close |

- **G1 Gate.** `npx playwright test e2e/frames.spec.mjs`: each scenario of `e2e/frames/scenarios.mjs` must give zero flags. `test/transitions.test.js` fails when a transition has no scenario.
- **G2 Proof.** `e2e/frames-plant.spec.mjs` plants eight artifacts in the real app (an instant close, the old hand-off flash, a toast with no fade, the band, a fold jump, a new dye with no fade, dye lines with the height of their text, a backdrop that leaves first). Each must give its flag. If one does not, the gate is blind and does not count.

## 13. Not in this version

Each of these needs its own change and its own evidence first: a glass bar, slide transitions with a direction, a native switch with its haptic, delight moments, drag from the sheet body, and a new timing for the photo viewer.
