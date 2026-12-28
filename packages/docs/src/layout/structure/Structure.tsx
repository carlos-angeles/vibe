import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import cx from "classnames";
import { Title } from "vibe-storybook-components";
import { type Reading, readMeasurement, type Region } from "./measure";
import { type StructureProps } from "./Structure.types";
import styles from "./Structure.module.scss";

interface Layout {
  scale: number;
  /** Unscaled size of each variant */
  sizes: Record<string, { width: number; height: number }>;
  /** By variant id, then measurement id. Null when the measurement could not be made. */
  readings: Record<string, Record<string, Reading | null>>;
}

const MAX_SCALE = 3;
/** Room on each side of the component for the height line and its value */
const SIDE_ROOM = 64;
/** Distance from the component to the lines that measure it */
const LINE_DISTANCE = { above: 28, beside: 18 };
const TICK = 4;
const LABEL_GAP = 7;
/** From the edge of an area to the middle of its 2px outline, which leaves 2px clear on every side */
const OUTLINE_DISTANCE = 3;

const formatValues = (values: number[]) => `${values.join(" × ")} px`;

interface RegionAnnotationProps {
  region: Region;
  scale: number;
  componentWidth: number;
  isSpace: boolean;
  id: string;
}

/**
 * Highlights an area and measures it from outside the component: widths above it and heights to its right.
 *
 * Browsers round the position of a box to whole pixels before a transform enlarges it, so a component's painted edges
 * can be more than a pixel away from its measured ones. Each annotation is therefore a box in the component's own
 * coordinates, which is rounded in the same way. Its contents are scaled back, to be drawn in preview pixels.
 */
const RegionAnnotation = ({ region, scale, componentWidth, isSpace, id }: RegionAnnotationProps) => {
  const box = { left: region.left, top: region.top, width: region.width, height: region.height };
  const [right, bottom] = [region.width * scale, region.height * scale];
  const y = -region.top * scale - LINE_DISTANCE.above;
  const x = (componentWidth - region.left) * scale + LINE_DISTANCE.beside;
  const label = (value: number) => formatValues([Math.round(value * 20) / 20]);

  return (
    <>
      {isSpace && <div className={styles.space} style={box} data-region={id} />}
      <svg className={styles.annotation} style={box} data-region={isSpace ? undefined : id}>
        <g transform={`scale(${1 / scale})`}>
          {!isSpace && (
            <rect
              className={styles.outline}
              x={-OUTLINE_DISTANCE}
              y={-OUTLINE_DISTANCE}
              width={right + OUTLINE_DISTANCE * 2}
              height={bottom + OUTLINE_DISTANCE * 2}
              rx={region.radius * scale + OUTLINE_DISTANCE}
            />
          )}
          {region.lines.includes("width") && (
            <g data-line="width">
              <path className={styles.extension} d={`M 0 ${y} V 0 M ${right} ${y} V 0`} />
              <path
                className={styles.line}
                d={`M 0 ${y} H ${right} M 0 ${y - TICK} v ${TICK * 2} M ${right} ${y - TICK} v ${TICK * 2}`}
              />
              <text className={styles.value} x={right / 2} y={y - LABEL_GAP} textAnchor="middle">
                {label(region.width)}
              </text>
            </g>
          )}
          {region.lines.includes("height") && (
            <g data-line="height">
              <path className={styles.extension} d={`M ${x} 0 H ${right} M ${x} ${bottom} H ${right}`} />
              <path
                className={styles.line}
                d={`M ${x} 0 V ${bottom} M ${x - TICK} 0 h ${TICK * 2} M ${x - TICK} ${bottom} h ${TICK * 2}`}
              />
              <text className={styles.value} x={x + LABEL_GAP} y={bottom / 2} dominantBaseline="central">
                {label(region.height)}
              </text>
            </g>
          )}
        </g>
      </svg>
    </>
  );
};

/** Shows a live component, enlarged, with its dimensions drawn on it and compared across variants. */
const Structure = ({ componentName, variantLabel, variants, measurements, renderVariant }: StructureProps) => {
  const [selectedVariant, setSelectedVariant] = useState(variants[0].id);
  const [selectedMeasurement, setSelectedMeasurement] = useState(measurements[0].id);
  const [layout, setLayout] = useState<Layout | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const componentRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const measure = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const next: Layout = { scale: 1, sizes: {}, readings: {} };
    variants.forEach(({ id }) => {
      const component = componentRefs.current[id];
      // The size used for layout is not affected by the transform that enlarges the component
      const { width, height } = getComputedStyle(component);
      next.sizes[id] = { width: parseFloat(width), height: parseFloat(height) };
      next.readings[id] = {};
      measurements.forEach(measurement => {
        next.readings[id][measurement.id] = readMeasurement(measurement, id, component, frameRefs.current[id]);
      });
    });
    // All variants share one scale, so that they can be compared by eye
    const widest = Math.max(...variants.map(({ id }) => next.sizes[id].width), 1);
    next.scale = Math.min(Math.max((stage.clientWidth - SIDE_ROOM * 2) / widest, 1), MAX_SCALE);
    setLayout(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, [variants, measurements]);

  // The component may have changed whenever this renders.
  useLayoutEffect(measure);

  // It can also change on its own: resizing, late fonts, or its own state.
  useEffect(() => {
    const components = variants.map(({ id }) => componentRefs.current[id]);
    const resizeObserver = new ResizeObserver(measure);
    const mutationObserver = new MutationObserver(measure);
    [stageRef.current, ...components].forEach(element => resizeObserver.observe(element));
    components.forEach(component =>
      Array.from(component.children).forEach(child => {
        resizeObserver.observe(child);
        mutationObserver.observe(child, { attributes: true, characterData: true, childList: true, subtree: true });
      })
    );
    return () => {
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [measure, variants]);

  const scale = layout?.scale ?? 1;
  // The selection may no longer exist when the definitions change
  const { id: variantId } = variants.find(({ id }) => id === selectedVariant) ?? variants[0];
  const active = measurements.find(({ id }) => id === selectedMeasurement) ?? measurements[0];
  const activeId = active.id;
  const readingOf = (variant: string, measurement: string) => layout?.readings[variant]?.[measurement];
  const activeReading = readingOf(variantId, activeId);

  const problems = layout
    ? measurements.flatMap(measurement =>
        variants.flatMap(({ id, name }) => {
          const reading = readingOf(id, measurement.id);
          const token = measurement.kind === "size" ? undefined : measurement.tokens?.[id];
          if (!reading) return [`${measurement.name} could not be measured in ${name}.`];
          if (token && !reading.token) return [`${measurement.name} in ${name} does not follow ${token}.`];
          return [];
        })
      )
    : [];

  return (
    <div className={styles.structure}>
      <div className={styles.header}>
        <Title id="structure" className={styles.title}>
          Structure
        </Title>
        <div className={styles.variants} role="group" aria-label={`${componentName} ${variantLabel}`}>
          {variants.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              className={styles.variant}
              aria-pressed={id === variantId}
              onClick={() => setSelectedVariant(id)}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.panel}>
        <div ref={stageRef} className={styles.stage}>
          {/* The table carries the same information, so the picture is hidden from assistive technology and the keyboard. */}
          <div className={styles.canvas} aria-hidden="true" {...{ inert: "" }}>
            {/* Every variant stays rendered, because the table compares values measured on all of them. */}
            {variants.map(({ id }) => {
              const size = layout?.sizes[id];
              const reading = readingOf(id, activeId);
              return (
                <div
                  key={id}
                  ref={element => {
                    frameRefs.current[id] = element;
                  }}
                  className={cx(styles.frame, { [styles.hidden]: id !== variantId })}
                  style={size && { width: size.width * scale, height: size.height * scale }}
                  data-variant={id}
                >
                  <div
                    ref={element => {
                      componentRefs.current[id] = element;
                    }}
                    className={styles.component}
                    style={{ transform: `scale(${scale})` }}
                  >
                    {renderVariant(id)}
                  </div>
                  <div className={styles.annotations} style={{ transform: `scale(${scale})` }}>
                    {reading?.regions.map((region, index) => (
                      <RegionAnnotation
                        key={index}
                        region={region}
                        scale={scale}
                        componentWidth={size.width}
                        isSpace={active.kind === "spacing"}
                        id={activeId}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className={styles.note} aria-live="polite" aria-atomic="true">
          <span>
            {active.name}
            {activeReading && ` · ${formatValues(activeReading.values)}`}
          </span>
          {activeReading?.token && <code className={styles.token}>{activeReading.token}</code>}
        </div>
      </div>

      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <caption className={styles.caption}>
            {componentName} measurements by {variantLabel}
          </caption>
          <thead>
            <tr>
              <th scope="col">Measurement</th>
              {variants.map(({ id, name }) => (
                <th key={id} scope="col" className={cx({ [styles.current]: id === variantId })}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {measurements.map(({ id, name }) => (
              <tr key={id} className={cx(styles.row, { [styles.activeRow]: id === activeId })}>
                <th scope="row">
                  {/* Covers the whole row, so that it can be selected anywhere */}
                  <button
                    type="button"
                    className={styles.select}
                    aria-pressed={id === activeId}
                    onClick={() => setSelectedMeasurement(id)}
                  >
                    {name}
                  </button>
                </th>
                {variants.map(variant => {
                  const reading = readingOf(variant.id, id);
                  return (
                    <td key={variant.id}>
                      {reading ? formatValues(reading.values) : layout && "Not measured"}
                      {reading?.token && <code className={styles.cellToken}>{reading.token}</code>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {problems.length > 0 && (
        <div className={styles.error} role="alert">
          {problems.join(" ")}
        </div>
      )}
      <p className={styles.hint}>
        Select a measurement to highlight it. The preview is enlarged. Values are the component’s actual size.
      </p>
    </div>
  );
};

export default Structure;
