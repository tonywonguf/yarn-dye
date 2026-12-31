// Five people with goals. Each journey uses the shortest path the app offers today, so a
// better app shows up as fewer taps, fewer keys and less time, with the same script.
import { powerUserData, seedScript } from "./seed.mjs";

const photo = new URL("../fixtures/warm-scene.png", import.meta.url).pathname;
const iphone = {
  viewport: { width: 393, height: 659 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
};
const phone = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

// Tap a point given in image pixels (640 x 480 fixture, contain fit) on the viewfinder.
async function tapPhoto(j, x, y) {
  const layer = j.page.locator(".finder .tap-layer");
  const b = await layer.boundingBox();
  const s = Math.min(b.width / 640, b.height / 480);
  const pos = {
    x: (b.width - 640 * s) / 2 + x * s,
    y: (b.height - 480 * s) / 2 + y * s,
  };
  j.taps++;
  if (j.p.touch) await j.page.touchscreen.tap(b.x + pos.x, b.y + pos.y);
  else await layer.click({ position: pos });
}

// Put the open journal color into a new bin, by the shortest path that exists.
async function intoNewBin(j, name) {
  const p = j.page;
  await j.step("open move sheet", () =>
    j.tap(p.getByRole("button", { name: /move to bin/ })),
  );
  const inline = p
    .locator("dialog[open]")
    .getByRole("textbox", { name: /new bin name/i });
  if (await inline.count()) {
    // The row is the field: one tap opens the keyboard, Enter makes the bin and moves the color.
    await j.step("new bin inline", () => j.type(inline, name, { enter: true }));
  } else {
    await j.step("long way: close sheet", () =>
      j.tap(p.locator("dialog[open]").getByRole("button", { name: "Close" })),
    );
    await j.step("long way: journal", () =>
      j.tap(p.getByRole("link", { name: "Journal" })),
    );
    await j.step("long way: new bin", async () => {
      await j.tap(p.getByRole("button", { name: "new bin", exact: true }));
      await j.type(p.getByRole("textbox", { name: "name" }), name);
      await j.tap(p.getByRole("button", { name: "Make bin" }));
    });
    await j.step("long way: reopen color", () =>
      j.tap(p.getByTestId("journal-card").first()),
    );
    await j.step("long way: move", async () => {
      await j.tap(p.getByRole("button", { name: /move to bin/ }));
      await j.tap(
        p
          .locator("dialog[open]")
          .getByRole("button", { name: new RegExp(name) }),
      );
    });
  }
  await p
    .getByRole("button", { name: new RegExp(`move to bin · ${name}`) })
    .waitFor({ timeout: 5000 });
}

export const PERSONAS = [
  {
    id: "first-timer",
    title: "First-time dyer on iPhone",
    device: iphone,
    touch: true,
    async run(j) {
      const p = j.page;
      await j.step("open app", () => j.goto("/#/"));
      await j.step("choose a photo", async () => {
        const chooser = p.waitForEvent("filechooser", { timeout: 8000 });
        chooser.catch(() => {});
        await j.tap(p.locator("button", { hasText: "Choose a photo" }));
        await (await chooser).setFiles(photo);
        await p.locator('.finder[data-mode="still"]').waitFor();
      });
      await j.step("tap white card mode", () =>
        j.tap(p.getByRole("button", { name: "white card" })),
      );
      await j.step("tap the card", () => tapPhoto(j, 150, 240));
      await j.step("tap the yarn", () => tapPhoto(j, 470, 240));
      await p.getByTestId("hex").waitFor();
      j.goal("color sampled");
      await j.step("open recipe", () =>
        j.tap(p.getByRole("link", { name: /Get the recipe/ })),
      );
      await j.step("save", () =>
        j.tap(p.getByRole("button", { name: "Save to journal" })),
      );
      j.goal("saved to journal");
      await j.step("journal", () =>
        j.tap(p.getByRole("link", { name: "Journal" })),
      );
      await j.step("open the color", () =>
        j.tap(p.getByTestId("journal-card").first()),
      );
      await intoNewBin(j, "First batch");
      j.goal("color in a new bin");
    },
  },
  {
    id: "power-user",
    title: "Power user: 200 dyes, 50 yarns, 300 colors",
    device: phone,
    touch: true,
    init: seedScript(powerUserData()),
    async run(j) {
      const p = j.page;
      await j.step("open yarn shelf", () => j.goto("/#/shelf/yarn"));
      await j.step("search yarn", () =>
        j.type(p.getByRole("searchbox"), "Rowan"),
      );
      await p.getByText("Rowan Base 7").first().waitFor();
      j.goal("found a yarn");
      await j.step("journal", () =>
        j.tap(p.getByRole("link", { name: "Journal" })),
      );
      await j.step("open a loose color", () =>
        j.tap(
          p.getByTestId("journal-card").filter({ hasText: "Color 3" }).first(),
        ),
      );
      await j.step("move sheet", () =>
        j.tap(p.getByRole("button", { name: /move to bin/ })),
      );
      await j.step("pick Blues", () =>
        j.tap(p.locator("dialog[open]").getByRole("button", { name: /Blues/ })),
      );
      await p.getByRole("button", { name: /move to bin · Blues/ }).waitFor();
      j.goal("moved into a bin");
      await j.step("dye shelf", () =>
        j.tap(p.getByRole("link", { name: "Shelf" })),
      );
      await j.step("remove a dye", () =>
        j.tap(p.getByTestId("jar-row").filter({ hasText: /Dye 5\D/ })),
      );
      await j.step("confirm in the jar sheet", () =>
        j.tap(p.getByRole("button", { name: "Remove from shelf" })),
      );
      await j.step("undo", () =>
        j.tap(p.getByRole("button", { name: "Undo" })),
      );
      await p.getByTestId("jar-row").filter({ hasText: /Dye 5\D/ }).waitFor();
      j.goal("remove and undo");
      await j.step("scroll to the end", async () => {
        await p.mouse.wheel(0, 30000);
        await p.waitForTimeout(400);
      });
    },
  },
  {
    id: "one-thumb",
    title: "One thumb, bottom 60% of the screen",
    device: phone,
    touch: true,
    thumb: true,
    async run(j) {
      const p = j.page;
      await j.step("open app", () => j.goto("/#/"));
      await j.step("type a hex", async () => {
        await j.type(p.getByRole("textbox", { name: /hex/i }), "#2E6DB4");
        await j.tap(p.getByRole("button", { name: "Go" }));
      });
      // The result sheet has Save in thumb reach; the recipe card keeps it in the header.
      await j.step("save", () =>
        j.tap(p.getByRole("button", { name: "Save to journal" })),
      );
      j.goal("saved");
      await j.step("journal", () =>
        j.tap(p.getByRole("link", { name: "Journal" })),
      );
      await j.step("open color", () =>
        j.tap(p.getByTestId("journal-card").first()),
      );
      await j.step("back", () =>
        j.tap(p.getByRole("link", { name: "Journal" })),
      );
      await j.step("profile", () => j.tap(p.getByTestId("me-btn")));
      j.goal("reached profile");
    },
  },
  {
    id: "screen-reader",
    title: "VoiceOver-style: keyboard, roles and names only",
    device: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
    keyboard: true,
    async run(j) {
      const p = j.page;
      await j.step("open app", () => j.goto("/#/"));
      await j.step("type a hex", () =>
        j.type(p.getByRole("textbox", { name: /hex/i }), "#7A3E9D", {
          enter: true,
        }),
      );
      await j.step("open recipe", () =>
        j.tap(p.getByRole("link", { name: /Get the recipe/ })),
      );
      await j.step("save", () =>
        j.tap(p.getByRole("button", { name: "Save to journal" })),
      );
      j.goal("saved");
      await j.step("move to a new bin", async () => {
        await intoNewBin(j, "Purples");
      });
      j.goal("in a bin");
      await j.step("profile", () =>
        j.tap(p.getByRole("link", { name: /profile/i })),
      );
      await j.step("change color", async () => {
        const change = p.getByRole("button", {
          name: /change (my )?(yarn )?colou?r/i,
        });
        if (await change.count()) await j.tap(change);
        await j.type(p.getByRole("textbox", { name: /hex/i }), "#1F7A4D", {
          enter: true,
        });
      });
      j.goal("avatar color set");
    },
  },
  {
    id: "slow-3g",
    title: "Slow 3G, then offline",
    device: phone,
    touch: true,
    network: {
      latency: 400,
      download: (400 * 1024) / 8,
      upload: (400 * 1024) / 8,
    },
    async run(j) {
      const p = j.page;
      await j.step("cold open", async () => {
        await j.goto("/#/");
        await p.getByRole("textbox", { name: /hex/i }).waitFor();
      });
      j.goal("usable on slow 3G");
      await j.step("type a hex", async () => {
        await j.type(p.getByRole("textbox", { name: /hex/i }), "#E8A33D");
        await j.tap(p.getByRole("button", { name: "Go" }));
      });
      await j.step("open recipe", () =>
        j.tap(p.getByRole("link", { name: /Get the recipe/ })),
      );
      await p.locator('[data-testid="pot-line"]').first().waitFor();
      j.goal("recipe shown");
      await p.evaluate(
        () => navigator.serviceWorker && navigator.serviceWorker.ready,
      );
      await p.waitForTimeout(1500); // let the worker finish caching on the slow line
      await j.step("go offline and reload", async () => {
        await p.context().setOffline(true);
        await j.reload();
        await p
          .getByRole("link", { name: "Journal" })
          .waitFor({ timeout: 8000 });
      });
      await j.step("journal offline", () =>
        j.tap(p.getByRole("link", { name: "Journal" })),
      );
      await j.step("shelf offline", () =>
        j.tap(p.getByRole("link", { name: "Shelf" })),
      );
      await p.getByRole("heading").first().waitFor();
      await j.step("profile offline", () => j.tap(p.getByTestId("me-btn")));
      await p.getByRole("heading", { name: /profile/ }).waitFor();
      j.goal("every screen offline");
    },
  },
];
