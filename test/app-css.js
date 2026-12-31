// All app styles as one text, in the order of the imports in src/ui/app.css.
import { readFileSync } from 'node:fs';

const at = new URL('../src/ui/app.css', import.meta.url);
const IMPORT = /^@import '(\.\/css\/[\w-]+\.css)';$/gm;
export const cssFiles = [...readFileSync(at, 'utf8').matchAll(IMPORT)].map((m) => m[1]);
export const appCss = cssFiles.map((f) => readFileSync(new URL(f, at), 'utf8')).join('\n');
