import { test, expect } from '@playwright/test';
import { SCENARIOS } from './frames/scenarios.mjs';
import { record } from './frames/run.mjs';

// Proof of the frame harness (FEEL.md section 12): each test plants one artifact in the
// real app (CSS or a script that runs before the app) and the harness must flag it. The same scenarios without
// the plant pass in e2e/frames.spec.mjs, so the flag comes from the plant.
test.use({ serviceWorkers: 'block' });

const sc = (id) => SCENARIOS.find((s) => s.id === id);

const PLANTS = [
  {
    // The sheet closes in one frame: no slide out. The panel goes from rest (pop) or moves all its way in one frame (jump).
    id: 'instant-close',
    scenario: 'explain-hex',
    plant: { css: '.sheet-dlg .sheet-panel { transition: none !important; }' },
    expect: { phase: 'close', flag: ['pop', 'jump'] },
  },
  {
    // The old bug: a sheet that replaces a sheet starts its backdrop from clear, while the old backdrop goes at once.
    id: 'backdrop-flash',
    scenario: 'bin-move',
    plant: {
      js: () => {
        const toggle = DOMTokenList.prototype.toggle;
        DOMTokenList.prototype.toggle = function (c, f) {
          return c === 'handoff' ? toggle.call(this, c, false) : toggle.call(this, c, f);
        };
      },
    },
    expect: { phase: 'open', flag: 'flash' },
  },
  {
    // The toast shows and goes in one frame: no fade.
    id: 'toast-no-fade',
    scenario: 'toast',
    plant: { css: '.toast, .toast.leaving { animation: none !important; }' },
    expect: { phase: 'open', flag: 'pop' },
  },
  {
    // The band (FEEL.md S12, the old iPhone bug): the clip box does not clip, so the moved panel gives the dialog
    // room to scroll, and a scroll of the dialog (Safari scrolls to the focused button) shows sheet text above the panel.
    id: 'band',
    scenario: 'explain-hex',
    plant: {
      css: '.sheet-clip { overflow: visible !important; }',
      js: () => {
        const show = HTMLDialogElement.prototype.showModal;
        HTMLDialogElement.prototype.showModal = function () {
          show.call(this);
          requestAnimationFrame(() => (this.scrollTop = 40));
        };
      },
    },
    expect: { phase: 'open', flag: 'band' },
  },
  {
    // The content under a fold jumps to its new place in one frame (no transform motion).
    // The fold needs content under it, so this uses recipe settings (color data is the last fold of the card).
    id: 'fold-jump',
    scenario: 'fold-settings',
    plant: { css: '.screen *:not(svg *) { transform: none !important; transition: none !important; }' },
    expect: { phase: 'open', flag: 'jump' },
  },
  {
    // The new color is in the jar at once: nothing fades.
    id: 'dye-pop',
    scenario: 'mix-pick',
    plant: { css: '.tint-in { animation: none !important; }' },
    expect: { phase: 'open', flag: 'pop' },
  },
  {
    // The text of only one mix has a place, so the dye lines, the jar and the rows move with the names.
    id: 'dye-shift',
    scenario: 'mix-pick',
    plant: { css: '.swap-off { display: none !important; } .dye-what .swap-on, .dye-what { max-width: 9ch; }' },
    expect: { phase: 'open', flag: 'shift' },
  },
  {
    // The backdrop leaves at once on a close, before the panel.
    id: 'backdrop-lead',
    scenario: 'explain-hex',
    plant: { css: '.sheet-dlg.closing::backdrop { transition-duration: 0s !important; }' },
    expect: { phase: 'close', flag: 'lead' },
  },
];

for (const p of PLANTS) {
  test(`planted: ${p.id} gives ${[p.expect.flag].flat().join(' or ')} on ${p.expect.phase}`, async ({ page }, info) => {
    const { flags, list } = await record(page, sc(p.scenario), { name: `${info.project.name}-plant-${p.id}`, plant: p.plant });
    const want = [p.expect.flag].flat();
    const hit = list.filter((f) => f.phase === p.expect.phase && want.includes(f.flag));
    expect(hit.length, `flags of the planted ${p.id}:\n${flags.join('\n') || '(none)'}`).toBeGreaterThan(0);
  });
}
