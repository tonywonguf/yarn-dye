import { test, expect } from '@playwright/test';
import { SCENARIOS } from './frames/scenarios.mjs';
import { record } from './frames/run.mjs';

// Frame gate (FEEL.md section 12): every transition, open and close, is recorded
// frame by frame by e2e/frames/probe.js and must give zero flags. The samples go to test-results/frames.
test.use({ serviceWorkers: 'block' });

for (const sc of SCENARIOS) {
  test(`frames: ${sc.id}`, async ({ page }, info) => {
    test.skip(!!sc.skip, sc.skip);
    const { flags } = await record(page, sc, { name: `${info.project.name}-${sc.id}${info.repeatEachIndex ? `-r${info.repeatEachIndex}` : ""}` });
    expect(flags, flags.join('\n')).toEqual([]);
  });
}
