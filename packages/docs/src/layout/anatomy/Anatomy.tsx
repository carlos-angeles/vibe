import React, { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import cx from "classnames";
import { type Connector, connectRow, type Target } from "./connectors";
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

/** Space between the end of a line and its part, so the dot never covers an icon or text */
const PART_GAP = 5;

/** Shows a live component with numbered markers and a matching list of its parts. */
const Anatomy = ({ parts, children }: AnatomyProps) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const componentRef = useRef<HTMLDivElement>(null);
  const markerRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const [leaders, setLeaders] = useState<Record<string, Connector> | null>(null);

  const findPart = useCallback(
    ({ id, selector }: AnatomyPart) => componentRef.current?.querySelector(selector ?? `[data-part="${id}"]`),
    []
  );

  const measure = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const origin = canvas.getBoundingClientRect();
    const next: Record<string, Connector> = {};
    const targets: (Target & { id: string; side: "top" | "bottom" })[] = [];
    let markerSize = 0;

    parts.forEach(part => {
      const element = findPart(part);
      const marker = markerRefs.current[part.id];
      if (!element || !marker) return;
      const { id, side = "top" } = part;
      const rect = element.getBoundingClientRect();
      const bounds = {
        left: rect.left - origin.left,
        right: rect.right - origin.left,
        top: rect.top - origin.top,
        bottom: rect.bottom - origin.top
      };
      markerSize = marker.offsetWidth;
      targets.push({
        id,
        side,
        bounds,
        markerY: side === "top" ? marker.offsetTop + marker.offsetHeight : marker.offsetTop,
        partY: side === "top" ? bounds.top - PART_GAP : bounds.bottom + PART_GAP
      });
    });

    const allBounds = targets.map(({ bounds }) => bounds);
    (["top", "bottom"] as const).forEach(side => {
      const row = targets.filter(target => target.side === side);
      connectRow(row, allBounds, markerSize, origin.width).forEach((connector, i) => {
        next[row[i].id] = connector;
      });
    });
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
            {parts.map(({ id }) => {
              const leader = leaders?.[id];
              if (!leader) return null;
              const { path, partX, partY } = leader;
              return (
                <g key={id}>
                  <path className={styles.halo} d={path} />
                  <circle className={styles.halo} cx={partX} cy={partY} r={3} />
                  <path className={styles.line} d={path} />
                  <circle className={styles.dot} cx={partX} cy={partY} r={3} />
                </g>
              );
            })}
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
