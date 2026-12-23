// Turns the name someone uses for a component into the folders Orbit reads. Shared by the other scripts; writes nothing.
// Structure is read from the public entry and the folders; only what those cannot show comes from the config:
//   components  { "<Folder name>": { "parts": [...], "implementation": [...] } }  parts and sources that live outside the folder of that name
//   aliases     { "<what people say>": "<Name>" }, or a list of names when it could mean several
import fs from "node:fs";
import path from "node:path";

const posix = p => p.split(path.sep).join("/");
const plain = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, "").replace(/(?<=.)components?$/, "");
const forms = s => { const t = plain(s); return [t, ...(/..s$/.test(t) ? [t.slice(0, -1)] : []), ...(/..es$/.test(t) ? [t.slice(0, -2)] : [])]; };
const isDir = p => fs.existsSync(p) && fs.statSync(p).isDirectory();

export function expand(pattern, name = "") {
  let found = [""];
  for (const part of pattern.replace("{Name}", name).split("/")) {
    found = found.flatMap(dir => part === "*" ? (isDir(dir || ".") ? fs.readdirSync(dir || ".").map(e => path.join(dir, e)) : []) : [path.join(dir, part)]);
  }
  return found.filter(p => fs.existsSync(p));
}

export function componentIndex(config) {
  const packages = {};
  for (const manifest of config.packageManifest.flatMap(p => expand(p))) {
    const entry = ["index.ts", "index.tsx"].map(f => path.join(path.dirname(manifest), "src", f)).find(f => fs.existsSync(f));
    if (entry) packages[JSON.parse(fs.readFileSync(manifest, "utf8")).name] = entry;
  }
  const target = (from, spec) => {
    if (packages[spec]) return packages[spec];
    const base = path.join(path.dirname(from), spec);
    return spec.startsWith(".") ? [".ts", ".tsx", "/index.ts", "/index.tsx"].map(e => base + e).find(f => fs.existsSync(f)) : undefined;
  };
  // { exported name: file that defines it }, following re-exports. Types are left out.
  const seen = {};
  function exportsOf(file) {
    if (!file) return {};
    if (seen[file]) return seen[file];
    const out = (seen[file] = {}), text = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    for (const [, name] of text.matchAll(/export\s+(?:const|function|class)\s+(\w+)/g)) out[name] = file;
    for (const [, type, what, spec] of text.matchAll(/export\s+(type\s+)?(\*|\{[^}]*\})(?:\s*from\s*["']([^"']+)["'])?/g)) {
      if (type) continue;
      const source = spec && target(file, spec), deep = exportsOf(source);
      if (what === "*") Object.assign(out, deep);
      else for (const item of what.slice(1, -1).split(",").map(s => s.trim()).filter(s => s && !s.startsWith("type "))) {
        const [original, name = original] = item.split(/\s+as\s+/);
        out[name] = deep[original] || source || file;
      }
    }
    return out;
  }
  const exported = Object.fromEntries(Object.entries(exportsOf(config.impact.publicEntry)).filter(([name, file]) => /^[A-Z]\w*[a-z]/.test(name) && file.endsWith(".tsx")));
  const special = config.components || {};
  const documented = name => config.docs.flatMap(p => expand(p, name)).filter(isDir);
  const ownFolder = name => config.implementation.flatMap(p => expand(p, name)).filter(isDir);
  const docFolders = config.docs.flatMap(p => expand(p.replace("{Name}", "*"))).filter(isDir).map(p => path.basename(p));

  // Components in the code that are not exported. Needed to say "internal", and to measure them.
  const internal = {};
  const collect = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!["node_modules", "dist", "__tests__", "__stories__", "__snapshots__"].includes(e.name)) collect(path.join(dir, e.name)); }
    else if (/^[A-Z]\w*\.tsx$/.test(e.name) && !exported[e.name.slice(0, -4)]) internal[e.name.slice(0, -4)] ||= path.join(dir, e.name);
  } };
  [...new Set(config.implementation.map(p => p.split("/{Name}")[0]))].flatMap(p => expand(p)).filter(isDir).forEach(collect);

  // Which folder's docs, code and record a name belongs to.
  function unitOf(name) {
    const owner = Object.keys(special).find(u => special[u].parts?.includes(name));
    if (owner) return owner;
    if (special[name] || documented(name).length || ownFolder(name).length) return name;
    const folders = posix(exported[name] || internal[name] || "").split("/").slice(0, -1).reverse();
    return folders.find(f => /^[A-Z]/.test(f) && documented(f).length) || folders.find(f => /^[A-Z]/.test(f) && ownFolder(f).length) || name;
  }
  function describe(name) {
    const unit = unitOf(name), { parts = [], implementation = [] } = special[unit] || {};
    const members = Object.keys(exported).filter(n => unitOf(n) === unit);
    // A folder that is not itself a component stands for its only component, if it has just one.
    const component = exported[name] || internal[name] ? name : members.length === 1 ? members[0] : null;
    const missing = [...parts.filter(p => !ownFolder(p).length), ...implementation.filter(p => !expand(p).length)];
    return {
      component, unit, public: name === unit ? members.length > 0 : Boolean(exported[name]), members, missing,
      file: component && posix(exported[component] || internal[component]),
      implementation: [...new Set([unit, ...parts].flatMap(ownFolder).concat(implementation.flatMap(p => expand(p))))],
      docs: documented(unit)
    };
  }

  const publicNames = [...new Set([...Object.keys(exported), ...docFolders, ...Object.keys(special)])];
  const aliases = Object.entries(config.aliases || {}).map(([said, means]) => [said, [means].flat()]);
  // Returns a description, or { problem, options }. `exact`: a name spelled as in the code wins over an alias.
  function resolve(said, { exact = false } = {}) {
    if (exact && (exported[said] || internal[said])) return describe(said);
    const text = plain(said), loose = forms(said);
    if (!text) return { problem: "no component name given", options: [] };
    const same = list => list.filter(n => plain(n) === text), similar = list => list.filter(n => forms(n).some(f => loose.includes(f)));
    const alias = test => aliases.filter(([a]) => test(a)).flatMap(([, means]) => means);
    for (const found of [same(publicNames), alias(a => plain(a) === text), similar(publicNames), alias(a => forms(a).some(f => loose.includes(f))), same(Object.keys(internal)), similar(Object.keys(internal))]) {
      if (new Set(found.map(unitOf)).size > 1) return { problem: `"${said}" could mean ${found.join(" or ")}`, options: found };
      if (found.length) return describe(found.find(n => exported[n]) || found[0]);
    }
    const near = publicNames.filter(n => plain(n).includes(loose.at(-1)) || (plain(n).length > 3 && text.includes(plain(n))));
    return { problem: `no component called "${said}"`, options: [...new Set(near.map(unitOf))].slice(0, 6) };
  }
  return { resolve, exported, internal };
}
export const explain = r => r.problem + (r.options.length ? `. Options: ${r.options.join(", ")}` : "");
