import { useLayoutEffect, useRef } from "react";

/** Long enough to load a page again, and short enough that a later visit starts fresh */
const HANDOVER_TIME = 10000;

function save(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), value }));
  } catch {
    // Storage can be turned off. The page then starts fresh.
  }
}

function load(key: string) {
  try {
    const { time, value } = JSON.parse(sessionStorage.getItem(key));
    return Date.now() - time < HANDOVER_TIME ? value : null;
  } catch {
    return null;
  }
}

/**
 * Keeps a value when Storybook loads or mounts the page again, as it does when its toolbar changes the theme.
 * Nothing is kept while the key is undefined. `restore` runs before the browser paints.
 */
export function useHandover<T>(key: string | undefined, value: T, restore: (value: T) => void) {
  const latest = useRef({ value, restore });
  latest.current = { value, restore };

  useLayoutEffect(() => {
    if (!key) return;
    const previous = load(key);
    if (previous) latest.current.restore(previous);
    const handOver = () => save(key, latest.current.value);
    window.addEventListener("pagehide", handOver);
    return () => {
      window.removeEventListener("pagehide", handOver);
      handOver();
    };
  }, [key]);
}
