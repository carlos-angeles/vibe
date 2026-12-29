import React, { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import cx from "classnames";
import { type Connector, connectRow, type Target } from "./connectors";
import { locatePart } from "./targets";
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
  /**
   * Finds visible text instead, when the element around it has no stable selector. Has to be the whole text of one
   * place in the component, or in the elements that match `selector`. Case-sensitive.
   */
  text?: string;
  /**
   * Points at a pseudo-element of the element found by `selector` or `data-part`, which has to be the only match.
   * It has to be absolutely positioned. Cannot be combined with `text`.
   */
  pseudo?: "::before" | "::after";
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
  /** Why parts could not be found, by part id */
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const measure = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const origin = canvas.getBoundingClientRect();
    const next: Record<string, Connector> = {};
    const nextReasons: Record<string, string> = {};
    const targets: (Target & { id: string; side: "top" | "bottom" })[] = [];
    let markerSize = 0;

    parts.forEach(part => {
      const { id, side = "top" } = part;
      const located = locatePart(part, componentRef.current);
      const marker = markerRefs.current[id];
      if (!("element" in located)) {
        if (located.reason) nextReasons[id] = located.reason;
        return;
      }
      if (!marker) return;
      const rect = located.bounds;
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
        partY: located.endsInside
          ? (bounds.top + bounds.bottom) / 2
          : side === "top"
            ? bounds.top - PART_GAP
            : bounds.bottom + PART_GAP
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
    setReasons(current => (JSON.stringify(current) === JSON.stringify(nextReasons) ? current : nextReasons));
  }, [parts]);

  // The component may have changed whenever this renders.
  useLayoutEffect(measure);

  // It can also change on its own: resizing, late fonts, or its own state.
  useEffect(() => {
    const component = componentRef.current;
    const resizeObserver = new ResizeObserver(measure);
    const observeParts = () => {
      resizeObserver.disconnect();
      resizeObserver.observe(canvasRef.current);
      parts.forEach(part => {
        const located = locatePart(part, component);
        if ("element" in located) resizeObserver.observe(located.element);
      });
    };
    const mutationObserver = new MutationObserver(() => {
      observeParts();
      measure();
    });
    observeParts();
    mutationObserver.observe(component, {
      attributes: true,
      characterData: true,
      childList: true,
      subtree: true
    });
    // Observers do not see a pseudo-element move, but its transitions are reported on its host
    component.addEventListener("transitionend", measure);
    return () => {
      component.removeEventListener("transitionend", measure);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [measure, parts]);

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
            Not found in this example:{" "}
            {missing.map(({ id, name }) => (reasons[id] ? `${name} (${reasons[id]})` : name)).join(", ")}
          </div>
        )}
      </div>
    </div>
  );
};

export default Anatomy;
