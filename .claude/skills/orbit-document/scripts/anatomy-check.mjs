#!/usr/bin/env node
// Measures the rendered anatomy diagrams on a component's docs pages. Read-only; needs Storybook running.
//   --component <Name>   exported component name
//   --out <dir>          where to write screenshots (outside the repository)
// Finds: parts not found, hidden or cut off; markers that overlap or leave the diagram; lines that cross text.
// It cannot know whether a marker is on the *right* element: compare `pointsAt` and the screenshots with the names.
// Exit code: 0 no problems, 1 problems found, 2 could not run.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { componentIndex, explain } from "./components.mjs";

const option = key => { const i = process.argv.indexOf(`--${key}`); return i < 0 ? undefined : process.argv[i + 1]; };
const stop = message => { console.error(message); process.exit(2); };
const name = option("component"), out = option("out");
if (!name) stop("--component <Name> is required");
if (!out) stop("--out <dir> is required");
const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const config = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../references/vibe.config.json"), "utf8"));
process.chdir(root);
const found = componentIndex(config).resolve(name);
if (found.problem) stop(explain(found));
const { url, root: storybookRoot, views } = config.storybook;
fs.mkdirSync(out, { recursive: true });

let index, chromium;
try { index = await (await fetch(`${url}/index.json`)).json(); } catch { stop(`Storybook is not reachable at ${url}; diagrams not verified`); }
try { ({ chromium } = createRequire(path.join(root, "package.json"))("playwright")); } catch { stop("Playwright is not installed; diagrams not verified"); }
const folders = found.docs.map(d => `${d}/`);
const pages = Object.values(index.entries).filter(e => e.type === "docs" && folders.some(f => path.join(storybookRoot, e.importPath).startsWith(f)));
if (!pages.length) stop(`no docs page for ${name} in Storybook`);

// Runs in the page. Relies only on what the Anatomy block renders: a hidden, inert picture next to a list.
function inspect() {
  const box = e => e.getBoundingClientRect();
  const near = (a, b) => Math.abs(a - b) <= 1;
  const label = e => `<${e.tagName.toLowerCase()}>${["data-part", "data-vibe", "aria-label", "role"].filter(a => e.getAttribute(a)).map(a => ` ${a}="${e.getAttribute(a)}"`).join("")}${e.textContent.trim() ? ` "${e.textContent.trim().slice(0, 40)}"` : ""}`;
  return [...document.querySelectorAll('[aria-hidden="true"][inert]')].filter(c => c.querySelector(":scope > svg") && c.parentElement.parentElement.querySelector("ol")).map(canvas => {
    const block = canvas.parentElement.parentElement;
    const component = canvas.firstElementChild;
    const names = [...block.querySelectorAll("ol > li")].map(li => li.lastElementChild.firstElementChild.textContent);
    const markers = [...canvas.querySelectorAll(":scope > span")];
    const groups = [...canvas.querySelectorAll(":scope > svg > g")];
    const problems = [], parts = [], area = box(canvas);
    const texts = [];
    const walker = document.createTreeWalker(component, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if (walker.currentNode.data.trim()) {
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      texts.push({ node: walker.currentNode, rects: [...range.getClientRects()] });
    }
    const placed = [];
    let next = 0;
    markers.forEach((marker, i) => {
      const part = { number: i + 1, name: names[i] };
      parts.push(part);
      if (getComputedStyle(marker).visibility === "hidden") return problems.push(`${part.name}: not found in the example`);
      const m = box(marker), line = groups[next++].querySelector("line"), at = k => +line.getAttribute(k);
      const [x1, y1, x2, y2] = [area.left + at("x1"), area.top + at("y1"), area.left + at("x2"), area.top + at("y2")];
      const above = y1 < y2;
      placed.push({ name: part.name, m });
      const hits = [...component.querySelectorAll("*")].filter(e => { const r = box(e), gap = above ? r.top - y2 : y2 - r.bottom; return near(r.left + r.width / 2, x2) && gap >= 0 && gap <= 8; });
      part.pointsAt = hits.map(label).slice(-3).join(" > ");
      const target = hits[hits.length - 1];
      if (!target) return problems.push(`${part.name}: the line does not end at an element`);
      const t = box(target);
      if (t.width < 4 || t.height < 4 || getComputedStyle(target).visibility === "hidden") problems.push(`${part.name}: points at something invisible`);
      for (let p = target.parentElement; p && p !== canvas; p = p.parentElement) {
        const style = getComputedStyle(p), c = box(p);
        if ((style.overflowX !== "visible" && (t.left < c.left - 1 || t.right > c.right + 1)) || (style.overflowY !== "visible" && (t.top < c.top - 1 || t.bottom > c.bottom + 1))) { problems.push(`${part.name}: cut off by the component`); break; }
      }
      if (m.left < area.left - 1 || m.right > area.right + 1) problems.push(`${part.name}: marker is outside the diagram`);
      for (const { node, rects } of texts) {
        if (hits.some(h => h.contains(node))) continue;
        const crossed = rects.some(r => Array.from({ length: 60 }, (_, s) => s / 59).some(s => { const x = x1 + (x2 - x1) * s, y = y1 + (y2 - y1) * s; return x > r.left && x < r.right && y > r.top && y < r.bottom; }));
        if (crossed) problems.push(`${part.name}: line crosses the text "${node.data.trim().slice(0, 40)}"`);
      }
    });
    placed.forEach((a, i) => placed.slice(i + 1).forEach(b => { if (a.m.left < b.m.right && b.m.left < a.m.right && a.m.top < b.m.bottom && b.m.top < a.m.bottom) problems.push(`${a.name} and ${b.name}: markers overlap`); }));
    const stage = canvas.parentElement;
    if (stage.scrollWidth > stage.clientWidth + 1) problems.push("the diagram is wider than its area and scrolls");
    block.setAttribute("data-orbit-check", "");
    return { parts, problems };
  });
}

let browser;
try { browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch()); } catch { stop("no browser available for Playwright; diagrams not verified"); }
const results = [];
try {
  await Promise.all(pages.flatMap(entry => views.map(async view => {
    const page = await browser.newPage({ viewport: { width: view.width, height: 1200 } });
    await page.goto(`${url}/iframe.html?viewMode=docs&id=${entry.id}&globals=${view.globals}`);
    await page.waitForSelector("#storybook-docs h1", { timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1500);
    const diagrams = await page.evaluate(inspect);
    const shots = await page.locator("[data-orbit-check]").all();
    for (const [i, shot] of shots.entries()) {
      diagrams[i].screenshot = path.join(out, `${entry.id}-${view.name.replace(/\W+/g, "-").toLowerCase()}-${i + 1}.png`);
      await shot.screenshot({ path: diagrams[i].screenshot });
    }
    results.push({ page: entry.id, view: view.name, diagrams });
  })));
} catch (e) { await browser.close(); stop(`page did not render: ${e.message.split("\n")[0]}`); }
await browser.close();
results.sort((a, b) => (a.page + a.view).localeCompare(b.page + b.view));
console.log(JSON.stringify({ result: !results.some(r => r.diagrams.length) ? "no-diagrams" : results.some(r => r.diagrams.some(d => d.problems.length)) ? "problems" : "ok", results }, null, 1));
process.exit(results.some(r => r.diagrams.some(d => d.problems.length)) ? 1 : 0);
