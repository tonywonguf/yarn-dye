// Summary table of a persona run (about 20 lines). Usage: node scripts/persona-report.mjs [DIR] [--compare OLD_DIR]
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const argv = process.argv.slice(2);
const cmpAt = argv.indexOf("--compare");
const old = cmpAt >= 0 ? argv.splice(cmpAt, 2)[1] : null;
const latest = () => {
  const root = "/tmp/personas";
  return join(
    root,
    readdirSync(root)
      .filter((d) => !d.startsWith("."))
      .sort()
      .at(-1),
  );
};
const dir = argv[0] || latest();
const load = (d) =>
  Object.fromEntries(
    readdirSync(d)
      .filter((f) => f.endsWith(".json"))
      .map((f) => {
        const r = JSON.parse(readFileSync(join(d, f), "utf8"));
        return [r.persona, r];
      }),
  );
const now = load(dir);
const before = old && existsSync(old) ? load(old) : {};

const cols = [
  ["ok", (r) => (r.ok ? "yes" : "NO")],
  ["taps", (r) => r.taps],
  ["keys", (r) => r.keys],
  ["sec", (r) => (r.ms / 1000).toFixed(1)],
  ["INPp75", (r) => r.inp.p75],
  ["INPmax", (r) => r.inp.max],
  ["LT>50", (r) => r.longTasks.count],
  ["LTmax", (r) => r.longTasks.max],
  ["CLS", (r) => r.cls],
  ["<44pt", (r) => r.smallTargets.length],
  ["thumb", (r) => r.thumbMiss.length],
  ["dead", (r) => r.deadEnds.length],
  ["nolabel", (r) => r.unlabeled.length],
  ["errors", (r) => r.consoleErrors.length],
];
const pad = (s, n) => String(s).padStart(n);
const lines = [];
lines.push(`personas: ${dir}${old ? `  (vs ${old})` : ""}`);
lines.push(pad("persona", 14) + cols.map(([k]) => pad(k, 8)).join(""));
for (const [id, r] of Object.entries(now)) {
  lines.push(pad(id, 14) + cols.map(([, f]) => pad(f(r), 8)).join(""));
  if (before[id])
    lines.push(
      pad("  before", 14) + cols.map(([, f]) => pad(f(before[id]), 8)).join(""),
    );
}
const all = Object.values(now);
const uniq = (k) => [...new Set(all.flatMap((r) => r[k]))];
const show = (label, xs) =>
  xs.length &&
  lines.push(
    `${label} (${xs.length}): ${xs.slice(0, 6).join(", ")}${xs.length > 6 ? " …" : ""}`,
  );
show("small targets", uniq("smallTargets"));
show("unlabeled", uniq("unlabeled"));
show("thumb misses", uniq("thumbMiss"));
show("dead ends", uniq("deadEnds"));
show("console errors", uniq("consoleErrors"));
for (const r of all)
  if (r.failed)
    lines.push(
      `FAIL ${r.persona} at "${r.failed.step}": ${r.failed.error} (shot ${r.failed.shot})`,
    );
console.log(lines.slice(0, 24).join("\n"));
