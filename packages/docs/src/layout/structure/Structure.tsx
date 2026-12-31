import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import cx from "classnames";
import { Title } from "vibe-storybook-components";
import { type Reading, readMeasurement, type Region } from "./measure";
import { type StructureProps, type StructureVariant } from "./Structure.types";
import styles from "./Structure.module.scss";

interface Layout {
  /** Width of the whole component, by variant id */
  widths: Record<string, number>;
  /** By variant id, then measurement id. Null when the measurement could not be made. */
  readings: Record<string, Record<string, Reading | null>>;
}

/** Distance from the component to the lines that measure it. The canvas has padding to make room for them. */
const LINE_DISTANCE = { above: 28, beside: 18 };
const TICK = 4;
const LABEL_GAP = 7;
/** From the edge of an area to the middle of its 2px outline, which leaves 2px clear on every side */
const OUTLINE_DISTANCE = 3;

/** Stands for the only configuration of a component without variants. It is never named or offered as a choice. */
const ONLY_VARIANT: StructureVariant[] = [{ id: "default", name: "Value" }];

const formatValues = (values: number[]) => `${values.join(" × ")} px`;

interface RegionAnnotationProps {
  region: Region;
  componentWidth: number;
  isSpace: boolean;
  id: string;
}

/**
 * Highlights an area and measures it from outside the component: widths above it and heights to its right.
 *
 * Browsers round the edges of a box to whole pixels when they paint it. Each annotation is therefore a box with the
 * same edges as the area it highlights, which is rounded in the same way.
 */
const RegionAnnotation = ({ region, componentWidth, isSpace, id }: RegionAnnotationProps) => {
  const box = { left: region.left, top: region.top, width: region.width, height: region.height };
  const { width: right, height: bottom } = region;
  const y = -region.top - LINE_DISTANCE.above;
  const x = componentWidth - region.left + LINE_DISTANCE.beside;
  const label = (value: number) => formatValues([Math.round(value * 20) / 20]);

  return (
    <>
      {isSpace && <div className={styles.space} style={box} data-region={id} />}
      <svg className={styles.annotation} style={box} data-region={isSpace ? undefined : id}>
        {!isSpace && (
          <rect
            className={styles.outline}
            x={-OUTLINE_DISTANCE}
            y={-OUTLINE_DISTANCE}
            width={right + OUTLINE_DISTANCE * 2}
            height={bottom + OUTLINE_DISTANCE * 2}
            rx={region.radius + OUTLINE_DISTANCE}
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
      </svg>
    </>
  );
};

/** Shows a live component at its actual size, with its dimensions drawn on it and compared across variants. */
const Structure = ({
  componentName,
  variantLabel,
  variants: givenVariants,
  measurements,
  renderVariant
}: StructureProps) => {
  const hasVariants = givenVariants !== undefined;
  const variants = givenVariants ?? ONLY_VARIANT;
  const [selectedVariant, setSelectedVariant] = useState(variants[0].id);
  const [selectedMeasurement, setSelectedMeasurement] = useState(measurements[0].id);
  const [layout, setLayout] = useState<Layout | null>(null);
  const frameRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const componentRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const measure = useCallback(() => {
    const next: Layout = { widths: {}, readings: {} };
    variants.forEach(({ id }) => {
      const component = componentRefs.current[id];
      next.widths[id] = component.getBoundingClientRect().width;
      next.readings[id] = {};
      measurements.forEach(measurement => {
        next.readings[id][measurement.id] = readMeasurement(measurement, id, component, frameRefs.current[id]);
      });
    });
    setLayout(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, [variants, measurements]);

  // The component may have changed whenever this renders.
  useLayoutEffect(measure);

  // It can also change on its own: resizing, late fonts, or its own state.
  useEffect(() => {
    const components = variants.map(({ id }) => componentRefs.current[id]);
    const resizeObserver = new ResizeObserver(measure);
    const mutationObserver = new MutationObserver(measure);
    components.forEach(element => resizeObserver.observe(element));
    components.forEach(component =>
      Array.from(component.children).forEach(child => {
        resizeObserver.observe(child);
        mutationObserver.observe(child, { attributes: true, characterData: true, childList: true, subtree: true });
      })
    );
    // A part that moves into place ends up somewhere else than where it was first measured.
    const settledEvents = ["animationend", "transitionend"];
    settledEvents.forEach(type => components.forEach(element => element.addEventListener(type, measure)));
    return () => {
      settledEvents.forEach(type => components.forEach(element => element.removeEventListener(type, measure)));
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [measure, variants]);

  // The selection may no longer exist when the definitions change
  const { id: variantId } = variants.find(({ id }) => id === selectedVariant) ?? variants[0];
  const active = measurements.find(({ id }) => id === selectedMeasurement) ?? measurements[0];
  const activeId = active.id;
  // Columns are equally wide until their content needs more. The table then scrolls.
  const columnWidth = `${100 / (variants.length + 1)}%`;
  const readingOf = (variant: string, measurement: string) => layout?.readings[variant]?.[measurement];
  const activeReading = readingOf(variantId, activeId);

  const problems = layout
    ? measurements.flatMap(measurement =>
        variants.flatMap(({ id, name }) => {
          const reading = readingOf(id, measurement.id);
          const token = measurement.kind === "size" ? undefined : measurement.tokens?.[id];
          const where = hasVariants ? ` in ${name}` : "";
          if (!reading) return [`${measurement.name} could not be measured${where}.`];
          if (token && !reading.token) return [`${measurement.name}${where} does not follow ${token}.`];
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
        {hasVariants && (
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
        )}
      </div>

      <div className={styles.panel}>
        <div className={styles.stage}>
          {/* The table carries the same information, so the picture is hidden from assistive technology and the keyboard. */}
          <div className={styles.canvas} aria-hidden="true" {...{ inert: "" }}>
            {/* Every variant stays rendered, because the table compares values measured on all of them. */}
            {variants.map(({ id }) => {
              const reading = readingOf(id, activeId);
              return (
                <div
                  key={id}
                  ref={element => {
                    frameRefs.current[id] = element;
                  }}
                  className={cx(styles.frame, { [styles.hidden]: id !== variantId })}
                  data-variant={id}
                >
                  <div
                    ref={element => {
                      componentRefs.current[id] = element;
                    }}
                    className={styles.component}
                  >
                    {renderVariant(id)}
                  </div>
                  <div className={styles.annotations}>
                    {reading?.regions.map((region, index) => (
                      <RegionAnnotation
                        key={index}
                        region={region}
                        componentWidth={layout.widths[id]}
                        isSpace={active.kind === "spacing" || active.kind === "padding"}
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
            {componentName} measurements{hasVariants && ` by ${variantLabel}`}
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: columnWidth }}>
                Measurement
              </th>
              {variants.map(({ id, name }) => (
                <th
                  key={id}
                  scope="col"
                  className={cx({ [styles.current]: hasVariants && id === variantId })}
                  style={{ width: columnWidth }}
                >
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
      <p className={styles.hint}>Select a measurement to highlight it.</p>
    </div>
  );
};

export default Structure;
