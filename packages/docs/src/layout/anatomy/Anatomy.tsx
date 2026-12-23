import React, { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import cx from "classnames";
import styles from "./Anatomy.module.scss";

export interface AnatomyPart {
  /** Matches `data-part` on the element this part describes */
  id: string;
  name: string;
  description: ReactNode;
  /** Where the marker sits, above or below the component */
  side?: "top" | "bottom";
  /** Finds the element when `data-part` cannot be set on it, for example the component's root */
  selector?: string;
}

interface AnatomyProps {
  /** Numbered in the order given */
  parts: AnatomyPart[];
  /** The component to annotate */
  children: ReactNode;
}

interface Leader {
  markerX: number;
  markerY: number;
  partX: number;
  partY: number;
}

const MARKER_GAP = 8;
/** Space between the end of a line and its part, so the dot never covers an icon or text */
const PART_GAP = 5;

/** Moves markers that share a row apart, keeping their order and staying inside the row. */
function spread(leaders: Leader[], markerSize: number, rowWidth: number) {
  const row = [...leaders].sort((a, b) => a.partX - b.partX);
  const step = markerSize + MARKER_GAP;
  row.forEach((leader, i) => {
    if (i > 0) leader.markerX = Math.max(leader.markerX, row[i - 1].markerX + step);
  });
  let limit = rowWidth - markerSize / 2;
  [...row].reverse().forEach(leader => {
    leader.markerX = Math.min(leader.markerX, limit);
    limit = leader.markerX - step;
  });
}

/** Shows a live component with numbered markers and a matching list of its parts. */
const Anatomy = ({ parts, children }: AnatomyProps) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const componentRef = useRef<HTMLDivElement>(null);
  const markerRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const [leaders, setLeaders] = useState<Record<string, Leader> | null>(null);

  const findPart = useCallback(
    ({ id, selector }: AnatomyPart) => componentRef.current?.querySelector(selector ?? `[data-part="${id}"]`),
    []
  );

  const measure = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const origin = canvas.getBoundingClientRect();
    const next: Record<string, Leader> = {};
    const rows: Record<"top" | "bottom", Leader[]> = { top: [], bottom: [] };
    let markerSize = 0;

    parts.forEach(part => {
      const element = findPart(part);
      const marker = markerRefs.current[part.id];
      if (!element || !marker) return;
      const { side = "top" } = part;
      const rect = element.getBoundingClientRect();
      const partX = rect.left - origin.left + rect.width / 2;
      markerSize = marker.offsetWidth;
      next[part.id] = {
        markerX: partX,
        markerY: side === "top" ? marker.offsetTop + marker.offsetHeight : marker.offsetTop,
        partX,
        partY: (side === "top" ? rect.top - PART_GAP : rect.bottom + PART_GAP) - origin.top
      };
      rows[side].push(next[part.id]);
    });

    Object.values(rows).forEach(row => spread(row, markerSize, origin.width));
    setLeaders(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, [parts, findPart]);

  // The component may have changed whenever this renders.
  useLayoutEffect(measure);

  // It can also change on its own: resizing, late fonts, or its own state.
  useEffect(() => {
    const resizeObserver = new ResizeObserver(measure);
    const observeParts = () => {
      resizeObserver.disconnect();
      [canvasRef.current, ...parts.map(findPart)].forEach(element => element && resizeObserver.observe(element));
    };
    const mutationObserver = new MutationObserver(() => {
      observeParts();
      measure();
    });
    observeParts();
    mutationObserver.observe(componentRef.current, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true
    });
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [measure, parts, findPart]);

  const missing = leaders ? parts.filter(({ id }) => !leaders[id]) : [];

  return (
    <div className={styles.anatomy}>
      <div className={styles.stage}>
        {/* The list carries the same information, so the picture is hidden from assistive technology and the keyboard. */}
        <div ref={canvasRef} className={styles.canvas} aria-hidden="true" {...{ inert: "" }}>
          <div ref={componentRef}>{children}</div>
          <svg className={styles.leaders}>
            {Object.entries(leaders ?? {}).map(([id, { markerX, markerY, partX, partY }]) => (
              <g key={id}>
                <line className={styles.halo} x1={markerX} y1={markerY} x2={partX} y2={partY} />
                <circle className={styles.halo} cx={partX} cy={partY} r={3} />
                <line className={styles.line} x1={markerX} y1={markerY} x2={partX} y2={partY} />
                <circle className={styles.dot} cx={partX} cy={partY} r={3} />
              </g>
            ))}
          </svg>
          {parts.map(({ id, side = "top" }, index) => (
            <span
              key={id}
              ref={element => {
                markerRefs.current[id] = element;
              }}
              className={cx(styles.number, styles.marker, styles[side])}
              style={leaders?.[id] ? { left: leaders[id].markerX } : { visibility: "hidden" }}
            >
              {index + 1}
            </span>
          ))}
        </div>
      </div>
      <div className={styles.details}>
        {/* role is needed because Safari drops list semantics when list-style is none */}
        <ol className={styles.list} role="list">
          {parts.map(({ id, name, description }, index) => (
            <li key={id} className={styles.item}>
              <span className={styles.number} aria-hidden="true">
                {index + 1}
              </span>
              <div>
                <div className={styles.name}>{name}</div>
                <div className={styles.description}>{description}</div>
              </div>
            </li>
          ))}
        </ol>
        {missing.length > 0 && (
          <div className={styles.error} role="alert">
            Not found in this example: {missing.map(({ name }) => name).join(", ")}
          </div>
        )}
      </div>
    </div>
  );
};

export default Anatomy;
