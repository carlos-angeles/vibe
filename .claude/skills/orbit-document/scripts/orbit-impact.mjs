#!/usr/bin/env node
// Deterministic half of Orbit impact analysis. Prints facts as JSON and never writes a file.
// Design-system specifics come from "impact" in the config file.
//   styles   --component <Name> [--match <text>] [--all yes] compiled color (or all) declarations, every selector and state
//   contrast [--since <Name>] < input.json                   WCAG 2.2 contrast today and as proposed, per theme;
//                                                            with --since, from the component's reference to today
//   token    --token <name>                                  values per theme, derived tokens, who uses it and when it shows
//   usage    --component <Name> [--where prop=value,...]     where a component is rendered, optionally by variant
//   variant  --component <Name> --prop <prop> --value <v>    what removing one variant value would break; simulated in memory
//   changed  --component <Name>                              what the open changes found by orbit-check did: contrast, public API, breakage
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { componentIndex, explain } from "./components.mjs";

const [command, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, "")] = rest[i + 1];
const fail = message => { console.error(message); process.exit(1); };

process.chdir(execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim());
const here = path.dirname(fileURLToPath(import.meta.url));
const settings = JSON.parse(fs.readFileSync(args.config || path.join(here, "../references/vibe.config.json"), "utf8")), config = settings.impact;
const load = name => {
  try { return createRequire(path.resolve(config.toolsFrom))(name); } catch { return fail(`${name} is not installed; run the repository's install step first`); }
};
const problems = [];
const posix = p => p.split(path.sep).join("/");
const read = f => fs.readFileSync(f, "utf8");
const tokenName = t => "--" + String(t).replace(/^-+/, "");
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const refs = value => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]);

// ---- Styles: compiled from source, so mixins, nesting and variables are already expanded ----
const sass = ["styles", "contrast", "token", "changed"].includes(command) ? load("sass") : null;
const postcss = sass && load("postcss");
function compile(file) {
  const importer = { findFileUrl(url) {
    for (const [from, to] of Object.entries(config.importAliases)) if (url.startsWith(from)) return pathToFileURL(path.resolve(to, url.slice(from.length)));
    return null;
  } };
  return postcss.parse(sass.compile(file, { importers: [importer], logger: sass.Logger.silent }).css);
}
// Only conditions that hold by default: @supports yes, @media (print, reduced motion, ...) no.
const conditional = node => { for (let p = node.parent; p; p = p.parent) if (p.type === "atrule" && p.name !== "supports") return true; return false; };

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (e.isDirectory()) return ["node_modules", "dist", "__tests__", "__snapshots__", "__stories__"].includes(e.name) ? [] : walk(path.join(dir, e.name));
    return /\.(test|stories)\./.test(e.name) ? [] : [posix(path.join(dir, e.name))];
  });
}
const sourceDirs = config.sources.flatMap(p => {
  const [base, tail] = p.split("*");
  return tail === undefined ? [p] : fs.readdirSync(base).map(d => posix(path.join(base, d, tail)));
}).filter(d => fs.existsSync(d));
const sources = sourceDirs.flatMap(walk);
// The unit a designer would name: the first component folder in the path, else the package.
const unitOf = file => {
  const dir = sourceDirs.find(d => file.startsWith(d + "/"));
  return file.slice(dir.length + 1).split("/").slice(0, -1).find(p => /^[A-Z]/.test(p)) || dir.split("/").at(-2);
};
function rulesOf(file) {
  let css;
  try { css = compile(file); } catch (e) { problems.push(`not scanned, could not compile: ${file} (${e.message.split("\n")[0]})`); return []; }
  const out = [];
  css.walkDecls(d => { if (d.parent.type === "rule" && !conditional(d.parent)) out.push({ selectors: d.parent.selectors, prop: d.prop, value: d.value }); });
  return out;
}

// ---- Themes: the custom properties in force for each theme's class combination ----
// `undo` ({ prop, selector, before, after }) puts earlier token definitions back, to rebuild the themes as they were.
function readThemes(undo = []) {
  const css = compile(config.styleEntry);
  const applies = (selector, classes) => {
    if (selector === ":root") return true;
    if (/[\s>+~:[]/.test(selector)) return false;
    const own = [...selector.matchAll(/\.([\w-]+)/g)].map(m => m[1]);
    return own.length > 0 && own.every(c => classes.includes(c));
  };
  const weight = s => (s === ":root" ? 10 : (s.match(/\./g) || []).length * 10 + (/^[a-z]/i.test(s) ? 1 : 0));
  const squash = v => v.replace(/\s+/g, " ").trim(), undone = new Set();
  const themes = Object.fromEntries(Object.entries(config.themes).map(([theme, classes]) => {
    const hits = [];
    css.walkRules(rule => {
      const matching = conditional(rule) ? [] : rule.selectors.filter(s => applies(s, classes));
      if (matching.length) rule.walkDecls(/^--/, d => {
        const edit = undo.find(u => u.after !== null && u.prop === d.prop && rule.selectors.includes(u.selector) && squash(u.after) === squash(d.value));
        if (edit) undone.add(edit);
        if (!edit || edit.before !== null) hits.push({ weight: Math.max(...matching.map(weight)), order: hits.length, prop: d.prop, value: edit ? edit.before : d.value });
      });
    });
    for (const u of undo) if (u.after === null) { undone.add(u); if (applies(u.selector, classes)) hits.push({ weight: weight(u.selector), order: hits.length, prop: u.prop, value: u.before }); }
    hits.sort((a, b) => a.weight - b.weight || a.order - b.order);
    return [theme, Object.fromEntries(hits.map(h => [h.prop, h.value]))];
  }));
  for (const u of undo) if (!undone.has(u)) problems.push(`earlier value of ${u.prop} (${u.selector}) could not be put back; compare it by hand: ${u.before} to ${u.after}`);
  return themes;
}

// ---- Color ----
const splitTop = (s, separator) => {
  const out = [""]; let depth = 0;
  for (const c of s) { if (c === "(") depth++; if (c === ")") depth--; if (c === separator && !depth) out.push(""); else out[out.length - 1] += c; }
  return out.map(x => x.trim());
};
function expand(value, tokens, seen = []) {
  const start = value.indexOf("var(");
  if (start < 0) return value;
  let end = start + 4;
  for (let depth = 1; depth && end < value.length; end++) { if (value[end] === "(") depth++; if (value[end] === ")") depth--; }
  const [name, ...fallback] = splitTop(value.slice(start + 4, end - 1), ",");
  if (seen.includes(name)) throw new Error(`${name} refers to itself`);
  const definition = tokens[name] ?? (fallback.length ? fallback.join(",") : undefined);
  if (definition === undefined) throw new Error(`${name} is not defined in this theme`);
  return expand(value.slice(0, start) + expand(definition, tokens, [...seen, name]) + value.slice(end), tokens, seen);
}
// Returns [r, g, b, a] with r, g, b in 0-255, unrounded.
function parseColor(text) {
  const s = text.trim().toLowerCase();
  let m;
  if (s === "transparent") return [0, 0, 0, 0];
  if ((m = s.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/))) {
    const h = m[1].length < 5 ? [...m[1]].map(c => c + c).join("") : m[1];
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1);
  }
  const amount = (v, scale) => (v.endsWith("%") ? (parseFloat(v) / 100) * scale : parseFloat(v));
  if ((m = s.match(/^(rgb|hsl)a?\(([^()]*)\)$/))) {
    const p = m[2].split(/[\s,/]+/).filter(Boolean);
    const alpha = p[3] === undefined ? 1 : amount(p[3], 1);
    let color = p.slice(0, 3).map(v => amount(v, 255));
    if (m[1] === "hsl") {
      const [h, sat, light] = [parseFloat(p[0]), parseFloat(p[1]) / 100, parseFloat(p[2]) / 100];
      color = [0, 8, 4].map(n => { const k = (((n + h / 30) % 12) + 12) % 12; return 255 * (light - sat * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); });
    }
    if (p.length >= 3 && [...color, alpha].every(Number.isFinite)) return [...color, alpha];
  }
  if ((m = s.match(/^color-mix\((.*)\)$/))) {
    const [space, ...parts] = splitTop(m[1], ",");
    if (space === "in srgb" && parts.length === 2) {
      const mix = parts.map(p => { const q = p.match(/^(.*?)\s+([\d.]+)%$/); return { color: parseColor(q ? q[1] : p), share: q ? q[2] / 100 : null }; });
      let [a, b] = mix.map(x => x.share);
      if (a === null && b === null) a = b = 0.5; else { a ??= 1 - b; b ??= 1 - a; }
      const total = a + b, x = mix[0].color, y = mix[1].color;
      const alpha = (x[3] * a + y[3] * b) / total;
      return alpha ? [0, 1, 2].map(i => (x[i] * x[3] * a + y[i] * y[3] * b) / total / alpha).concat(alpha * Math.min(1, total)) : [0, 0, 0, 0];
    }
  }
  throw new Error(`"${text}" is not an exact color`);
}
const resolve = (value, tokens) => parseColor(expand(value.startsWith("--") ? `var(${value})` : value, tokens));
const over = (top, under) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
const luminance = c => c.slice(0, 3).map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const hex = c => "#" + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, "0")).join("") + (c[3] < 1 ? ` at ${Math.round(c[3] * 100)}%` : "");
const shown = r => Math.floor(r * 100) / 100; // never rounds a failing ratio up to its threshold
const RULES = { text: [4.5, "1.4.3"], "large-text": [3, "1.4.3"], "non-text": [3, "1.4.11"], disabled: [null, "exempt: inactive component"] };

function runContrast() {
  // {"tokens": {"--primary-color": "#d83a52"}, "themes": ["Light"],            optional global change and its scope
  //  "pairs": [{"name": "", "kind": "text|large-text|non-text|disabled", "foreground": "", "background": "" or ["bottom", "top"],
  //             "proposed": {"foreground": "", "background": ""}}]}
  // Values are exact colors or token names. Leave "background" out when it depends on placement: theme surfaces are used.
  let input;
  try { input = JSON.parse(fs.readFileSync(0, "utf8")); } catch (e) { fail(`contrast reads its input as JSON on stdin (${e.message})`); }
  const current = readThemes(), themes = args.since ? readThemes(tokenEdits(evidenceFor(args.since))) : current, scope = input.themes || Object.keys(themes);
  for (const t of scope) if (!themes[t]) fail(`unknown theme ${t}; known: ${Object.keys(themes).join(", ")}`);
  const changed = Object.fromEntries(Object.entries(input.tokens || {}).map(([k, v]) => [tokenName(k), v.startsWith("--") ? `var(${v})` : v]));
  for (const t of Object.keys(changed)) if (!Object.values(themes).some(x => x[t])) fail(`${t} is not a token in this design system`);
  const after = Object.fromEntries(Object.entries(current).map(([t, x]) => [t, scope.includes(t) ? { ...x, ...changed } : x]));
  // A proposed value must be exact: "red" is a family of colors, not a value.
  for (const v of [...Object.values(changed), ...(input.pairs || []).flatMap(p => Object.values(p.proposed || {}).flat())]) {
    try { resolve(v, after[scope[0]]); } catch (e) { if (/exact/.test(e.message)) fail(`${e.message}. Give a hex, rgb or hsl value, or a token name.`); }
  }
  const pairs = [...(input.pairs || [])];
  if (args.since || Object.keys(changed).length) for (const [foreground, background, kind] of config.contrastPairs) {
    if (!pairs.some(p => p.foreground === foreground && p.background === background)) pairs.push({ name: `${foreground} on ${background}`, kind, foreground, background, automatic: true });
  }
  const values = [...Object.values(changed), ...(input.pairs || []).flatMap(p => Object.values(p.proposed || {}).flat())];
  return { secondaryThemes: config.secondaryThemes, results: compare(pairs, themes, after, scope, config.surfaces, args.since ? MADE : undefined), tokensWithTheSameValue: sameValue(values, themes, after, scope, changed) };
}
const MADE = ["before", "now"]; // labels for a change already made
// The one place contrast is judged: each pair with the tokens as they were and as they become.
function compare(pairs, themes, after, scope, surfaces, [first, second] = ["today", "proposed"]) {
  const measure = (fg, bg, tokens) => {
    const layers = [].concat(bg).map(l => resolve(l, tokens));
    if (layers[0][3] < 1) throw new Error("background is see-through; the result depends on what is behind it");
    const base = layers.reduce((under, top) => over(top, under)), front = resolve(fg, tokens);
    return { ratio: contrast(over(front, base), base), fg: hex(front), bg: hex(base) };
  };
  const results = [];
  for (const pair of pairs) {
    const kind = pair.kind || "text", rule = RULES[kind];
    if (!rule) fail(`kind must be one of ${Object.keys(RULES).join(", ")}: ${pair.name}`);
    if (!pair.foreground) fail(`foreground is required: ${pair.name}`);
    for (const background of pair.background ? [pair.background] : surfaces) {
      const byTheme = {};
      for (const theme of scope) {
        const attempt = (fg, bg, tokens) => { try { return measure(fg, bg, tokens); } catch (e) { return { unknown: e.message }; } };
        const now = pair.added ? { added: true, ratio: Infinity } : attempt(pair.foreground, background, themes[theme]);
        const next = attempt(pair.proposed?.foreground ?? pair.foreground, pair.proposed?.background ?? background, after[theme]);
        const same = now.fg === next.fg && now.bg === next.bg && now.unknown === next.unknown;
        if (same && pair.automatic) continue;
        const pass = r => r.ratio >= rule[0];
        const status = now.unknown || next.unknown ? "unknown" : rule[0] === null ? "exempt" : same ? (pass(now) ? "unchanged" : "existing-issue-unchanged")
          : pass(now) ? (pass(next) ? "passes" : "new-issue") : pass(next) ? "fixes-existing-issue" : next.ratio < now.ratio ? "existing-issue-worse" : "existing-issue-remains";
        const view = r => (r.added ? "did not exist" : r.unknown ? { unknown: r.unknown } : { ratio: shown(r.ratio), foreground: r.fg, background: r.bg });
        byTheme[theme] = { status, [first]: view(now), ...(same ? {} : { [second]: view(next) }) };
      }
      if (Object.keys(byTheme).length) results.push({ pair: pair.name, kind, needs: rule[0], criterion: rule[1], ...(pair.background ? {} : { ifPlacedOn: background }), byTheme });
    }
  }
  return results;
}
// Tokens that already have exactly the proposed value: a new color may duplicate an existing meaning.
function sameValue(values, themes, after, scope, changed) {
  const sameAs = {};
  for (const value of new Set(values)) for (const theme of scope) {
    let target; try { target = hex(resolve(value, after[theme])); } catch { continue; }
    const names = Object.keys(themes[theme]).filter(t => { if (changed[t] || t === value) return false; try { return hex(resolve(t, themes[theme])) === target; } catch { return false; } });
    if (names.length) (sameAs[value] ||= {})[theme] = names;
  }
  return sameAs;
}

function runToken() {
  const token = tokenName(args.token), themes = readThemes();
  if (!Object.values(themes).some(t => t[token])) fail(`${token} is not a token in this design system`);
  const values = {}, derived = {};
  for (const [theme, tokens] of Object.entries(themes)) {
    let resolved; try { resolved = hex(resolve(token, tokens)); } catch (e) { resolved = `unknown: ${e.message}`; }
    values[theme] = { definition: tokens[token] ?? "not defined", resolved };
    const reached = new Set([token]);
    for (let size = 0; size !== reached.size;) { size = reached.size; for (const [t, v] of Object.entries(tokens)) if (refs(v).some(r => reached.has(r))) reached.add(t); }
    reached.delete(token);
    for (const t of reached) (derived[t] ||= []).push(theme);
  }
  const direct = {}, indirect = {}, uses = [];
  for (const file of sources.filter(f => /\.scss$/.test(f) && !path.basename(f).startsWith("_"))) for (const rule of rulesOf(file)) for (const ref of new Set(refs(rule.value))) {
    const target = ref === token ? direct : derived[ref] ? indirect : null;
    if (!target) continue;
    const entry = (target[unitOf(file)] ||= {}), key = target === direct ? rule.prop : `${rule.prop} via ${ref}`;
    (entry[key] ||= new Set()); rule.selectors.forEach(s => entry[key].add(s));
    uses.push({ unit: unitOf(file), part: path.basename(file).split(".")[0], ref, selectors: rule.selectors });
  }
  const tidy = group => Object.fromEntries(Object.entries(group).sort().map(([unit, props]) => [unit, Object.fromEntries(Object.entries(props).map(([p, s]) => [p, [...s].slice(0, 4).concat(s.size > 4 ? [`and ${s.size - 4} more`] : [])]))]));
  const names = [token, ...Object.keys(derived)];
  const named = new RegExp(`["'\`(\\s](${names.flatMap(n => [escape(n), escape(n.slice(2))]).join("|")})["'\`),\\s]`);
  const inCode = [...new Set(sources.filter(f => /\.tsx?$/.test(f) && !config.tokenLists.includes(f) && named.test(read(f))))];
  const inDocs = config.docs.flatMap(walkDocs).filter(f => new RegExp(`${escape(token)}(?![\\w-])`).test(read(f)));
  const units = new Set([...Object.keys(direct), ...Object.keys(indirect)]);
  // Using a token is not the same as visibly changing: say when each use shows, per theme, since derived links differ.
  const byThemes = {};
  for (const theme of Object.keys(themes)) {
    const group = { inDefaultLook: [], onlyInSomeStatesOrVariants: {}, unclear: {} };
    for (const unit of [...units].sort()) {
      const linked = uses.filter(u => u.unit === unit && (u.ref === token || derived[u.ref]?.includes(theme)));
      if (!linked.length) continue;
      const shown = linked.map(u => ({ part: u.part, ...whenShown(unit, u.selectors) })), base = shown.filter(x => x.byDefault);
      // An optional part (Tipseen's media, say) has its own default look; name it.
      if (base.length) { const names = [...new Set(base.map(x => x.part))]; group.inDefaultLook.push(names.includes(unit) ? unit : `${unit} (${names.join(", ")})`); continue; }
      const list = key => [...new Set(shown.flatMap(x => x[key]))].slice(0, 6);
      if (list("unclear").length) group.unclear[unit] = [...list("waits"), ...list("unclear").map(x => `${x}?`)]; else group.onlyInSomeStatesOrVariants[unit] = list("waits");
    }
    (byThemes[JSON.stringify(group)] ||= []).push(theme);
  }
  return { token, values, derivedTokens: derived,
    summary: { usedDirectlyBy: Object.keys(direct).sort(), onlyThroughDerivedTokens: Object.keys(indirect).filter(u => !direct[u]).sort(), whenItShows: Object.entries(byThemes).map(([group, names]) => ({ themes: names, ...JSON.parse(group) })) },
    usedDirectly: tidy(direct), usedThroughDerivedTokens: tidy(indirect), namedInCode: inCode, namedInDocs: inDocs, rendersAnAffectedComponent: renderers(units) };
}

// When does a style show? By default = with default props, no interaction. Otherwise what it waits for: a state (hover, focus, ...)
// or a class added only for some props, content or moments. Unclear = a class whose condition cannot be read from the code.
function classFacts() {
  const ts = load("typescript"), facts = {};
  for (const file of sources.filter(f => f.endsWith(".tsx"))) {
    const text = read(file), fact = (facts[unitOf(file)] ||= { always: new Set(), sometimes: new Set(), defaults: new Set() });
    const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const styles = tree.statements.filter(n => ts.isImportDeclaration(n) && /\.scss$/.test(n.moduleSpecifier.text)).map(n => n.importClause?.name?.text);
    const visit = n => {
      if (ts.isPropertyAccessExpression(n) && styles.includes(n.expression.getText())) {
        const conditions = conditionsOf(ts, n);
        if (!conditions.length) fact.always.add(n.name.text); else if (!conditions.every(c => /^(not:|no) /.test(c))) fact.sometimes.add(n.name.text);
      }
      if (ts.isBindingElement(n) && n.initializer && ts.isStringLiteral(n.initializer)) {
        const value = n.initializer.text, prop = (n.propertyName || n.name).getText();
        for (const name of [value, `${prop}-${value}`]) fact.defaults.add(name.replace(/[-_\s]+(\w)/g, (_, c) => c.toUpperCase()));
      }
      ts.forEachChild(n, visit);
    };
    visit(tree);
  }
  return facts;
}
// Conditions between a node and the component around it: a && b, a ? b : c, if (a), { [class]: a }, { [a]: class }.
function conditionsOf(ts, node) {
  const out = [], text = n => n.getText().replace(/\s+/g, " ").slice(0, 80);
  for (let n = node, p = n.parent; p; n = p, p = p.parent) {
    if (ts.isBinaryExpression(p) && p.right === n && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) out.push(text(p.left));
    else if (ts.isBinaryExpression(p) && p.right === n && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(p.operatorToken.kind)) out.push(`no ${text(p.left)}`);
    else if ((ts.isConditionalExpression(p) || ts.isIfStatement(p)) && n !== (p.condition || p.expression)) out.push(`${n === (p.whenTrue || p.thenStatement) ? "" : "not: "}${text(p.condition || p.expression)}`);
    else if (ts.isPropertyAssignment(p) && p.name === n && ts.isComputedPropertyName(n)) out.push(text(p.initializer));
    else if (ts.isPropertyAssignment(p) && p.initializer === n && ts.isComputedPropertyName(p.name)) out.push(text(p.name.expression)); // { [state]: class }
  }
  return out;
}
let facts;
function whenShown(unit, selectors) {
  facts ??= classFacts();
  const { always, sometimes, defaults } = facts[unit] || { always: new Set(), sometimes: new Set(), defaults: new Set() }, out = { byDefault: false, waits: [], unclear: [] };
  const isDefault = c => defaults.has(c) || [...defaults].some(d => /[a-z][A-Z]/.test(d) && c.startsWith(d) && /[A-Z]/.test(c[d.length]));
  for (const selector of selectors) {
    const plain = selector.replace(/\.(focus-visible)\b/g, ":$1").replace(/:not\((?:[^()]|\([^()]*\))*\)/g, "");
    const states = [...plain.matchAll(/:(hover|focus-visible|focus-within|focus|active|checked|indeterminate|disabled|placeholder-shown|visited|target)\b/g)].map(m => m[1].replace(/focus-.*/, "focus"));
    const classes = [...plain.matchAll(/\.([\w-]+)/g)].map(m => m[1]).filter(c => !always.has(c) && !isDefault(c));
    const known = [...new Set([...states, ...[...plain.matchAll(/\[[^\]]+\]/g)].map(m => m[0]), ...classes.filter(c => sometimes.has(c)).map(c => `.${c}`)])];
    if (known.length) out.waits.push(known.join(" + "));
    else if (classes.length) out.unclear.push(classes.map(c => `.${c}`).join(" + "));
    else out.byDefault = true;
  }
  return out;
}
const walkDocs = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walkDocs(path.join(dir, e.name)) : /\.(mdx|[jt]sx?|scss)$/.test(e.name) ? [posix(path.join(dir, e.name))] : []));

// ---- Component use, from the type checker ----
const isTest = f => /__tests__|\.test\./.test(f);
const inDocs = f => config.docs.some(d => f.startsWith(d + "/"));
const placeOf = f => { if (!inDocs(f)) return unitOf(f); const folders = f.split("/").slice(0, -1); return folders.findLast(p => /^[A-Z]/.test(p)) || folders.at(-1); };
let cache;
// Type-checks the sources. `replace` ({ file: text }) swaps files in memory only, to simulate a change or an earlier state.
function typeProgram(replace = {}) {
  const ts = load("typescript");
  if (!cache) {
    const every = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? (["node_modules", "dist"].includes(e.name) ? [] : every(path.join(dir, e.name))) : /\.tsx?$/.test(e.name) ? [posix(path.join(dir, e.name))] : []));
    const paths = {}; // package name -> source entry, so built output is never read
    for (const group of config.packages) for (const d of fs.readdirSync(group)) {
      const [manifest, entry] = [`${group}/${d}/package.json`, `${group}/${d}/src/index.ts`];
      if (fs.existsSync(manifest) && fs.existsSync(entry)) paths[JSON.parse(read(manifest)).name] = [path.resolve(entry)];
    }
    const options = { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, jsx: ts.JsxEmit.ReactJSX, noEmit: true, skipLibCheck: true, esModuleInterop: true, resolveJsonModule: true, types: [], paths };
    cache = { files: [...new Set([...sourceDirs, ...config.docs].flatMap(every).concat(config.publicEntry))], options, parsed: new Map() };
  }
  const host = ts.createCompilerHost(cache.options), original = host.getSourceFile;
  host.getSourceFile = (file, ...more) => {
    const swapped = replace[posix(path.relative(".", file))];
    if (swapped !== undefined) return ts.createSourceFile(file, swapped, ts.ScriptTarget.Latest, true);
    if (!cache.parsed.has(file)) cache.parsed.set(file, original.call(host, file, ...more));
    return cache.parsed.get(file);
  };
  const exists = host.fileExists; // so a file that has since been deleted can still be imported
  host.fileExists = file => replace[posix(path.relative(".", file))] !== undefined || exists.call(host, file);
  const program = ts.createProgram(cache.files.map(f => path.resolve(f)), cache.options, host);
  return { ts, program, checker: program.getTypeChecker(), files: cache.files.map(f => program.getSourceFile(path.resolve(f))).filter(Boolean) };
}
const fileOf = node => posix(path.relative(".", node.getSourceFile().fileName));
const lineOf = node => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
const parts = type => (type.isUnion() ? type.types : [type]);
const literals = type => parts(type).filter(t => t.isStringLiteral()).map(t => t.value);

function renderTrace({ ts, checker, files }) {
  const declarationOf = symbol => { let s = symbol; if (s && s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s); return s?.declarations?.[0]; };
  // The component's own declaration, through "export default X".
  const settle = d => (d && ts.isExportAssignment(d) && ts.isIdentifier(d.expression) ? declarationOf(checker.getSymbolAtLocation(d.expression)) : d);
  const sites = new Map(); // component declaration -> places that render it
  for (const file of files) if (!isTest(fileOf(file)) && file.fileName.endsWith(".tsx")) {
    const visit = n => {
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
        const target = /^[A-Z]/.test(n.tagName.getText()) && settle(declarationOf(checker.getSymbolAtLocation(n.tagName)));
        if (target) sites.has(target) ? sites.get(target).push(n) : sites.set(target, [n]);
      }
      ts.forEachChild(n, visit);
    };
    visit(file);
  }
  // The outermost function around a node, and the name it is declared under.
  const ownerOf = node => {
    let fn, declaration;
    for (let n = node; n; n = n.parent) { if (ts.isFunctionLike(n)) fn = n; if ((ts.isVariableDeclaration(n) && !ts.isBlock(n.parent.parent.parent)) || ts.isFunctionDeclaration(n)) declaration = n; }
    return { fn, declaration };
  };
  const defaultsOf = fn => Object.fromEntries((fn?.parameters?.[0] && ts.isObjectBindingPattern(fn.parameters[0].name) ? fn.parameters[0].name.elements : []).filter(e => e.initializer && ts.isStringLiteral(e.initializer)).map(e => [(e.propertyName || e.name).getText().replace(/["']/g, ""), e.initializer.text]));
  const functionOf = declaration => { let found; const visit = n => { if (found) return; if (ts.isFunctionLike(n)) found = n; else ts.forEachChild(n, visit); }; visit(declaration); return found; };
  // Which prop of the surrounding component an expression passes on: a name, "..." for all of them, or nothing.
  const passedOn = (expression, owner) => {
    if (!ts.isIdentifier(expression)) return null;
    const d = checker.getSymbolAtLocation(expression)?.valueDeclaration;
    if (!d || !owner.fn) return null;
    if (d === owner.fn.parameters[0]) return "...";
    if (!ts.isBindingElement(d) || !ts.isObjectBindingPattern(d.parent)) return null;
    const holder = d.parent.parent, first = owner.fn.parameters[0];
    if (holder !== first && !(ts.isVariableDeclaration(holder) && holder.initializer && ts.isIdentifier(holder.initializer) && checker.getSymbolAtLocation(holder.initializer)?.valueDeclaration === first)) return null;
    return d.dotDotDotToken ? "..." : (d.propertyName || d.name).getText().replace(/["']/g, "");
  };
  // One wanted prop value at one place. Answers: yes, no, maybe, or { pass: prop, missing } when the surrounding component decides.
  // `missing` is the answer when nobody sets the prop.
  const judge = (element, prop, value, missing, owner) => {
    let answer = missing, why = "default";
    for (const a of element.attributes.properties) {
      if (ts.isJsxSpreadAttribute(a)) {
        const type = checker.getTypeAtLocation(a.expression), given = checker.getPropertyOfType(checker.getApparentType(type), prop);
        if (!given && !(type.flags & ts.TypeFlags.Any)) continue;
        const all = given ? literals(checker.getTypeOfSymbolAtLocation(given, a)) : [], open = !given || !all.length;
        if (answer === "no" && !open && !all.includes(value)) continue;
        const through = passedOn(a.expression, owner);
        if (through === "..." && typeof answer === "string" && answer !== "maybe") { answer = { pass: prop, missing: answer }; why = "passed on"; }
        else { why = answer === "yes" ? "this variant unless the caller changes it" : "only if the caller asks for it"; answer = "maybe"; }
        continue;
      }
      if (a.name.getText() !== prop) continue;
      const init = a.initializer, expression = init && ts.isJsxExpression(init) ? init.expression : init;
      if (expression && ts.isStringLiteralLike(expression)) { answer = expression.text === value ? "yes" : "no"; why = "set here"; continue; }
      if (expression && (expression.kind === ts.SyntaxKind.NullKeyword || ts.isNumericLiteral(expression))) { answer = "no"; continue; }
      const through = expression && passedOn(expression, owner);
      const type = expression && checker.getTypeAtLocation(expression), all = type ? literals(type) : [], closed = all.length > 0 && all.length === parts(type).length;
      if (through && through !== "...") {
        const own = owner.defaults[through], unset = own === undefined ? missing : own === value ? "yes" : "no";
        answer = closed && !all.includes(value) && unset === "no" ? "no" : { pass: through, missing: unset }; why = "passed on"; continue;
      }
      if (closed) answer = all.includes(value) ? (all.length === 1 ? "yes" : "maybe") : missing === "yes" ? "maybe" : "no";
      else answer = "maybe";
      why = `decided while running: ${expression?.getText().replace(/\s+/g, " ").slice(0, 60)}`;
    }
    return { answer, why };
  };
  // where: { prop: value }. Follows components that pass the prop on, so a use hidden behind a wrapper is found.
  const find = (declaration, where, through = [], missing) => {
    const root = defaultsOf(functionOf(declaration)), found = [];
    missing ??= Object.fromEntries(Object.entries(where).map(([p, v]) => [p, root[p] === v ? "yes" : "no"]));
    for (const element of sites.get(declaration) || []) {
      const owner = ownerOf(element); owner.defaults = defaultsOf(owner.fn);
      const verdicts = Object.entries(where).map(([p, v]) => [p, v, judge(element, p, v, missing[p], owner)]);
      if (verdicts.some(([, , j]) => j.answer === "no")) continue;
      const at = fileOf(element), onlyWhen = conditionsOf(ts, element).slice(0, 2);
      const passing = verdicts.filter(([, , j]) => j.answer.pass), maybe = verdicts.some(([, , j]) => j.answer === "maybe");
      if (passing.length && owner.declaration && owner.declaration !== declaration && !through.includes(owner.declaration.name.getText())) {
        const name = owner.declaration.name.getText();
        const inner = find(owner.declaration, Object.fromEntries(passing.map(([, v, j]) => [j.answer.pass, v])), [...through, name], Object.fromEntries(passing.map(([, , j]) => [j.answer.pass, j.answer.missing])));
        found.push({ passesOn: true, component: name, in: placeOf(at), at: `${at}:${lineOf(element)}`, uses: passing.map(([p, , j]) => `${j.answer.pass} becomes ${p}`).join(", "), ...(passing.every(([, , j]) => j.answer.missing === "yes") ? { byDefault: true } : {}) });
        found.push(...inner.map(s => (maybe && s.certain ? { ...s, certain: false, why: `${s.why}; also depends on ${name}` } : s)));
      } else found.push({ certain: !maybe && !passing.length, in: placeOf(at), at: `${at}:${lineOf(element)}`, why: [...new Set(verdicts.map(([, , j]) => (j.why === "default" && through.length ? `relies on the default of ${through.at(-1)}` : j.why)))].join("; "), ...(through.length ? { through: through.join(" > ") } : {}), ...(onlyWhen.length ? { shownOnlyWhen: onlyWhen } : {}) });
    }
    return found;
  };
  const component = name => {
    const matches = [...sites.keys()].filter(d => d.name?.getText() === name && !inDocs(fileOf(d)));
    const declared = files.filter(f => path.basename(f.fileName) === `${name}.tsx` && !inDocs(fileOf(f))).flatMap(f => f.statements.flatMap(n => (ts.isVariableStatement(n) ? [...n.declarationList.declarations] : [n]))).filter(d => d.name?.getText?.() === name && (ts.isVariableDeclaration(d) || ts.isFunctionDeclaration(d)));
    return matches[0] || declared[0] || fail(`no component named ${name}`);
  };
  return { sites, find, component, defaults: d => defaultsOf(functionOf(d)) };
}
function renderers(units) {
  const out = {};
  for (const [declaration, elements] of renderTrace(typeProgram()).sites) {
    const file = fileOf(declaration);
    if (!sourceDirs.some(d => file.startsWith(d + "/")) || !units.has(unitOf(file))) continue;
    for (const e of elements) if (!inDocs(fileOf(e)) && !units.has(unitOf(fileOf(e)))) (out[unitOf(fileOf(e))] ||= new Set()).add(e.tagName.getText());
  }
  return Object.fromEntries(Object.entries(out).sort().map(([k, v]) => [k, [...v]]));
}
// confirmed: renders this variant whenever that part is shown. possible: the caller or the running code decides.
// passesOn: components that forward the prop, so their own users choose. Docs pages are listed apart.
function sortSites(found) {
  const seen = new Set(), unique = found.filter(s => { const k = JSON.stringify(s); return !seen.has(k) && seen.add(k); });
  const pick = test => unique.filter(test).map(({ certain, passesOn, ...s }) => s);
  const pages = {};
  for (const s of unique) if (!s.passesOn && inDocs(s.at)) ((pages[s.in] ||= { confirmed: 0, possible: 0 })[s.certain ? "confirmed" : "possible"]++);
  return { confirmed: pick(s => s.certain && !inDocs(s.at)), possible: pick(s => !s.passesOn && !s.certain && !inDocs(s.at)), passesOn: pick(s => s.passesOn && !inDocs(s.at)), docsExamples: pages };
}
function runUsage() {
  const trace = renderTrace(typeProgram()), where = Object.fromEntries((args.where || "").split(",").filter(Boolean).map(p => p.split("=")));
  return { component: args.component, where, ...sortSites(trace.find(trace.component(args.component), where)) };
}

const propsOf = (type, node, c) => type.getCallSignatures()[0]?.parameters[0] && c.getTypeOfSymbolAtLocation(type.getCallSignatures()[0].parameters[0], node);
const errorsIn = ({ ts, program, files }) => files.flatMap(f => program.getSemanticDiagnostics(f)).map(d => {
  const at = posix(path.relative(".", d.file.fileName));
  return { key: `${at}:${d.start}:${d.code}`, code: d.code, at: `${at}:${d.file.getLineAndCharacterOfPosition(d.start).line + 1}`, message: ts.flattenDiagnosticMessageText(d.messageText, " ").replace(/\s+/g, " ").slice(0, 140) };
});
function groupErrors(errors) {
  const group = test => { const out = {}; for (const e of errors.filter(test)) (out[placeOf(e.at)] ||= []).push(`${e.at.split("/").at(-1)} ${e.message}`); return out; };
  return { components: group(e => !inDocs(e.at) && !isTest(e.at)), docsAndExamples: group(e => inDocs(e.at)), tests: group(e => isTest(e.at)) };
}
function guidanceOn(prop, value, affected) {
  const attribute = new RegExp(`\\b${escape(prop)}=\\{?["']${escape(value)}["']`), word = new RegExp(`\\b${escape(value)}\\b`, "i");
  return config.docs.flatMap(walkDocs).filter(f => f.endsWith(".mdx")).flatMap(f => read(f).split("\n").flatMap((line, i) => (attribute.test(line) || (affected.has(placeOf(f)) && word.test(line)) ? [`${placeOf(f)}, line ${i + 1}: ${line.trim().slice(0, 160)}`] : [])));
}

// ---- Removing a variant value: remove it from the types in memory, then see what no longer type-checks ----
function runVariant() {
  const { component: name, prop, value } = args;
  const today = typeProgram(), { ts, checker } = today, trace = renderTrace(today), declaration = trace.component(name);
  const target = propsOf(checker.getTypeAtLocation(declaration.name), declaration, checker)?.getProperty(prop) || fail(`${name} has no ${prop} property`);
  const known = literals(checker.getTypeOfSymbolAtLocation(target, declaration));
  if (!known.includes(value)) fail(`${name} has no ${prop} "${value}"; it has: ${known.join(", ") || "no fixed list of values"}`);

  // Edit the component's own list of values. If it borrows a shared list, narrow only this property.
  const signature = target.declarations[0], written = signature.type;
  const alias = ts.isTypeReferenceNode(written) && (s => (s && s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s))(checker.getSymbolAtLocation(written.typeName))?.declarations?.[0];
  const own = alias && ts.isTypeAliasDeclaration(alias) && path.dirname(fileOf(alias)) === path.dirname(fileOf(declaration)) ? alias.type : written;
  const member = ts.isUnionTypeNode(own) && own.types.find(t => ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal) && t.literal.text === value);
  const source = own.getSourceFile().text;
  const next = member ? own.types.filter(t => t !== member).map(t => t.getText()).join(" | ") : `Exclude<${own.getText()}, "${value}">`;
  const lines = source.slice(own.getStart(), own.end).split("\n").length - next.split("\n").length; // keep later line numbers
  const after = typeProgram({ [fileOf(own)]: source.slice(0, own.getStart()) + next + "\n".repeat(Math.max(0, lines)) + source.slice(own.end) });

  const before = errorsIn(today), had = new Map(before.map(e => [e.key, e.message]));
  // An error already there counts only if it now also names the removed value (other wording can vary between runs).
  const broken = errorsIn(after).filter(e => !had.has(e.key) || (had.get(e.key) !== e.message && e.message.includes(`"${value}"`) && !had.get(e.key).includes(`"${value}"`)));

  // Public components and types that accept the value today and no longer would.
  const accepted = p => {
    const entry = p.program.getSourceFile(path.resolve(config.publicEntry)), out = {};
    for (const symbol of p.checker.getExportsOfModule(p.checker.getSymbolAtLocation(entry))) {
      const real = symbol.flags & ts.SymbolFlags.Alias ? p.checker.getAliasedSymbol(symbol) : symbol;
      if (real.flags & ts.SymbolFlags.TypeAlias) { if (literals(p.checker.getDeclaredTypeOfSymbol(real)).includes(value)) out[`type ${symbol.name}`] = [""]; continue; }
      if (!/^[A-Z]/.test(symbol.name) || !real.valueDeclaration) continue;
      const props = propsOf(p.checker.getTypeOfSymbolAtLocation(real, entry), entry, p.checker);
      for (const s of props?.getProperties() || []) {
        const type = p.checker.getTypeOfSymbolAtLocation(s, entry);
        if (literals(type).includes(value)) (out[symbol.name] ||= []).push(s.name);
        for (const t of parts(type)) {
          const inner = p.checker.getIndexTypeOfType(t, ts.IndexKind.Number) || t, nested = inner.flags & ts.TypeFlags.Object && inner.getProperty(prop);
          if (nested && !inner.getCallSignatures().length && literals(p.checker.getTypeOfSymbolAtLocation(nested, entry)).includes(value)) (out[symbol.name] ||= []).push(`${s.name}.${prop}`);
        }
      }
    }
    return out;
  };
  const [was, is] = [accepted(today), accepted(after)], lost = {};
  for (const [k, list] of Object.entries(was)) { const gone = [...new Set(list)].filter(x => !is[k]?.includes(x)); if (gone.length) lost[k] = gone; }

  // Components built on this one that have a value of the same name from their own list: easily confused, not affected.
  const builtOnIt = new Set((trace.sites.get(declaration) || []).map(e => fileOf(e)).filter(f => !inDocs(f)).map(placeOf));
  const sameName = Object.keys(was).filter(k => k !== name && builtOnIt.has(k) && was[k].includes(prop) && is[k]?.includes(prop));

  const found = trace.find(declaration, { [prop]: value }), rendered = sortSites(found);
  // Set explicitly but still accepted by the types: a cast, or a type written out by hand.
  const caught = new Set(broken.map(e => e.at.split(":")[0]));
  const uncaught = [...new Set(found.filter(s => s.certain && s.why === "set here" && !caught.has(s.at.split(":")[0])).map(s => s.at))];
  const affected = new Set([name, ...Object.keys(lost), ...found.map(s => s.in), ...broken.map(e => placeOf(e.at))]);
  // Other types that spell the value out, so they describe something that would no longer exist.
  const spelled = [];
  for (const f of today.files) if (!inDocs(fileOf(f)) && !isTest(fileOf(f)) && affected.has(placeOf(fileOf(f)))) {
    const visit = n => {
      if (n !== member && ts.isLiteralTypeNode(n) && ts.isStringLiteral(n.literal) && n.literal.text === value) for (let p = n.parent; p; p = p.parent) if (ts.isPropertySignature(p)) { if (p.name.getText() === prop) spelled.push(`${placeOf(fileOf(f))}: ${p.getText().replace(/\s+/g, " ").slice(0, 100)}`); break; }
      ts.forEachChild(n, visit);
    };
    visit(f);
  }
  const guidance = guidanceOn(prop, value, affected);
  const renamed = new RegExp(`["'](${Object.keys(lost).filter(k => !k.startsWith("type ")).map(escape).join("|")})\\.[^"']+["']\\s*:\\s*["']${escape(value)}["']`);
  const upgrade = config.upgradeTools.flatMap(walkAll).filter(f => /\.(json|[jt]s)$/.test(f) && renamed.test(read(f)));

  const defaults = trace.defaults(declaration);
  return {
    component: name, prop, removed: value, remaining: known.filter(v => v !== value), default: defaults[prop] ?? "none", removesTheDefault: defaults[prop] === value,
    publicApi: { noLongerAccept: lost, usedAsDefaultBy: [...new Set(found.filter(s => s.passesOn && s.byDefault && !inDocs(s.at)).map(s => s.component))], typesThatSpellItOut: [...new Set(spelled)], keepTheirOwnValueOfTheSameName: sameName },
    stopsTypeChecking: groupErrors(broken),
    ...(uncaught.length ? { usesTheTypesDoNotCatch: uncaught } : {}),
    rendered, guidanceMentions: guidance, upgradeToolsThatProduceIt: upgrade,
    checkedWith: { filesChecked: today.files.length, unrelatedTypeErrorsAlreadyPresent: before.length }
  };
}
const walkAll = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? (e.name === "node_modules" ? [] : walkAll(path.join(dir, e.name))) : [posix(path.join(dir, e.name))]));

// ---- Changes already made: the same measurements, from the reference orbit-check keeps to what is there now ----
function evidenceFor(name) {
  try {
    const extra = args.config ? ["--config", args.config] : [];
    return JSON.parse(execFileSync(process.execPath, [path.join(here, "orbit-check.mjs"), "evidence", "--component", name, ...extra], { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] }));
  } catch (e) { return fail(String(e.stderr || e.message).trim()); }
}
function tokenEdits({ changes }) {
  return changes.filter(c => c.key.startsWith("token/")).flatMap(({ key, before, after }) => {
    const m = key.match(/^token\/(--[\w-]+) @ \S+ (.*?)(?: #\d+)?$/);
    return m ? [{ prop: m[1], selector: m[2], before, after }] : [];
  });
}
// Figma's own values, shaped like themes ({ mode: { "--name": "#hex" } }), so the same contrast check reads them.
function figmaThemes(known, all) {
  const values = {}, modes = new Set();
  const list = source => Object.entries(source).filter(([k]) => k.startsWith("figma/variable/")).map(([k, v]) => [k.slice(15), [...v.matchAll(/(?:^|, )([^:,]+): [^,]*?(#[0-9a-f]{6,8})\b/gi)].map(m => [m[1], m[2]])]);
  for (const [, pairs] of [...list(known), ...list(all)]) if (pairs.length > 1) pairs.forEach(([mode]) => modes.add(mode));
  for (const mode of modes.size ? modes : ["Figma"]) values[mode] = Object.fromEntries(list(known).filter(([, p]) => p.length).map(([n, p]) => [`--${n}`, p.length === 1 ? p[0][1] : p.find(([m]) => m === mode)?.[1]]).filter(([, v]) => v));
  return values;
}
function figmaColors({ changes, before, after }) {
  if (!changes.some(c => /^figma\/(variable|.*sample)\//.test(c.key))) return null;
  const [was, is] = [figmaThemes(before, after), figmaThemes(after, before)], code = readThemes();
  const look = (source, key) => {
    if (source[key] === undefined) return null;
    const read = k => Object.fromEntries((source[k] || "").split("; ").filter(x => x.includes("=")).map(x => [x.slice(0, x.indexOf("=")), x.slice(x.indexOf("=") + 1)]));
    return { ...read(key.replace(/sample\/.*/, "sample/default")), ...read(key) };
  };
  const value = v => (v?.startsWith("$") ? `--${v.slice(1)}` : v), pairs = [], restyled = {}, addedColors = [], followed = [], kept = {};
  const base = {}; // per component set: what changed in the default variant
  const isDefault = k => k.endsWith("sample/default"), keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(k => /^figma\/(.*\/)?sample\//.test(k));
  for (const key of keys.sort((x, y) => isDefault(y) - isDefault(x))) {
    const [a, b] = [look(before, key), look(after, key)], name = key.replace(/^figma\/(.*?)sample\//, "$1");
    if (!b) continue;
    const moved = a ? Object.keys(b).filter(k => a[k] !== b[k]) : [];
    const set = key.replace(/sample\/.*/, ""), what = Object.fromEntries(moved.map(k => [k, `${a[k]} -> ${b[k]}`]));
    if (isDefault(key)) base[set] = what;
    // Variants that only inherit the default's change are named once; those that kept their own color may now look out of step.
    const inherits = !isDefault(key) && moved.length > 0 && moved.every(k => what[k] === base[set]?.[k]);
    if (inherits) followed.push(name); else if (moved.length) restyled[name] = what;
    if (a && !isDefault(key)) for (const k of ["fill", "textColor", "stroke"]) if (base[set]?.[k] && !moved.includes(k)) (kept[k] ||= []).push(`${name}: ${b[k]}`);
    if (a) for (const k of ["fill", "textColor", "stroke"]) if (moved.includes(k) && /^#/.test(b[k])) addedColors.push(b[k]);
    if (!b.textColor || b.textColor === "none") continue;
    const px = parseFloat(b.textStyle?.match(/([\d.]+)px/)?.[1]), kind = /disabled/i.test(name) ? "disabled" : px >= 24 || (px >= 18.66 && /bold/i.test(b.textStyle)) ? "large-text" : "text";
    const was = a || b, open = f => !f || f === "none";
    // No fill of its own: measure on the page surfaces Figma knows. Gaining or losing a fill cannot be paired up.
    if (open(was.fill) !== open(b.fill)) { problems.push(`Figma ${name}: its fill was ${a.fill} and is now ${b.fill}; measure it with contrast`); continue; }
    pairs.push({ name, kind, automatic: true, ...(a ? {} : { added: true }), foreground: value(was.textColor), ...(open(b.fill) ? {} : { background: value(was.fill) }), proposed: { foreground: value(b.textColor), ...(open(b.fill) ? {} : { background: value(b.fill) }) } });
    const twin = pairs.find(p => p !== pairs.at(-1) && ["kind", "added", "foreground", "background"].every(k => p[k] === pairs.at(-1)[k]) && JSON.stringify(p.proposed) === JSON.stringify(pairs.at(-1).proposed));
    if (twin) { pairs.pop(); (twin.also ||= []).push(name); }
  }
  const scope = Object.keys(is), surfaces = config.surfaces.filter(s => scope.every(m => is[m][s] && was[m]?.[s]));
  // Did a changed variable move towards the shipped token of the same name, or away from it?
  const comparedWithCode = {};
  for (const { key } of changes.filter(c => c.key.startsWith("figma/variable/"))) for (const mode of scope) {
    const name = `--${key.slice(15)}`, [a, b] = [was[mode]?.[name], is[mode]?.[name]];
    if (a === b || !code[mode]) continue;
    let shipped = null; try { shipped = hex(resolve(name, code[mode])); } catch {}
    const same = v => { try { return v && hex(parseColor(v)) === shipped; } catch { return false; } };
    (comparedWithCode[name] ||= {})[mode] = { before: a ?? "none", after: b ?? "none", code: shipped ?? "no such token", now: !shipped ? "not in code" : same(b) ? "now matches code" : same(a) ? "no longer matches code" : "differed before and still differs" };
  }
  const shared = scope.filter(m => code[m]);
  for (const p of pairs) if (p.also && p.name !== "default") p.name = [p.name, ...p.also].join(", ");
  return { restyled, followTheDefault: followed, keptTheirOwn: kept, contrast: compare(pairs, was, is, scope, surfaces, MADE), variablesComparedWithCode: comparedWithCode, codeTokensWithTheSameValue: sameValue(addedColors, code, code, shared, {}) };
}
// What users of each public component can pass, before and after. Only properties declared in this repository.
function publicContract({ ts, program, checker }) {
  const entry = program.getSourceFile(path.resolve(config.publicEntry)), out = {};
  for (const symbol of checker.getExportsOfModule(checker.getSymbolAtLocation(entry))) {
    const real = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol, props = {};
    if (/^[A-Z]/.test(symbol.name) && real.valueDeclaration) for (const p of propsOf(checker.getTypeOfSymbolAtLocation(real, entry), entry, checker)?.getProperties() || []) {
      if (!p.declarations?.some(d => !d.getSourceFile().fileName.includes("node_modules"))) continue;
      const types = parts(checker.getTypeOfSymbolAtLocation(p, entry)).filter(t => !(t.flags & ts.TypeFlags.Undefined));
      props[p.name] = { required: !(p.flags & ts.SymbolFlags.Optional), accepts: [...new Set(types.map(t => checker.typeToString(t)))].sort() };
    }
    out[symbol.name] = props;
  }
  return out;
}
function apiChanges(name, { changes, earlierFiles, unavailable }) {
  const touched = changes.filter(c => /^code\/.*\.tsx?$/.test(c.key) && !/\.stories\./.test(c.key));
  if (!touched.length) return null;
  for (const f of unavailable) problems.push(`earlier version of ${f} is no longer available; API changes in it are not covered`);
  const before = typeProgram(earlierFiles), now = typeProgram(), [was, is] = [publicContract(before), publicContract(now)], components = {};
  for (const [component, props] of Object.entries(was)) if (is[component]) {
    const next = is[component], d = {}, put = (kind, prop, v = true) => { (d[kind] ||= {})[prop] = v; };
    for (const prop of new Set([...Object.keys(props), ...Object.keys(next)])) {
      const [a, b] = [props[prop], next[prop]];
      if (!b) { put("removed", prop); continue; }
      if (!a) { put(b.required ? "addedAndRequired" : "added", prop); continue; }
      const gone = a.accepts.filter(x => !b.accepts.includes(x)), more = b.accepts.filter(x => !a.accepts.includes(x));
      // A type written differently on both sides may mean the same (an alias, say), so it is shown, not called a loss.
      if (gone.some(x => !/^"/.test(x)) && more.length) put("typeWrittenDifferently", prop, { before: gone, now: more });
      else { if (gone.length) put("noLongerAccepts", prop, gone); if (more.length) put("alsoAccepts", prop, more); }
      if (a.required !== b.required) put(b.required ? "nowRequired" : "nowOptional", prop);
    }
    if (Object.keys(d).length) components[component] = d;
  }
  const traceBefore = renderTrace(before), traceNow = renderTrace(now), defaults = {};
  const find = t => t.component(name), [d1, d2] = is[name] ? [traceBefore.defaults(find(traceBefore)), traceNow.defaults(find(traceNow))] : [{}, {}];
  for (const p of new Set([...Object.keys(d1), ...Object.keys(d2)])) if (d1[p] !== d2[p]) {
    // Only places that leave the prop out follow a new default.
    const unset = d2[p] === undefined ? [] : traceNow.find(find(traceNow), { [p]: d2[p] }).filter(s => /default/.test(s.why || ""));
    defaults[p] = { before: d1[p] ?? "none", now: d2[p] ?? "none", componentsThatDoNotSetIt: [...new Set(unset.filter(s => !inDocs(s.at)).map(s => s.in))], examplesThatDoNotSetIt: [...new Set(unset.filter(s => inDocs(s.at)).map(s => s.in))] };
  }
  // Edited files shift, so their old errors are matched by wording instead of position.
  const key = e => (earlierFiles[e.at.split(":")[0]] === undefined ? e.key : `${e.at.split(":")[0]} ${e.code} ${e.message}`), had = new Set(errorsIn(before).map(key));
  const removedValues = {};
  for (const [prop, gone] of Object.entries(components[name]?.noLongerAccepts || {})) for (const v of Array.isArray(gone) ? gone : []) if (/^"/.test(v)) {
    const value = JSON.parse(v), sites = traceBefore.find(find(traceBefore), { [prop]: value });
    removedValues[`${prop} ${value}`] = { stillRendered: sortSites(sites), guidanceMentions: guidanceOn(prop, value, new Set([name, ...sites.map(s => s.in)])) };
  }
  return { noLongerExported: Object.keys(was).filter(k => !is[k]), newlyExported: Object.keys(is).filter(k => !was[k]), components, defaults, stopsTypeChecking: groupErrors(errorsIn(now).filter(e => !had.has(key(e)))), removedValues };
}
function runChanged() {
  const evidence = evidenceFor(args.component), { changes } = evidence, edits = tokenEdits(evidence), out = {};
  if (changes.some(c => /^(mixin|token-include)\//.test(c.key))) problems.push("a shared style mixin changed; its effect on tokens is not measured, read it");
  if (edits.length) {
    const themes = readThemes(), was = readThemes(edits), scope = Object.keys(themes);
    out.codeTokens = { changed: [...new Set(edits.map(e => e.prop))], secondaryThemes: config.secondaryThemes, contrast: compare(config.contrastPairs.map(([foreground, background, kind]) => ({ name: `${foreground} on ${background}`, kind, foreground, background, automatic: true })), was, themes, scope, config.surfaces, MADE) };
  }
  const figma = figmaColors(evidence), api = apiChanges(args.component, evidence);
  if (figma) out.figma = figma;
  if (api) out.publicApi = api;
  const tidy = v => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)]).filter(([, x]) => !(x && typeof x === "object" && !Object.keys(x).length))) : v);
  return { openChanges: changes.length, measured: tidy(out) };
}
function runStyles() {
  const styles = sources.filter(f => f.endsWith(".scss")), within = dirs => styles.filter(f => dirs.some(d => f.startsWith(`${posix(d)}/`)));
  // Its own stylesheet, else those next to it, else those of the component it belongs to.
  const files = [styles.filter(f => path.basename(f).split(".")[0] === args.component), found.file ? within([path.dirname(found.file)]) : [], within(found.implementation)].find(l => l.length) || [];
  if (!files.length) fail(`no stylesheet named ${args.component}`);
  const colorful = /color|background|border|outline|shadow|fill|stroke|opacity|filter/;
  return { files, declarations: files.flatMap(rulesOf).filter(r => args.all || colorful.test(r.prop)).map(r => ({ ...r, selectors: r.selectors.filter(s => !args.match || s.includes(args.match)) })).filter(r => r.selectors.length).map(r => `${r.selectors.join(", ")} { ${r.prop}: ${r.value} }`) };
}

const run = { styles: runStyles, contrast: runContrast, token: runToken, usage: runUsage, variant: runVariant, changed: runChanged }[command] || fail("commands: styles, contrast, token, usage, variant, changed");
if (command === "token" && !args.token) fail("--token <name> is required");
if (["styles", "usage", "variant", "changed"].includes(command) && !args.component) fail("--component <Name> is required");
let found;
if (args.component) {
  found = componentIndex(settings).resolve(args.component, { exact: true });
  if (found.problem) fail(explain(found));
  if (["usage", "variant"].includes(command) && !found.component) fail(`${found.unit} is a group of components, not one. Name the one you mean: ${found.members.join(", ") || "none is exported"}`);
  args.component = found.component || found.unit;
}
if (command === "variant" && (!args.prop || !args.value)) fail("--prop <prop> and --value <value> are required");
const result = run();
console.log(JSON.stringify({ ...result, ...(problems.length ? { notScanned: problems } : {}) }, null, 1));
