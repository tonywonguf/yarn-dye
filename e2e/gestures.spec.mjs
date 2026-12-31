// Direct manipulation: shutter, draggable sampler, new bin, drag to bin, swipe to remove.
// Touch goes through the DevTools protocol, so the page sees real touch pointers (like a thumb).
import { test, expect } from "@playwright/test";
import { deltaEHex } from "./helpers.mjs";
import { keepMoreOpen } from './helpers.mjs';

// These tests are about controls that are now in the fold "more".
test.beforeEach(({ context }) => keepMoreOpen(context));

const photo = new URL("./fixtures/warm-scene.png", import.meta.url).pathname;

async function touch(page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type, pts) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts });
  return {
    // Hold still for ms, then move along pts, then lift.
    async hold(at, ms, pts = [], step = 16) {
      await send("touchStart", [at]);
      await page.waitForTimeout(ms);
      for (const p of pts) {
        await send("touchMove", [p]);
        await page.waitForTimeout(step);
      }
      await send("touchEnd", []);
    },
  };
}
const center = async (loc) => {
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const line = (a, b, n) =>
  Array.from({ length: n }, (_, i) => ({
    x: a.x + ((b.x - a.x) * (i + 1)) / n,
    y: a.y + ((b.y - a.y) * (i + 1)) / n,
  }));

// Image pixel to page point on the viewfinder (640 x 480 fixture, contain fit).
async function photoPoint(page, x, y) {
  const b = await page.locator(".finder .tap-layer").boundingBox();
  const s = Math.min(b.width / 640, b.height / 480);
  return {
    x: b.x + (b.width - 640 * s) / 2 + x * s,
    y: b.y + (b.height - 480 * s) / 2 + y * s,
  };
}

async function seedJournal(
  page,
  { loose = 3, bins = ["Blues", "Gifts"] } = {},
) {
  await page.goto("/#/");
  await page.evaluate(
    ({ loose, bins }) => {
      const folders = bins.map((name, i) => ({
        id: "f" + i,
        name,
        parent: null,
      }));
      const journal = Array.from({ length: loose }, (_, i) => ({
        id: "c" + i,
        hex: ["#FF6F61", "#2E6DB4", "#7BC47F", "#E8A33D"][i % 4],
        name: "Color " + i,
        mix: "M 1",
        conf: null,
        settings: null,
        folderId: null,
        note: "",
        savedAt: new Date(Date.UTC(2026, 11, 1) - i * 1000).toISOString(),
      }));
      localStorage.setItem("yd.v1.folders", JSON.stringify(folders));
      localStorage.setItem("yd.v1.journal", JSON.stringify(journal));
    },
    { loose, bins },
  );
  await page.goto("/#/journal");
  await page.reload();
  await expect(page.getByTestId("journal-card")).toHaveCount(loose);
}
const folderOf = (page, id) =>
  page.evaluate(
    (id) =>
      JSON.parse(localStorage.getItem("yd.v1.journal")).find((e) => e.id === id)
        .folderId,
    id,
  );

test.describe("camera", () => {
  test("the round camera button opens the camera, takes the photo, and starts over", async ({
    page,
  }) => {
    await page.goto("/#/");
    const shutter = page.getByTestId("shutter");
    await expect(shutter).toHaveAttribute("aria-label", "Open the camera");
    await shutter.click();
    await expect(page.locator(".finder")).toHaveAttribute("data-mode", "live");
    await page.waitForFunction(
      () => document.querySelector(".finder video")?.videoWidth > 0,
    );
    await expect(shutter).toHaveAttribute("aria-label", "Take the photo");
    await shutter.click();
    await expect(page.locator(".finder")).toHaveAttribute("data-mode", "still");
    await expect(page.locator(".finder canvas.shot")).toBeVisible();
    // A tap on the screen still samples; the shutter is not the only way.
    await page
      .locator(".finder .tap-layer")
      .click({ position: { x: 200, y: 200 } });
    await expect(page.getByTestId("hex")).toHaveText(/^#[0-9A-F]{6}$/);
    await expect(shutter).toHaveAttribute("aria-label", "Take a new photo");
    await shutter.click();
    await expect(page.locator(".finder")).toHaveAttribute("data-mode", "live");
    // On other screens it is a plain link back to the camera.
    await page.goto("/#/journal");
    await expect(page.getByTestId("shutter")).toHaveAttribute(
      "aria-label",
      "Camera",
    );
    await page.getByTestId("shutter").click();
    await expect(page).toHaveURL(/#\/$/);
  });

  test("drag the sampler: live color and loupe while dragging, lands on the yarn color", async ({
    page,
  }) => {
    await page.goto("/#/");
    await page.getByTestId("file").setInputFiles(photo);
    await page.getByRole("button", { name: "white card" }).click();
    const card = await photoPoint(page, 150, 240);
    await page.touchscreen.tap(card.x, card.y);
    await expect(page.getByRole("button", { name: "white card" })).toHaveAttribute("aria-pressed", "false");
    // Press on the card area (white), then drag to the yarn (coral) without lifting.
    const from = await photoPoint(page, 320, 90);
    const to = await photoPoint(page, 470, 240);
    const t = await touch(page);
    const hexes = [];
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [from],
    });
    await expect(page.getByTestId("loupe")).toHaveClass(/on/);
    for (const p of line(from, to, 12)) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [p],
      });
      await page.waitForTimeout(30);
      hexes.push(await page.locator(".loupe .lhex").textContent());
    }
    // The color changed during the drag (live), not only at the end.
    expect(new Set(hexes).size).toBeGreaterThan(2);
    // The loupe sits above the finger.
    const lb = await page.getByTestId("loupe").boundingBox();
    expect(lb.y + lb.height).toBeLessThan(to.y);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page.getByTestId("loupe")).not.toHaveClass(/on/);
    const hex = await page.getByTestId("hex").textContent();
    expect(deltaEHex(hex, "#FF6F61")).toBeLessThan(5);
    expect(t).toBeTruthy();
    // The ring sits where the finger ended.
    const ring = await center(page.getByTestId("yarn-mark"));
    expect(Math.hypot(ring.x - to.x, ring.y - to.y)).toBeLessThan(6);
  });

  test("keyboard: arrows move the sampler and resample", async ({ page }) => {
    await page.goto("/#/");
    await page.getByTestId("file").setInputFiles(photo);
    const layer = page.getByTestId("tap-layer");
    await layer.focus();
    await page.keyboard.press("Enter"); // samples the middle
    const h1 = await page.getByTestId("hex").textContent();
    for (let i = 0; i < 6; i++) await page.keyboard.press("Shift+ArrowRight");
    await expect(page.getByTestId("hex")).not.toHaveText(h1);
    await expect(layer).toHaveAttribute("aria-describedby", "tap-help");
  });
});

test.describe("bins", () => {
  test("move sheet: new bin inline, Enter makes it and moves the color, one Undo", async ({
    page,
  }) => {
    await page.goto("/#/recipe/2E6DB4");
    await page.getByRole("button", { name: "Save to journal" }).click();
    await page.getByRole("button", { name: /move to bin/ }).click();
    const field = page
      .locator("dialog[open]")
      .getByRole("textbox", { name: "New bin name" });
    await expect(field).toBeVisible();
    await field.click();
    await expect(field).toBeFocused();
    await field.fill("Gifts");
    await expect(
      page
        .locator("dialog[open]")
        .getByRole("button", { name: "make and move" }),
    ).toBeVisible();
    await field.press("Enter");
    await expect(
      page.getByRole("button", { name: /move to bin · Gifts/ }),
    ).toBeVisible();
    await expect(page.locator(".toast")).toContainText(
      "Moved to the new bin Gifts",
    );
    const folders = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("yd.v1.folders")),
    );
    expect(folders.map((f) => f.name)).toEqual(["Gifts"]);
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(
      page.getByRole("button", { name: /^move to bin$/ }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem("yd.v1.folders")).length,
      ),
    ).toBe(0);
  });

  test("touch: long-press lifts a color, the bin highlights, drop moves it, Undo puts it back", async ({
    page,
  }) => {
    await seedJournal(page);
    const card = page.getByTestId("journal-card").first();
    const bin = page.locator('[data-bin-id="f0"]');
    const a = await center(card);
    const b = await center(bin);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [a],
    });
    await page.waitForTimeout(480);
    await expect(page.locator(".drag-ghost")).toHaveCount(1);
    for (const p of line(a, b, 10)) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [p],
      });
      await page.waitForTimeout(16);
    }
    await expect(bin).toHaveClass(/drop-target/);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page.locator(".drag-ghost")).toHaveCount(0);
    await expect.poll(() => folderOf(page, "c0")).toBe("f0");
    await expect(page.locator(".toast")).toContainText("Moved to Blues");
    // Still on the journal: no navigation from the lifted link.
    await expect(page).toHaveURL(/#\/journal$/);
    await expect(page.getByTestId("journal-card")).toHaveCount(2);
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => folderOf(page, "c0")).toBe(null);
  });

  test("touch: a fling scrolls and never drags", async ({ page }) => {
    await seedJournal(page, { loose: 24 });
    const a = await center(page.getByTestId("journal-card").nth(2));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [a],
    });
    for (const p of line(a, { x: a.x, y: a.y - 300 }, 6)) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [p],
      });
      await page.waitForTimeout(8);
    }
    await page.waitForTimeout(500); // past the hold time with the finger still down
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page.locator(".drag-ghost")).toHaveCount(0);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(50);
    expect(
      await page.evaluate(() =>
        JSON.parse(localStorage.getItem("yd.v1.journal")).every(
          (e) => e.folderId === null,
        ),
      ),
    ).toBe(true);
  });

  test("touch: a hold without a move opens the move sheet; a tap opens the color", async ({
    page,
  }) => {
    await seedJournal(page);
    const a = await center(page.getByTestId("journal-card").nth(1));
    const t = await touch(page);
    await t.hold(a, 480);
    await expect(page.locator("dialog[open]")).toContainText("move Color 1");
    await page
      .locator("dialog[open]")
      .getByRole("button", { name: /Gifts/ })
      .click();
    await expect.poll(() => folderOf(page, "c1")).toBe("f1");
    await page.getByTestId("journal-card").first().tap();
    await expect(page).toHaveURL(/#\/recipe\//);
  });

  test("mouse: drag a color onto a bin", async ({ page }) => {
    await seedJournal(page);
    const a = await center(page.getByTestId("journal-card").first());
    const b = await center(page.locator('[data-bin-id="f1"]'));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    for (const p of line(a, b, 8)) await page.mouse.move(p.x, p.y);
    await expect(page.locator('[data-bin-id="f1"]')).toHaveClass(/drop-target/);
    await page.mouse.up();
    await expect.poll(() => folderOf(page, "c0")).toBe("f1");
    await expect(page).toHaveURL(/#\/journal$/);
  });

  test("drag near the bottom edge scrolls the page", async ({ page }) => {
    await seedJournal(page, { loose: 30 });
    const a = await center(page.getByTestId("journal-card").first());
    const vh = page.viewportSize().height;
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x, a.y + 20);
    await page.mouse.move(a.x, vh - 100);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
    await page.mouse.up();
    expect(await folderOf(page, "c0")).toBe(null);
  });

  test("a card near the bottom edge stays under the finger until it moves to the edge", async ({
    page,
  }) => {
    await seedJournal(page, { loose: 30 });
    const { width, height } = page.viewportSize();
    const bar = await page.locator("nav.nav").evaluate((n) => n.offsetHeight);
    // The card that is under a point in the edge zone.
    const y = height - bar - 30;
    await page.evaluate(
      ([x, y]) => {
        const c = document.querySelectorAll('[data-testid="journal-card"]')[6];
        const r = c.getBoundingClientRect();
        scrollBy(0, r.top + r.height / 2 - y);
      },
      [width / 2, y],
    );
    const at = await page.evaluate(() => scrollY);
    const x = (await center(page.getByTestId("journal-card").nth(6))).x;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, p) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [p] : [] });
    await touch("touchStart", { x, y });
    await page.waitForTimeout(700);
    await expect(page.locator(".drag-ghost")).toHaveCount(1);
    expect(await page.evaluate(() => scrollY)).toBe(at);
    await touch("touchMove", { x, y: y + 15 });
    await expect
      .poll(() => page.evaluate(() => scrollY))
      .toBeGreaterThan(at + 40);
    await touch("touchEnd");
  });

  test("keyboard and screen reader: a move button per color opens the move sheet", async ({
    page,
  }) => {
    await seedJournal(page);
    const btn = page.getByRole("button", { name: "Move Color 0 to a bin" });
    await btn.focus();
    await expect(btn).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator("dialog[open]")).toContainText("move Color 0");
    await page
      .locator("dialog[open]")
      .getByRole("textbox", { name: "New bin name" })
      .fill("Reds");
    await page.keyboard.press("Enter");
    await expect
      .poll(async () =>
        (
          await page.evaluate(() =>
            JSON.parse(localStorage.getItem("yd.v1.folders")),
          )
        ).map((f) => f.name),
      )
      .toContain("Reds");
  });
});

test.describe("swipe to remove", () => {
  test("a dye row swiped far left is removed with Undo; a short swipe snaps back", async ({
    page,
  }) => {
    await page.goto("/#/shelf");
    const rows = page.getByTestId("swipe-row");
    await expect(rows.first()).toBeVisible(); // count only after the shelf rendered (race under load)
    const n = await rows.count();
    const first = rows.first();
    const b = await first.boundingBox();
    const y = b.y + b.height / 2;
    const t = await touch(page);
    // Short swipe: snaps back, nothing removed.
    await t.hold(
      { x: b.x + b.width - 40, y },
      10,
      line({ x: b.x + b.width - 40, y }, { x: b.x + b.width - 90, y }, 5),
    );
    await expect(rows).toHaveCount(n);
    // Vertical move: a scroll, not a swipe.
    await t.hold(
      { x: b.x + b.width - 40, y },
      10,
      line(
        { x: b.x + b.width - 40, y },
        { x: b.x + b.width - 50, y: y - 120 },
        5,
      ),
    );
    await expect(rows).toHaveCount(n);
    // The scroll moved the row: measure again. Far swipe: removed.
    const b2 = await first.boundingBox();
    const y2 = b2.y + b2.height / 2;
    await t.hold(
      { x: b2.x + b2.width - 30, y: y2 },
      10,
      line({ x: b2.x + b2.width - 30, y: y2 }, { x: b2.x + 20, y: y2 }, 10),
    );
    await expect(rows).toHaveCount(n - 1);
    await page.locator(".toast").getByRole("button", { name: "Undo" }).click();
    await expect(rows).toHaveCount(n);
  });

  test("a fast flick left removes a yarn row", async ({ page }) => {
    await page.goto("/#/");
    await page.evaluate(() =>
      localStorage.setItem(
        "yd.v1.yarn",
        JSON.stringify([
          {
            id: "y1",
            brand: "Malabrigo",
            name: "Rios",
            fibers: [{ id: "merino", pct: 100 }],
            weight: "worsted",
            g: 100,
            len: 210,
            unit: "yd",
            skeins: 2,
          },
        ]),
      ),
    );
    await page.goto("/#/shelf/yarn");
    await page.reload();
    const row = page.getByTestId("yarn-row");
    const b = await row.boundingBox();
    const y = b.y + b.height / 2;
    const t = await touch(page);
    await t.hold(
      { x: b.x + b.width - 40, y },
      10,
      line({ x: b.x + b.width - 40, y }, { x: b.x + b.width - 120, y }, 3),
      8,
    );
    await expect(row).toHaveCount(0);
    await expect(page.locator(".toast")).toContainText(
      "Removed Malabrigo Rios",
    );
  });
});

test.describe("motion", () => {
  test("reduced motion: drop and sheet happen at once, nothing animates", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedJournal(page);
    const a = await center(page.getByTestId("journal-card").first());
    const b = await center(page.locator('[data-bin-id="f0"]'));
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    for (const p of line(a, b, 6)) await page.mouse.move(p.x, p.y);
    await page.mouse.up();
    await expect.poll(() => folderOf(page, "c0"), { timeout: 300 }).toBe("f0");
    const anim = await page.evaluate(() => document.getAnimations().length);
    expect(anim).toBe(0);
  });

  test("buttons give press feedback with a transform only", async ({
    page,
  }) => {
    await page.goto("/#/shelf");
    const t = await page
      .locator(".chip")
      .first()
      .evaluate((e) => getComputedStyle(e).transitionProperty);
    expect(t).toBe("transform");
  });
});
