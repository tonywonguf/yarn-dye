// Persona harness core: a Journey wraps a Playwright page, counts what a person does
// (taps, keystrokes, time to each goal) and reads friction numbers from the page itself.
// Nothing here opens screenshots or traces; failing steps save one screenshot path only.

// Collected in the page from the first script on: long tasks, layout shifts, event timing, LCP.
export const METRICS_INIT = () => {
  const m = (window.__pm = {
    lt: [],
    cls: 0,
    shifts: 0,
    ev: new Map(),
    lcp: 0,
    frames: [],
  });
  const obs = (type, fn, extra = {}) => {
    try {
      new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({
        type,
        buffered: true,
        ...extra,
      });
    } catch {}
  };
  obs("longtask", (e) => m.lt.push(Math.round(e.duration)));
  obs("layout-shift", (e) => {
    if (!e.hadRecentInput) {
      m.cls += e.value;
      m.shifts++;
    }
  });
  obs(
    "event",
    (e) => {
      if (!e.interactionId) return;
      const prev = m.ev.get(e.interactionId);
      if (!prev || e.duration > prev.d)
        m.ev.set(e.interactionId, { d: e.duration, n: e.name });
    },
    { durationThreshold: 16 },
  );
  obs("largest-contentful-paint", (e) => (m.lcp = Math.round(e.startTime)));
};

// Friction audit of the current screen, run in the page. Returns plain numbers and short labels.
export const AUDIT = () => {
  const sel =
    'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=slider],[role=switch],[role=tab],[tabindex="0"]';
  const vw = innerWidth;
  const vh = innerHeight;
  const name = (el) => {
    const l = el.getAttribute("aria-label");
    if (l && l.trim()) return l.trim();
    const by = el.getAttribute("aria-labelledby");
    if (by)
      return by
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || "")
        .join(" ")
        .trim();
    if (el.labels && el.labels.length)
      return [...el.labels]
        .map((x) => x.textContent)
        .join(" ")
        .trim();
    const t = (el.innerText || el.textContent || "").trim();
    if (t) return t;
    return el.getAttribute("title") || el.querySelector("img[alt]")?.alt || "";
  };
  const small = [];
  const unlabeled = [];
  let actionsInMain = 0;
  for (const el of document.querySelectorAll(sel)) {
    if (el.closest('[inert],[aria-hidden="true"]') || el.disabled) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) continue; // sr-only file inputs
    const onScreen = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
    if (!onScreen) continue;
    // Inline links inside running text are exempt (WCAG 2.5.8); a wrapper (.sk) counts for inputs.
    if ((el.tagName === "A" || el.classList.contains("link")) && el.closest("p")) continue;
    const box =
      el.matches("input,textarea,select") &&
      el.parentElement.classList.contains("sk")
        ? el.parentElement.getBoundingClientRect()
        : r;
    // Layout size, not the painted rect: a press animation scales the button for a moment.
    // A ::after layer with a negative inset makes the hit area bigger (the info buttons).
    const a = getComputedStyle(el, "::after");
    const grow =
      a.content !== "none" && a.position === "absolute"
        ? Math.max(0, -parseFloat(a.top) || 0)
        : 0;
    const w = (el.offsetWidth || box.width) + 2 * grow;
    const h = (el.offsetHeight || box.height) + 2 * grow;
    const tw = box === r ? w : box.width;
    const th = box === r ? h : box.height;
    if (tw < 43.5 || th < 43.5)
      small.push(
        `${el.tagName.toLowerCase()}:${name(el).slice(0, 24) || el.className}`,
      );
    if (!name(el))
      unlabeled.push(
        `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}`,
      );
    if (!el.closest(".nav")) actionsInMain++;
  }
  const overflowX = document.documentElement.scrollWidth > vw + 1;
  return {
    small,
    unlabeled,
    actionsInMain,
    overflowX,
    domNodes: document.getElementsByTagName("*").length,
  };
};

const pct = (arr, p) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

export class Journey {
  constructor(page, persona, outDir) {
    this.page = page;
    this.p = persona;
    this.out = outDir;
    this.taps = 0;
    this.keys = 0;
    this.t0 = Date.now();
    this.goals = [];
    this.steps = [];
    this.thumbMiss = [];
    this.errors = [];
    this.failed = null;
    this.small = new Set();
    this.unlabeled = new Set();
    this.deadEnds = [];
    this.overflow = [];
    this.lt = [];
    this.inp = [];
    this.cls = 0;
    this.shifts = 0;
    this.lcp = [];
    this.vh = 0;
    page.on(
      "console",
      (m) => m.type() === "error" && this.errors.push(m.text().slice(0, 160)),
    );
    page.on("pageerror", (e) =>
      this.errors.push(String(e.message).slice(0, 160)),
    );
  }
  // Read and reset the in-page counters (call before a reload and at the end).
  async harvest() {
    const m = await this.page
      .evaluate(() => {
        const x = window.__pm;
        if (!x) return null;
        const out = {
          lt: x.lt.splice(0),
          cls: x.cls,
          shifts: x.shifts,
          ev: [...x.ev.values()],
          lcp: x.lcp,
        };
        x.cls = 0;
        x.shifts = 0;
        x.ev.clear();
        return out;
      })
      .catch(() => null);
    if (!m) return;
    this.lt.push(...m.lt);
    this.cls += m.cls;
    this.shifts += m.shifts;
    for (const e of m.ev) this.inp.push(Math.round(e.d));
    if (m.lcp) this.lcp.push(m.lcp);
  }
  async goto(url) {
    await this.harvest();
    await this.page.goto(url);
  }
  async reload() {
    await this.harvest();
    await this.page.reload();
  }
  async audit(label) {
    const a = await this.page.evaluate(AUDIT).catch(() => null);
    if (!a) return;
    a.small.forEach((s) => this.small.add(s));
    a.unlabeled.forEach((s) => this.unlabeled.add(s));
    if (a.actionsInMain === 0) this.deadEnds.push(label);
    if (a.overflowX) this.overflow.push(label);
  }
  async reach(locator) {
    if (!this.p.thumb) return;
    const b = await locator.boundingBox().catch(() => null);
    if (!this.vh) this.vh = this.page.viewportSize().height;
    if (b && b.y + b.height / 2 < this.vh * 0.4)
      this.thumbMiss.push(
        (await locator.getAttribute("aria-label").catch(() => "")) ||
          (await locator.innerText().catch(() => "")).slice(0, 24),
      );
  }
  // A step is one thing the person does; the audit runs after it.
  async step(label, fn) {
    const t = Date.now();
    try {
      await fn();
      await this.page.waitForTimeout(this.p.settle ?? 120);
      await this.audit(label);
      this.steps.push({ label, ms: Date.now() - t });
    } catch (e) {
      const shot = `${this.out}/${this.p.id}-fail.png`;
      await this.page.screenshot({ path: shot }).catch(() => {});
      this.failed = {
        step: label,
        error: String(e.message).split("\n")[0].slice(0, 200),
        shot,
      };
      throw e;
    }
  }
  async tap(locator) {
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await this.reach(locator);
    this.taps++;
    if (this.p.keyboard) {
      await locator.focus();
      await this.page.keyboard.press("Enter");
    } else if (this.p.touch) await locator.tap();
    else await locator.click();
  }
  async type(locator, text, { enter = false } = {}) {
    if (this.p.keyboard) await locator.focus();
    else await this.tap(locator);
    await locator.fill("");
    await locator.pressSequentially(text, { delay: 0 });
    this.keys += text.length;
    if (enter) {
      this.keys++;
      await locator.press("Enter");
    }
  }
  async key(k) {
    this.keys++;
    await this.page.keyboard.press(k);
  }
  goal(name) {
    this.goals.push({
      name,
      ms: Date.now() - this.t0,
      taps: this.taps,
      keys: this.keys,
    });
  }
  async result() {
    await this.harvest();
    return {
      persona: this.p.id,
      title: this.p.title,
      ok: !this.failed,
      failed: this.failed,
      taps: this.taps,
      keys: this.keys,
      ms: Date.now() - this.t0,
      goals: this.goals,
      steps: this.steps,
      longTasks: {
        count: this.lt.length,
        max: Math.max(0, ...this.lt),
        total: this.lt.reduce((a, b) => a + b, 0),
      },
      cls: Number(this.cls.toFixed(4)),
      layoutShifts: this.shifts,
      inp: {
        count: this.inp.length,
        p75: pct(this.inp, 75),
        max: Math.max(0, ...this.inp),
      },
      lcp: this.lcp,
      smallTargets: [...this.small],
      unlabeled: [...this.unlabeled],
      thumbMiss: this.thumbMiss,
      deadEnds: this.deadEnds,
      overflowX: this.overflow,
      consoleErrors: this.errors,
    };
  }
}
