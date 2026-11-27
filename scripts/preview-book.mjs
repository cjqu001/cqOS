// Renders each design-book page to PNG, to check clipping and legibility
// without a PDF viewer. Run `npm run docs` first.
// Usage: node scripts/preview-book.mjs [outDir]
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = process.argv[2] ?? join(ROOT, "docs", "design-book", "pages");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const page = await browser.newPage({ viewport: { width: 1056, height: 816 } });
await page.emulateMedia({ media: "print" });
await page.goto(pathToFileURL(join(ROOT, "docs", "design-book", "book.html")).href);
await page.waitForTimeout(800);
const sections = await page.$$("section.page");
for (let i = 0; i < sections.length; i++) {
  await sections[i].screenshot({ path: join(out, `p${String(i + 1).padStart(2, "0")}.png`) });
}
console.log(`rendered ${sections.length} pages → ${out}`);
await browser.close();
