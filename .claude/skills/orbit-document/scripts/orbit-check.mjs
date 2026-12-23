#!/usr/bin/env node
// Deterministic half of Orbit change detection. Design-system paths come from the config file.
//   check    --component <Name> [--figma <capture.json>]   capture, compare, report
//   annotate --component <Name> --input <notes.json>        record assessments and discrepancies
//   diff     --component <Name> --key <key>                reference vs current file
//   evidence --component <Name>                            before and after of every open change; read-only, for impact analysis
//   resolve  --component <Name> --keys <k1,k2>|--all        accept addressed changes into the reference
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [command, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith("--")) args[rest[i].slice(2)] = rest[i + 1]?.startsWith("--") || rest[i + 1] === undefined ? true : rest[++i];

const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"], maxBuffer: 1 << 26 });
const root = git("rev-parse", "--show-toplevel").trim();
process.chdir(root);
const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(args.config || path.join(here, "../references/vibe.config.json"), "utf8"));
const name = args.component;
const fail = message => { console.error(message); process.exit(1); };
if (!/^[A-Za-z0-9]+$/.test(name || "")) fail("--component <Name> is required (the exported component name)");
const recordPath = path.join(config.stateDir, `${name}.json`);
const short = s => createHash("sha1").update(s).digest("hex").slice(0, 12);

function expand(pattern) {
  let found = [""];
  for (const part of pattern.replace("{Name}", name).split("/")) {
    found = found.flatMap(dir => part === "*" ? (fs.existsSync(dir || ".") ? fs.readdirSync(dir || ".").map(e => path.join(dir, e)) : []) : [path.join(dir, part)]);
  }
  return found.filter(p => fs.existsSync(p));
}
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).filter(e => !config.ignore.includes(e.name))
    .flatMap(e => e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]).sort();
}

// ---- SCSS: every declaration with its selector chain, plus mixin bodies ----
function parseScss(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1").replace(/#\{([^}]*)\}/g, "#($1)");
  const declarations = [], mixins = {}, stack = [];
  let buffer = "";
  const flush = () => {
    const statement = buffer.trim().replace(/\s+/g, " ");
    buffer = "";
    if (!statement) return;
    const chain = stack.map(s => s.head).join(" ");
    const include = statement.match(/^@include ([\w-]+)/);
    const colon = statement.indexOf(":");
    if (include) declarations.push({ chain, prop: `@include ${include[1]}`, value: statement, include: include[1] });
    else if (colon > 0 && !statement.startsWith("@")) declarations.push({ chain, prop: statement.slice(0, colon).trim(), value: statement.slice(colon + 1).trim() });
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === "{") {
      let head = buffer.trim().replace(/\s+/g, " ");
      if (!head.startsWith("@")) head = head.split(",")[0]; // first selector identifies the block
      stack.push({ head, start: i + 1 });
      buffer = "";
    } else if (c === "}") {
      flush();
      const block = stack.pop();
      const mixin = block?.head.match(/^@mixin ([\w-]+)/);
      if (mixin) mixins[mixin[1]] = { params: [...block.head.matchAll(/\$[\w-]+(?=\s*[,):])/g)].map(m => m[0]), body: src.slice(block.start, i).replace(/\s+/g, " ").trim() };
    } else if (c === ";") flush();
    else buffer += c;
  }
  return { declarations, mixins };
}
const varRefs = s => [...s.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]);

function captureLocal() {
  const facts = {}, sources = {}, problems = [];
  const addFile = (area, file) => {
    const content = fs.readFileSync(file, "utf8");
    facts[`${area}/${file}`] = short(content);
    sources[`${area}/${file}`] = { file, content };
  };
  const impl = config.implementation.flatMap(expand);
  if (!impl.length) problems.push("implementation: no folder found");
  const implFiles = impl.flatMap(files);
  for (const f of implFiles) addFile(/__tests__|\.test\./.test(f) ? "test" : "code", f);
  const docDirs = config.docs.flatMap(expand);
  for (const f of docDirs.flatMap(files)) addFile("docs", f);

  for (const manifest of config.packageManifest.flatMap(expand)) {
    if (!impl.some(d => d.startsWith(path.dirname(manifest) + path.sep))) continue;
    const json = JSON.parse(fs.readFileSync(manifest, "utf8"));
    for (const [dep, version] of Object.entries({ ...json.dependencies, ...json.peerDependencies })) facts[`package/${dep}`] = version;
  }

  const mixins = {};
  for (const f of config.mixinSources.flatMap(expand).flatMap(files).filter(f => f.endsWith(".scss"))) Object.assign(mixins, parseScss(fs.readFileSync(f, "utf8")).mixins);

  const wanted = new Set(), included = new Set();
  // Mixins may build token names from their arguments (var(--font-#{$type}-#{$weight})), so substitute them.
  const include = statement => {
    const [, mixin, list] = statement.match(/@include ([\w-]+)(?:\((.*)\))?/);
    if (included.has(statement)) return;
    included.add(statement);
    if (!mixins[mixin]) return problems.push(`tokens: mixin ${mixin} not found`);
    const { params, body } = mixins[mixin];
    facts[`mixin/${mixin}`] = short(body);
    const values = (list || "").split(",").map(v => v.trim());
    const expanded = params.reduce((text, param, i) => (values[i] ? text.replaceAll(`#(${param})`, values[i]) : text), body);
    for (const ref of varRefs(expanded)) {
      if (ref.endsWith("-")) problems.push(`tokens: could not resolve a token name built by mixin ${mixin}`);
      else wanted.add(ref);
    }
    for (const m of expanded.matchAll(/@include [\w-]+(?:\([^;]*\))?/g)) include(m[0]);
  };
  for (const f of implFiles.filter(f => !/__tests__/.test(f))) {
    const content = fs.readFileSync(f, "utf8");
    varRefs(content).forEach(v => wanted.add(v));
    if (!f.endsWith(".scss")) continue;
    const seen = {};
    for (const d of parseScss(content).declarations) {
      if (d.include) include(d.value);
      else if (!/var\(|\$/.test(d.value)) continue;
      const key = `binding/${path.basename(f)} ${d.chain} { ${d.prop} }`;
      seen[key] = (seen[key] || 0) + 1;
      facts[seen[key] > 1 ? `${key} #${seen[key]}` : key] = d.value;
    }
  }

  const definitions = config.tokenSources.flatMap(expand).flatMap(files).filter(f => f.endsWith(".scss"))
    .flatMap(f => parseScss(fs.readFileSync(f, "utf8")).declarations.map(d => ({ ...d, file: path.basename(f) })));
  const done = new Set(), queue = [...wanted];
  while (queue.length) {
    const token = queue.shift();
    if (done.has(token)) continue;
    done.add(token);
    const matches = definitions.filter(d => d.prop === token);
    // Component-local custom properties are covered by the bindings above.
    if (!matches.length && !implFiles.some(f => fs.readFileSync(f, "utf8").includes(`${token}:`))) facts[`token/${token}`] = "undefined in token sources";
    const count = {};
    for (const d of matches) {
      const key = `token/${token} @ ${d.file} ${d.chain}`;
      count[key] = (count[key] || 0) + 1;
      facts[count[key] > 1 ? `${key} #${count[key]}` : key] = d.value;
      queue.push(...varRefs(d.value));
    }
  }
  // Theme blocks that pull tokens in through a mixin: the call and its arguments matter too.
  const tokenFiles = new Set(Object.keys(facts).filter(k => k.startsWith("token/")).map(k => k.split(" @ ")[1]?.split(" ")[0]));
  for (const d of definitions.filter(d => d.include && tokenFiles.has(d.file))) facts[`token-include/${d.file} ${d.chain} ${d.include}`] = d.value;
  return { facts, sources, problems };
}

const canon = v => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v === undefined ? null : v);
const fnv = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };

function readFigma(record) {
  if (!args.figma) return { problem: "no Figma capture supplied" };
  let payload;
  try { payload = JSON.parse(fs.readFileSync(args.figma, "utf8")); } catch (e) { return { problem: `capture unreadable (${e.message})` }; }
  const { check, ...body } = payload;
  if (check !== fnv(canon(body))) return { problem: "capture checksum mismatch (copied inexactly); capture again" };
  const age = (Date.now() - body.capturedAt) / 60000;
  if (!(age < 15 && age > -5)) return { problem: "capture is stale; capture again" };
  if (body.errors.length) return { problem: `Figma read incomplete: ${body.errors.join("; ")}` };
  const known = record?.figma;
  if (known && canon(known.setIds) !== canon(body.setIds)) return { problem: "capture is for different Figma nodes than the reference" };
  return { facts: Object.fromEntries(Object.entries(body.facts).map(([k, v]) => [`figma/${k}`, v])), meta: { algo: body.algo, pageId: body.pageId, setIds: body.setIds } };
}

const load = () => fs.existsSync(recordPath) ? JSON.parse(fs.readFileSync(recordPath, "utf8")) : null;
function save(record) {
  fs.mkdirSync(config.stateDir, { recursive: true });
  const ignore = path.join(config.stateDir, ".gitignore");
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, "*\n");
  try { git("check-ignore", "-q", recordPath); } catch { fail(`${recordPath} is not ignored by Git; nothing written`); }
  // Keep file text only where Git cannot give it back (uncommitted content).
  const used = new Set([...Object.values(record.reference), ...Object.values(record.pending).map(p => p.value)]);
  for (const hash of Object.keys(record.content)) if (!used.has(hash)) delete record.content[hash];
  fs.writeFileSync(recordPath + ".tmp", JSON.stringify(record, null, 1));
  fs.renameSync(recordPath + ".tmp", recordPath);
}
const fileKey = k => /^(code|test|docs)\//.test(k);
function blobFor(file, hash) {
  // The committed version, if its content matches.
  try { const text = git("show", `HEAD:${file}`); if (short(text) === hash) return text; } catch {}
  return null;
}
function keep(record, key, sources) {
  const source = sources[key];
  if (source && blobFor(source.file, short(source.content)) === null) record.content[short(source.content)] = source.content;
}
function textOf(record, file, hash) {
  if (record.content[hash] !== undefined) return record.content[hash];
  for (const commit of git("log", "--all", "--format=%H", "--", file).split("\n").filter(Boolean)) {
    try { const text = git("show", `${commit}:${file}`); if (short(text) === hash) return text; } catch {}
  }
  return null;
}

const record = load();

if (command === "check") {
  const local = captureLocal();
  const figma = readFigma(record);
  const unverified = [...local.problems];
  if (figma.problem) unverified.push(`figma: ${figma.problem}`);
  const current = { ...local.facts, ...figma.facts };
  const head = git("rev-parse", "--short", "HEAD").trim();
  const today = new Date().toISOString().slice(0, 10);

  if (!record) {
    const fresh = { component: name, created: today, commit: head, checked: today, figma: figma.meta || null, reference: current, pending: {}, discrepancies: [], content: {} };
    for (const key of Object.keys(current)) if (fileKey(key)) keep(fresh, key, local.sources);
    save(fresh);
    console.log(JSON.stringify({ result: "reference-created", complete: !unverified.length, unverified, note: "No earlier observation exists, so changes before now cannot be detected. Assess current alignment.", tracked: count(current), docs: Object.keys(current).filter(k => k.startsWith("docs/")) }, null, 1));
    process.exit(0);
  }

  let algoChanged = false;
  if (figma.facts && record.figma && record.figma.algo !== figma.meta.algo) {
    algoChanged = true;
    unverified.push("figma digests: capture script differs from the one that made the reference; only readable Figma facts were compared");
  }
  const firstFigma = figma.facts && !record.figma;
  if (firstFigma) { Object.assign(record.reference, figma.facts); record.figma = figma.meta; }
  // A check that could not complete an area must not read missing data as removal.
  const tokensBroken = local.problems.some(p => p.startsWith("tokens"));
  const skip = key => (key.startsWith("figma/") && (!figma.facts || (algoChanged && key.includes("digest/")))) || (tokensBroken && /^(mixin|token|token-include)\//.test(key) && current[key] === undefined);

  const changes = [], reverted = [], notRechecked = [];
  for (const key of new Set([...Object.keys(record.reference), ...Object.keys(current), ...Object.keys(record.pending)])) {
    const before = record.reference[key], after = current[key], previous = record.pending[key];
    if (skip(key)) { if (previous) notRechecked.push({ key, impact: previous.impact, note: previous.note }); continue; }
    if (before === after) { if (previous) { reverted.push(key); delete record.pending[key]; } continue; }
    const value = after === undefined ? null : after;
    const status = !previous ? "new" : previous.value === value ? "open" : "changed-again";
    const entry = status === "open" ? previous : { value, since: previous?.since || today };
    record.pending[key] = entry;
    if (fileKey(key)) keep(record, key, local.sources);
    changes.push({ key, status, since: entry.since, ...(fileKey(key) ? { kind: before === undefined ? "added" : after === undefined ? "removed" : "modified" } : { before: before ?? null, after: value }), ...(entry.impact ? { impact: entry.impact, note: entry.note } : {}) });
  }
  record.checked = today;
  save(record);
  console.log(JSON.stringify({
    result: changes.length || notRechecked.length ? "changes" : "no-changes",
    complete: !unverified.length,
    unverified,
    ...(firstFigma ? { firstFigmaCapture: "Figma had no earlier observation; earlier Figma changes cannot be detected." } : {}),
    referenceFrom: { date: record.created, commit: record.commit },
    changes, notRechecked, reverted,
    openDiscrepancies: record.discrepancies,
    closedDiscrepancies: (record.closed || []).map(({ id, summary, evidence }) => ({ id, summary, evidence })),
    tracked: count(current)
  }, null, 1));
} else if (!record) fail(`No reference for ${name}; run check first`);
else if (command === "annotate") {
  // {"assess": [{"match": "<key or prefix*>", "impact": "docs|none|unsure", "note": ""}],
  //  "discrepancies": {"add": [{"summary": "", "sources": "", "owner": "docs|design|code|decision", "causedBy": "<open change key>"}],
  //                    "update": [{"id": "D1", ...}], "close": [{"id": "D1", "evidence": ""}], "reopen": ["D1"]}}
  const input = JSON.parse(fs.readFileSync(args.input, "utf8"));
  const { add = [], update = [], close = [], reopen = [] } = input.discrepancies || {};
  const today = new Date().toISOString().slice(0, 10);
  const closed = (record.closed ||= []);
  const take = (list, id) => {
    const i = list.findIndex(d => d.id === id);
    if (i < 0) fail(`no ${list === closed ? "closed" : "open"} discrepancy ${id}`);
    return list.splice(i, 1)[0];
  };
  const checkOwner = d => { if (!["docs", "design", "code", "decision"].includes(d.owner)) fail(`owner must be docs, design, code or decision: ${d.id || d.summary}`); };

  for (const a of input.assess || []) {
    if (!["docs", "none", "unsure"].includes(a.impact)) fail(`impact must be docs, none or unsure: ${a.match}`);
    const keys = Object.keys(record.pending).filter(k => a.match.endsWith("*") ? k.startsWith(a.match.slice(0, -1)) : k === a.match);
    if (!keys.length) fail(`no open change matches ${a.match}`);
    for (const k of keys) Object.assign(record.pending[k], { impact: a.impact, note: a.note });
  }
  // Id, date and origin never change after a discrepancy is first recorded.
  for (const u of update) {
    const target = record.discrepancies.find(d => d.id === u.id) || fail(`no open discrepancy ${u.id}`);
    if (u.owner) checkOwner(u);
    for (const field of ["summary", "sources", "owner"]) if (u[field]) target[field] = u[field];
  }
  if (close.length) requireFresh();
  for (const c of close) {
    if (!c.id || !c.evidence) fail('close needs {"id", "evidence"}: what in the current files shows it is no longer true');
    closed.push({ ...take(record.discrepancies, c.id), closed: today, evidence: c.evidence });
  }
  for (const id of reopen) {
    const { closed: _date, evidence: _evidence, ...d } = take(closed, id);
    record.discrepancies.push(d);
  }
  for (const d of add) {
    checkOwner(d);
    if (d.causedBy && !record.pending[d.causedBy]) fail(`causedBy is not an open change: ${d.causedBy}`);
    const twin = !d.separate && [...record.discrepancies, ...closed].find(e => similar(e.summary, d.summary));
    const wasClosed = twin && closed.includes(twin) && !close.some(c => c.id === twin.id);
    if (twin) fail(`looks like ${twin.id} (${wasClosed ? "closed" : "open"}): "${twin.summary}". Use ${wasClosed ? "reopen" : "update"} to keep its identity, or add "separate": true if it is a different problem. Nothing was recorded.`);
    record.nextId = (record.nextId || 0) + 1;
    record.discrepancies.push({ id: `D${record.nextId}`, since: today, origin: d.causedBy ? "after-change" : "existing", ...(d.causedBy ? { causedBy: d.causedBy } : {}), owner: d.owner, summary: d.summary, sources: d.sources });
  }
  record.closed = closed.slice(-20);
  save(record);
  console.log(JSON.stringify({ openChanges: Object.keys(record.pending).length, discrepancies: record.discrepancies }, null, 1));
} else if (command === "diff") {
  const key = args.key;
  if (!fileKey(key || "")) fail("--key must be a code/, test/ or docs/ key");
  const file = key.slice(key.indexOf("/") + 1);
  const before = record.reference[key] ? textOf(record, file, record.reference[key]) : "";
  if (before === null) fail(`reference text of ${file} is no longer available; read the current file instead`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "orbit-"));
  fs.writeFileSync(path.join(tmp, "reference"), before);
  fs.writeFileSync(path.join(tmp, "current"), fs.existsSync(file) ? fs.readFileSync(file) : "");
  try { execFileSync("git", ["diff", "--no-index", "--", "reference", "current"], { cwd: tmp, stdio: "inherit" }); } catch {}
  fs.rmSync(tmp, { recursive: true });
} else if (command === "evidence") {
  requireFresh();
  const after = { ...record.reference }, earlierFiles = {}, unavailable = [];
  for (const [key, { value }] of Object.entries(record.pending)) {
    if (value === null) delete after[key]; else after[key] = value;
    if (!key.startsWith("code/") || !record.reference[key]) continue;
    const file = key.slice(5), text = textOf(record, file, record.reference[key]);
    if (text === null) unavailable.push(file); else earlierFiles[file] = text;
  }
  console.log(JSON.stringify({ changes: Object.entries(record.pending).map(([key, c]) => ({ key, before: record.reference[key] ?? null, after: c.value, since: c.since })), before: record.reference, after, earlierFiles, unavailable }));
} else if (command === "resolve") {
  const keys = args.all ? Object.keys(record.pending) : String(args.keys || "").split(",").filter(Boolean);
  if (!keys.length) fail("nothing to resolve: give --keys or --all");
  requireFresh();
  for (const key of keys) {
    if (!record.pending[key]) fail(`not an open change: ${key}`);
    if (record.pending[key].value === null) delete record.reference[key];
    else record.reference[key] = record.pending[key].value;
    delete record.pending[key];
  }
  save(record);
  console.log(`resolved ${keys.length}; ${Object.keys(record.pending).length} still open`);
} else fail("commands: check, annotate, diff, evidence, resolve");

// Settling and measuring must rest on what the files say now, not on a check made before an edit.
function requireFresh() {
  const { facts } = captureLocal();
  const observed = key => (record.pending[key] ? record.pending[key].value : record.reference[key]) ?? null;
  const known = Object.keys({ ...record.reference, ...record.pending }).filter(k => !k.startsWith("figma/"));
  const stale = [...new Set([...Object.keys(facts), ...known])].filter(k => (facts[k] ?? null) !== observed(k));
  if (stale.length) fail(`sources changed since the last check (${stale[0]}${stale.length > 1 ? ` and ${stale.length - 1} more` : ""}); run check again first. Nothing was recorded.`);
}
function similar(a, b) {
  const words = s => new Set((s.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(w => !["the", "and", "for", "but", "are", "with", name.toLowerCase()].includes(w)));
  const x = words(a), y = words(b);
  return [...x].filter(w => y.has(w)).length / Math.max(1, Math.min(x.size, y.size)) >= 0.6;
}
function count(facts) {
  const totals = {};
  for (const key of Object.keys(facts)) totals[key.split("/")[0]] = (totals[key.split("/")[0]] || 0) + 1;
  return totals;
}
