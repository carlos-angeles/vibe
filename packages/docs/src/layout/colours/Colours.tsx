import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import cx from "classnames";
import { Title } from "vibe-storybook-components";
import {
  type ColourCondition,
  type ColourDimension,
  type ColoursProps,
  type ColourState,
  type ColourTheme
} from "./Colours.types";
import {
  type ColourReading,
  type Problem,
  readColour,
  type References,
  type TokenPath,
  unavailableColour,
  type Verification
} from "./read";
import { applies, type Properties, resolveSelection } from "./selection";
import { markInteraction, PREVIEW_ATTRIBUTE, Simulation } from "./simulate";
import { useAnchor } from "./useAnchor";
import { useHandover } from "./useHandover";
// Shares the header, controls and text styles, so that both blocks stay alike
import structureStyles from "../structure/Structure.module.scss";
import styles from "./Colours.module.scss";

interface Readings {
  /** By state id */
  colours: Record<string, ColourReading[]>;
  problems: (Problem & { state: string })[];
}

/**
 * What was checked for the selected properties and theme, in all of its states. It is on the page as JSON, in
 * `script[data-colours-report]`, for tools that validate the documentation. Readers do not see it.
 */
export interface ColoursReport {
  component: string;
  /** The selected option of every dimension, by id */
  properties: Properties;
  theme?: string;
  colours: { state: string; element: string; verification: Verification; value: string; source: string }[];
  problems: Readings["problems"];
}

interface Choices {
  properties: Properties;
  state: string;
  expanded: string[];
}

/** Stands for the only state when a component has no others */
const ONLY_STATE: ColourState[] = [{ id: "default", name: "Default" }];
// Always the same objects, so that leaving out a prop does not look like a change
const NO_DIMENSIONS: ColourDimension[] = [];
const NO_CONDITIONS: ColourCondition[] = [];
const NO_THEMES: ColourTheme[] = [];
const NO_TOKENS = {};

/** Themes are applied with classes on the page, which decorators change without rendering this again */
const readPageClasses = () => `${document.documentElement.className} ${document.body.className}`;

function findPageTheme(themes: ColourTheme[], from: HTMLElement) {
  for (let element = from; element; element = element.parentElement) {
    const theme = themes.find(({ className }) => element.classList.contains(className));
    if (theme) return theme.id;
  }
  return themes[0]?.id;
}

interface SelectorProps {
  label: string;
  options: { id: string; name: string }[];
  selected: string;
  /** All of them when left out */
  supported?: string[];
  onSelect: (id: string) => void;
}

const isSupported = (id: string, supported?: string[]) => !supported || supported.includes(id);

const Selector = ({ label, options, selected, supported, onSelect }: SelectorProps) => (
  <div className={structureStyles.variants} role="group" aria-label={label}>
    {options.map(({ id, name }) => (
      <button
        key={id}
        type="button"
        className={structureStyles.variant}
        aria-pressed={id === selected}
        disabled={!isSupported(id, supported)}
        onClick={() => onSelect(id)}
      >
        {name}
      </button>
    ))}
  </div>
);

const Dropdown = ({ label, options, selected, supported, onSelect }: SelectorProps) => (
  <span className={styles.dropdown}>
    <select aria-label={label} value={selected} onChange={event => onSelect(event.target.value)}>
      {options.map(({ id, name }) => (
        <option key={id} value={id} disabled={!isSupported(id, supported)}>
          {name}
        </option>
      ))}
    </select>
  </span>
);

const Swatch = ({ colour, isTranslucent, kind }: ColourReading) => (
  <span
    className={cx(styles.swatch, {
      [styles.translucent]: isTranslucent,
      [styles.empty]: kind === "none",
      [styles.missing]: colour === null
    })}
    aria-hidden="true"
  >
    {colour !== null && <span style={{ background: colour }} />}
  </span>
);

const Token = ({ token, layer = "Token", value }: Omit<TokenPath, "references"> & { value?: string }) => (
  <>
    <span className={styles.layer}>{layer}</span>
    <span className={styles.reference}>
      <code>{token}</code>
      {value && <span className={styles.referenceValue}>{value}</span>}
    </span>
  </>
);

/** Tokens that only name another token follow each other. A calculated value lists what it was calculated from. */
const Steps = ({ expression, references }: References) => {
  if (!expression) {
    return (
      <>
        {references.map(reference => (
          <React.Fragment key={reference.token}>
            <li>
              <Token {...reference} value={undefined} />
            </li>
            <Steps {...reference} />
          </React.Fragment>
        ))}
      </>
    );
  }
  return (
    <li>
      <span className={styles.layer}>Calculated</span>
      <span className={styles.reference}>
        <code>{expression}</code>
      </span>
      <ul className={styles.path} role="list" aria-label="Calculated from">
        {references.map(reference => (
          <li key={reference.token}>
            <Token {...reference} />
            {reference.references.length > 0 && (
              <ol className={styles.path} role="list" aria-label={`${reference.token} references`}>
                <Steps {...reference} />
              </ol>
            )}
          </li>
        ))}
      </ul>
    </li>
  );
};

const SOURCE_TEXT = { literal: "Literal colour", none: "No fill", unconfirmed: "Source not confirmed" };

interface ColourRowProps {
  reading: ColourReading;
  isExpanded: boolean;
  onToggle: () => void;
  pathId: string;
}

// The roles repeat what the elements mean, because browsers drop it when the narrow layout changes their display
const ColourRow = ({ reading, isExpanded, onToggle, pathId }: ColourRowProps) => {
  const { name, value, kind, source, path, note } = reading;
  const hasPath = path.references.length > 0;
  const isOpen = hasPath && isExpanded;

  return (
    <>
      <tr
        role="row"
        data-verification={reading.verification}
        className={cx(styles.row, { [styles.expandable]: hasPath, [styles.open]: isOpen })}
      >
        <th role="rowheader" scope="row">
          {name}
        </th>
        <td role="cell" className={styles.source}>
          <div className={styles.sourceContent}>
            <Swatch {...reading} />
            <div>
              {kind === "token" || kind === "expression" ? <code>{source}</code> : SOURCE_TEXT[kind]}
              {kind === "literal" && <code className={styles.detail}>{source}</code>}
              {note && <span className={styles.detail}>{note}</span>}
            </div>
          </div>
        </td>
        <td role="cell" className={styles.value}>
          <div className={styles.valueContent}>
            <code>{value}</code>
            {hasPath && (
              // Covers the whole row, so that it can be opened anywhere
              <button
                type="button"
                className={styles.disclosure}
                aria-expanded={isOpen}
                aria-controls={isOpen ? pathId : undefined}
                aria-label={`${name} token references`}
                onClick={onToggle}
              />
            )}
          </div>
        </td>
      </tr>
      {isOpen && (
        <tr role="row" className={styles.pathRow} id={pathId}>
          <td role="cell" colSpan={3}>
            <ol className={styles.path} role="list" aria-label={`${name} token references`}>
              <Steps {...path} />
              <li>
                <span className={styles.layer}>Value</span>
                <span className={styles.reference}>
                  <code>{value}</code>
                </span>
              </li>
            </ol>
          </td>
        </tr>
      )}
    </>
  );
};

/** Shows a live component in each of its states, with the colours of the selected one and the tokens behind them. */
const Colours = ({
  componentName,
  dimensions = NO_DIMENSIONS,
  unsupported = NO_CONDITIONS,
  states = ONLY_STATE,
  elements,
  tokens = NO_TOKENS,
  themes = NO_THEMES,
  renderPreview
}: ColoursProps) => {
  const [chosen, setChosen] = useState<Properties>({});
  const [selectedState, setSelectedState] = useState(states[0].id);
  /** Only while it differs from the page */
  const [localTheme, setLocalTheme] = useState<string | null>(null);
  const [page, setPage] = useState<{ theme?: string; classes: string }>({ classes: "" });
  const [expanded, setExpanded] = useState<string[]>([]);
  const [readings, setReadings] = useState<Readings | null>(null);
  const anchor = useAnchor("colours");
  const rootRef = useRef<HTMLDivElement>(null);
  const scopeRef = useRef<HTMLDivElement>(null);
  const converterRef = useRef<HTMLSpanElement>(null);
  const componentRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const mutationObserverRef = useRef<MutationObserver | null>(null);
  const simulationRef = useRef<Simulation | null>(null);

  // What was chosen may not be supported, or no longer exist when the definitions change
  const { properties, supported } = useMemo(
    () => resolveSelection(dimensions, unsupported, chosen),
    [dimensions, unsupported, chosen]
  );
  const visibleStates = useMemo(() => states.filter(({ when }) => applies(when, properties)), [states, properties]);
  const activeState = visibleStates.find(({ id }) => id === selectedState) ?? visibleStates[0];
  const theme = themes.find(({ id }) => id === (localTheme ?? page.theme));

  const measure = useCallback(() => {
    if (!anchor) return;
    const next: Readings = { colours: {}, problems: [] };
    const canSimulate = Simulation.isSupported();
    const simulated = visibleStates.filter(
      state => canSimulate && state.simulate && markInteraction(componentRefs.current[state.id], state.simulate)
    );
    if (simulated.length > 0 && !simulationRef.current) simulationRef.current = new Simulation(anchor);
    simulationRef.current
      ?.update(simulated.map(({ id }) => componentRefs.current[id]))
      .forEach(({ component, detail }) => {
        const { id } = simulated.find(state => componentRefs.current[state.id] === component);
        next.problems.push({ state: id, code: "interaction-inexact", detail });
      });

    visibleStates.forEach(state => {
      const component = componentRefs.current[state.id];
      const report = (problem: Problem) => next.problems.push({ state: state.id, ...problem });
      const isShown = !state.simulate || simulated.includes(state);
      if (!isShown) {
        report({
          code: canSimulate ? "interaction-target-missing" : "interaction-unsupported",
          claim: state.simulate.selector
        });
      }
      const context = { component, scope: scopeRef.current, converter: converterRef.current, tokens, report };
      next.colours[state.id] = elements.flatMap(element => {
        const sources = element.sources.filter(
          source => applies(source.when, properties) && (source.states?.includes(state.id) ?? true)
        );
        if (sources.length === 0) return [];
        if (sources.length > 1) report({ code: "sources-overlap", element: element.id });
        // The colours of another state would be wrong for this one
        return [isShown ? readColour(element, sources[0], context) : unavailableColour(element)];
      });
    });

    // Reading changes the component for a moment, which must not count as a change of its own
    mutationObserverRef.current?.takeRecords();
    setReadings(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, [anchor, visibleStates, properties, elements, tokens]);

  const choices: Choices = { properties: chosen, state: selectedState, expanded };
  useHandover(anchor && `colours ${componentName} ${anchor}`, choices, previous => {
    setChosen(previous.properties);
    setSelectedState(previous.state);
    setExpanded(previous.expanded);
  });

  // Runs before the browser paints, so the first theme shown is already the one of the page
  useLayoutEffect(() => {
    const update = () => {
      const next = { theme: findPageTheme(themes, rootRef.current), classes: readPageClasses() };
      setPage(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    };
    update();
    const observer = new MutationObserver(update);
    [document.documentElement, document.body].forEach(element =>
      observer.observe(element, { attributes: true, attributeFilter: ["class"] })
    );
    return () => observer.disconnect();
  }, [themes]);

  // Follows the page again once its theme is changed
  useEffect(() => setLocalTheme(null), [page.theme]);

  // The component may have changed whenever this renders.
  useLayoutEffect(measure);

  useLayoutEffect(
    () => () => {
      simulationRef.current?.dispose();
      simulationRef.current = null;
    },
    []
  );

  // It can also change on its own, and its styles can be replaced while developing.
  useEffect(() => {
    const observer = new MutationObserver(measure);
    mutationObserverRef.current = observer;
    visibleStates.forEach(({ id }) =>
      observer.observe(componentRefs.current[id], {
        attributes: true,
        characterData: true,
        childList: true,
        subtree: true
      })
    );
    observer.observe(document.head, { characterData: true, childList: true, subtree: true });
    return () => {
      observer.disconnect();
      mutationObserverRef.current = null;
    };
  }, [measure, visibleStates, page, localTheme]);

  const unavailableStates = (readings?.problems ?? [])
    .filter(({ code }) => code === "interaction-target-missing" || code === "interaction-unsupported")
    .map(({ state }) => state);
  const selectors = dimensions.filter(({ options }) => options.length > 1);
  const isSelectable = visibleStates.length > 1;
  const rows = readings?.colours[activeState.id] ?? [];
  const selection = [
    ...selectors.map(
      ({ id, name, options }) => `${name} ${options.find(option => option.id === properties[id])?.name}`
    ),
    isSelectable && activeState.name,
    themes.length > 1 && theme && `${theme.name} theme`
  ].filter(Boolean);
  const caption = [`${componentName} colours`, ...selection].join(", ");
  const otherTheme = themes.length === 2 ? themes.find(({ id }) => id !== theme?.id) : undefined;
  const selectTheme = (id: string) => setLocalTheme(id === page.theme ? null : id);
  const report: ColoursReport | null = readings && {
    component: componentName,
    properties,
    theme: theme?.id,
    colours: Object.entries(readings.colours).flatMap(([state, colours]) =>
      colours.map(({ id, verification, value, source }) => ({ state, element: id, verification, value, source }))
    ),
    problems: readings.problems
  };
  const toggle = (id: string) =>
    setExpanded(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]));

  return (
    <div ref={rootRef} className={cx(structureStyles.structure, styles.colours)}>
      <div className={structureStyles.header}>
        <Title id={anchor} className={structureStyles.title}>
          Colours
        </Title>
        {selectors.length > 0 && (
          <div className={styles.dimensions}>
            {selectors.map(({ id, name, options }, index) => {
              // Only the first is spread out, so that more of them do not crowd the heading
              const Control = index === 0 ? Selector : Dropdown;
              return (
                <div key={id} className={styles.dimension}>
                  {/* The control has the same name. One on its own explains itself by its options. */}
                  {selectors.length > 1 && <span aria-hidden="true">{name}</span>}
                  <Control
                    label={`${componentName} ${name}`}
                    options={options}
                    selected={properties[id]}
                    supported={supported[id]}
                    onSelect={option => setChosen(current => ({ ...current, [id]: option }))}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div ref={scopeRef} className={cx(styles.panel, theme?.className)}>
        <div
          className={styles.states}
          role={isSelectable ? "group" : undefined}
          aria-label={isSelectable ? `${componentName} state` : undefined}
        >
          {visibleStates.map(({ id, name, simulate }) => (
            <div
              // Components can read colours when they mount, so they mount again when those change
              key={[anchor, id, ...Object.values(properties), theme?.id, page.classes].join()}
              className={cx(styles.state, { [styles.selected]: isSelectable && id === activeState.id })}
              data-state={id}
            >
              <div className={styles.preview}>
                {/* The table carries the same information, so the picture is hidden from assistive technology and the keyboard. */}
                <div
                  ref={element => {
                    componentRefs.current[id] = element;
                  }}
                  // Stays rendered while unavailable, to keep its place and to notice when it can be shown
                  className={cx(styles.component, { [styles.concealed]: unavailableStates.includes(id) })}
                  aria-hidden="true"
                  {...{ inert: "", [PREVIEW_ATTRIBUTE]: simulate ? anchor : undefined }}
                >
                  {anchor &&
                    renderPreview({
                      properties,
                      state: states === ONLY_STATE ? undefined : id,
                      id: `${anchor}-${id}`
                    })}
                </div>
                {unavailableStates.includes(id) && (
                  <span id={`${anchor}-${id}-unavailable`} className={styles.unavailable}>
                    Unavailable
                  </span>
                )}
              </div>
              {isSelectable && (
                // Beside the component and covering it, so that a disabled one can be selected and none is activated
                <button
                  type="button"
                  className={styles.select}
                  aria-pressed={id === activeState.id}
                  aria-describedby={unavailableStates.includes(id) ? `${anchor}-${id}-unavailable` : undefined}
                  onClick={() => setSelectedState(id)}
                >
                  {name}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
      <span ref={converterRef} className={styles.converter} aria-hidden="true" />

      <table role="table" className={styles.table}>
        <caption className={structureStyles.caption}>{caption}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">
              Element
            </th>
            <th role="columnheader" scope="col">
              Colour token
            </th>
            <th role="columnheader" scope="col">
              Resolved value
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((reading, index) => (
            <ColourRow
              key={reading.id}
              reading={reading}
              isExpanded={expanded.includes(reading.id)}
              onToggle={() => toggle(reading.id)}
              pathId={`${anchor}-references-${index + 1}`}
            />
          ))}
        </tbody>
      </table>
      <div className={structureStyles.caption} role="status">
        {caption}
      </div>

      {report && (
        <script type="application/json" data-colours-report="">
          {JSON.stringify(report)}
        </script>
      )}
      <div className={styles.footer}>
        <p className={structureStyles.hint}>
          {unavailableStates.includes(activeState.id)
            ? "A preview of this state is not available."
            : activeState.note ?? (isSelectable ? "Select a state to inspect its colours." : null)}
        </p>
        {otherTheme && (
          <button type="button" className={styles.themeToggle} onClick={() => selectTheme(otherTheme.id)}>
            View {otherTheme.name} theme
          </button>
        )}
        {themes.length > 2 && theme && (
          <Selector label="Preview theme" options={themes} selected={theme.id} onSelect={selectTheme} />
        )}
      </div>
    </div>
  );
};

export default Colours;
