export type TextPart = { kind: "text" | "code"; text: string } | { kind: "link"; text: string; href: string };

const MARKUP = /`([^`]+)`|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g;

/** Splits text into plain text, `code` and [links](https://example.com). Anything else stays as it is written. */
export function parseText(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let end = 0;
  Array.from(text.matchAll(MARKUP)).forEach(match => {
    const [markup, code, label, href] = match;
    if (match.index > end) parts.push({ kind: "text", text: text.slice(end, match.index) });
    parts.push(code ? { kind: "code", text: code } : { kind: "link", text: label, href });
    end = match.index + markup.length;
  });
  if (end < text.length) parts.push({ kind: "text", text: text.slice(end) });
  return parts;
}

export const linksIn = (text: string) => parseText(text).flatMap(part => (part.kind === "link" ? [part.href] : []));

/** What keyboards show for a key, and its name where that is a symbol */
const KEYS: Record<string, { label: string; name?: string }> = {
  ArrowLeft: { label: "←", name: "Left arrow" },
  ArrowRight: { label: "→", name: "Right arrow" },
  ArrowUp: { label: "↑", name: "Up arrow" },
  ArrowDown: { label: "↓", name: "Down arrow" },
  Escape: { label: "Esc", name: "Escape" },
  " ": { label: "Space" }
};

export const describeKey = (key: string) => KEYS[key] ?? { label: key };
