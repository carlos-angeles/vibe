/** Splits at commas that are not inside parentheses */
const LIST_SEPARATOR = /,(?![^(]*\))/;

/** The tokens that a value refers to, each once */
export const referencesIn = (value: string) => [
  ...new Set(Array.from(value.matchAll(/var\(\s*(--[^\s,)]+)/g), ([, token]) => token))
];

/** Whether a value is another token and nothing else */
export const isAlias = (value: string) => /^var\(\s*--[^\s,)]+\s*\)$/.test(value.trim());

/** Red, green and blue from 0 to 255, and alpha from 0 to 1. Null for colours that sRGB cannot be assumed for. */
function parseColour(computed: string) {
  const [, name, body] = computed.match(/^(rgba?|color)\((.+)\)$/) ?? [];
  if (!name) return null;
  const parts = body.split(/[\s,/]+/).filter(Boolean);
  if (name === "color" && parts.shift() !== "srgb") return null;
  const [red, green, blue, alpha = 1] = parts.map(part => (part === "none" ? 0 : Number(part)));
  const scale = name === "color" ? 255 : 1;
  const channels = [red, green, blue].map(channel => Math.min(Math.max(Math.round(channel * scale), 0), 255));
  return [...channels, alpha].every(Number.isFinite) ? { channels, alpha } : null;
}

export const alphaOf = (computed: string) => parseColour(computed)?.alpha ?? 1;

/** Writes a computed colour as a hex value, with its opacity when it has one. Others are left as they are. */
export function formatColour(computed: string) {
  const colour = parseColour(computed);
  if (!colour) return computed;
  const { channels, alpha } = colour;
  if (alpha === 0) return "Transparent";
  const hex = `#${channels.map(channel => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  return alpha === 1 ? hex : `${hex} ${Math.round(alpha * 1000) / 10}%`;
}

/** The colour of one shadow in a computed `box-shadow` */
export function shadowColour(boxShadow: string, index: number) {
  if (boxShadow === "none") return null;
  return boxShadow.split(LIST_SEPARATOR)[index]?.match(/[a-z-]+\([^)]*\)/)?.[0] ?? null;
}

/** A valid value of the same type that differs, to see what changes with it */
export const changedValue = (value: string, isColour: boolean) =>
  isColour ? "rgb(1, 2, 3)" : value.replace(/\d*\.?\d+/g, number => (Number(number) === 1 ? "0" : "1"));
