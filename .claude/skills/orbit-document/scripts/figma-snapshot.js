// Read-only Figma capture for Orbit change detection. Run with use_figma exactly as written;
// only fill in PAGE_ID and SET_IDS. Editing anything else makes digests incomparable.
const PAGE_ID = "__PAGE_ID__";
const SET_IDS = ["__SET_ID__"];

const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
const canon = v => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v === undefined ? null : v);
const num = v => typeof v === "number" ? Math.round(v * 100) / 100 : typeof v === "symbol" ? "mixed" : v;
const hex = c => "#" + [c.r, c.g, c.b].map(x => Math.round(x * 255).toString(16).padStart(2, "0")).join("") + (c.a !== undefined && c.a < 1 ? Math.round(c.a * 255).toString(16).padStart(2, "0") : "");

const errors = [], varCache = {}, styleCache = {};
async function variable(id) {
  if (!(id in varCache)) varCache[id] = await figma.variables.getVariableByIdAsync(id);
  if (!varCache[id]) errors.push("unresolved variable " + id);
  return varCache[id];
}
async function styleName(id) {
  if (!id || typeof id !== "string") return typeof id === "symbol" ? "mixed" : "";
  if (!(id in styleCache)) { const s = await figma.getStyleByIdAsync(id); styleCache[id] = s ? s.name : "unresolved"; }
  return styleCache[id];
}
const paint = p => [p.type, p.visible !== false, num(p.opacity), p.type === "SOLID" ? hex(p.color) : p.gradientStops ? p.gradientStops.map(s => hex(s.color)) : ""];

async function sig(n, out) {
  const layout = [n.type, n.visible];
  for (const k of ["width", "height", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom", "itemSpacing", "cornerRadius", "topLeftRadius", "bottomRightRadius", "strokeWeight"]) if (k in n) layout.push(num(n[k]));
  out.layout.push(layout);
  const color = [num(n.opacity)];
  for (const k of ["fills", "strokes"]) if (k in n) color.push(Array.isArray(n[k]) ? n[k].map(paint) : "mixed");
  for (const k of ["fillStyleId", "strokeStyleId"]) if (k in n) color.push(await styleName(n[k]));
  out.color.push(color);
  if (n.type === "TEXT") out.type.push([await styleName(n.textStyleId), typeof n.fontName === "symbol" ? "mixed" : n.fontName, num(n.fontSize), typeof n.lineHeight === "symbol" ? "mixed" : n.lineHeight]);
  if ("effects" in n) out.effects.push([n.effects, await styleName(n.effectStyleId)]);
  const bound = n.boundVariables || {};
  for (const k of Object.keys(bound).sort()) for (const a of [].concat(bound[k])) if (a && a.id) { const v = await variable(a.id); out.bindings.push(k + ":" + (v ? v.name : a.id)); }
  if ("children" in n) for (const c of n.children) await sig(c, out);
  return out;
}

async function describe(n) {
  const bound = n.boundVariables || {};
  const name = async (a, fallback) => a && a.id ? "$" + ((await variable(a.id)) || { name: a.id }).name : fallback;
  const firstPaint = async (node, k) => { const p = node && Array.isArray(node[k]) && node[k].find(x => x.visible !== false); return p ? name(p.boundVariables && p.boundVariables.color, p.type === "SOLID" ? hex(p.color) : p.type) : "none"; };
  const text = "findOne" in n ? n.findOne(c => c.type === "TEXT") : null;
  return {
    height: num(n.height),
    padding: [await name(bound.paddingTop, num(n.paddingTop)), await name(bound.paddingRight, num(n.paddingRight)), await name(bound.paddingBottom, num(n.paddingBottom)), await name(bound.paddingLeft, num(n.paddingLeft))].join(" "),
    gap: await name(bound.itemSpacing, num(n.itemSpacing)),
    radius: await name(bound.topLeftRadius, num(n.cornerRadius)),
    fill: await firstPaint(n, "fills"),
    stroke: await firstPaint(n, "strokes"),
    textColor: await firstPaint(text, "fills"),
    textStyle: text ? await styleName(text.textStyleId) : "none"
  };
}

await figma.setCurrentPageAsync(await figma.getNodeByIdAsync(PAGE_ID));
const facts = {}, buckets = {};
const add = (k, v) => (buckets[k] = buckets[k] || []).push(v);
for (const id of SET_IDS) {
  const set = await figma.getNodeByIdAsync(id);
  if (!set) { errors.push("missing node " + id); continue; }
  const p = SET_IDS.length > 1 ? set.name + "/" : "";
  const isSet = set.type === "COMPONENT_SET";
  const variants = isSet ? set.children : [set];
  facts[p + "variantCount"] = String(variants.length);
  facts[p + "description"] = set.description || "";
  facts[p + "links"] = (set.documentationLinks || []).map(l => l.uri).join(" ");
  for (const [k, d] of Object.entries(set.componentPropertyDefinitions)) facts[p + "property/" + k.split("#")[0]] = d.type + " default=" + (d.type === "INSTANCE_SWAP" ? "(instance)" : d.defaultValue) + (d.variantOptions ? " options=" + d.variantOptions.join("|") : "");

  for (const v of [...variants].sort((a, b) => a.name < b.name ? -1 : 1)) {
    const s = await sig(v, { layout: [], color: [], type: [], effects: [], bindings: [] });
    for (const aspect of Object.keys(s)) add(p + "digest/aspect/" + aspect, v.name + canon(s[aspect]));
    if (v.variantProperties) for (const [axis, value] of Object.entries(v.variantProperties)) add(p + "digest/" + axis + "=" + value, v.name + canon(s));
  }

  // Readable samples: the default variant, then one axis changed at a time (only what differs).
  const base = isSet ? set.defaultVariant : set;
  const baseFacts = await describe(base);
  facts[p + "sample/default"] = Object.entries(baseFacts).map(([k, v]) => k + "=" + v).join("; ");
  const baseProps = base.variantProperties || {};
  for (const [axis, value] of Object.entries(baseProps)) {
    for (const option of set.componentPropertyDefinitions[axis].variantOptions) {
      if (option === value) continue;
      const match = variants.find(v => Object.entries(v.variantProperties).every(([a, o]) => o === (a === axis ? option : baseProps[a])));
      if (!match) continue;
      const d = await describe(match);
      facts[p + "sample/" + axis + "=" + option] = Object.keys(d).filter(k => d[k] !== baseFacts[k]).map(k => k + "=" + d[k]).join("; ") || "same as default";
    }
  }
}
for (const [k, v] of Object.entries(buckets)) facts[k] = hash(v.join("\n"));

for (const v of Object.values(varCache).filter(Boolean)) {
  const c = await figma.variables.getVariableCollectionByIdAsync(v.variableCollectionId);
  const values = [];
  for (const m of c.modes) {
    let value = v.valuesByMode[m.modeId], via = "";
    for (let i = 0; i < 5 && value && value.type === "VARIABLE_ALIAS"; i++) {
      const t = await variable(value.id); if (!t) break;
      via = via || "$" + t.name + " ";
      const tc = await figma.variables.getVariableCollectionByIdAsync(t.variableCollectionId);
      value = t.valuesByMode[tc.modes.some(x => x.modeId === m.modeId) ? m.modeId : tc.defaultModeId];
    }
    values.push(m.name + ": " + via + (value && typeof value === "object" && "r" in value ? hex(value) : JSON.stringify(value)));
  }
  facts["variable/" + v.name] = values.join(", ");
}

const payload = { capturedAt: Date.now(), algo: hash([sig, describe, paint].map(String).join("").replace(/\s+/g, "")), pageId: PAGE_ID, setIds: SET_IDS, errors: [...new Set(errors)].slice(0, 10), facts };
payload.check = hash(canon(payload));
return payload;
