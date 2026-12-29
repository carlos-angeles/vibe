import { useLayoutEffect, useState } from "react";

const taken = new Set<string>();

/**
 * A readable id that is unique on the page: the name itself for the first block that uses it, then "name-2" and so
 * on. Undefined during the first render, and set before the browser paints.
 */
export function useAnchor(name: string) {
  const [anchor, setAnchor] = useState<string>();

  useLayoutEffect(() => {
    let id = name;
    // Headings that authors write get ids too
    for (let count = 2; taken.has(id) || document.getElementById(id); count++) id = `${name}-${count}`;
    taken.add(id);
    setAnchor(id);
    return () => {
      taken.delete(id);
    };
  }, [name]);

  return anchor;
}
