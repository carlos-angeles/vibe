import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import cx from "classnames";
import { Title } from "vibe-storybook-components";
import {
  type AccessibilityBasis,
  type AccessibilityControl,
  type AccessibilityProperty,
  type AccessibilityProps,
  type AccessibilityQuestion,
  type AccessibilityStatement,
  type AccessibilityText,
  type AccessibilityValues,
  type ObservedProperty
} from "./Accessibility.types";
import { observe, type Observed, readDuplicateIds, readRelationships, type Relationship } from "./observe";
import { revealKeyboardFocus } from "./reveal";
import { describeKey, linksIn, parseText } from "./text";
import { applies } from "../colours/selection";
import { useAnchor } from "../colours/useAnchor";
import { useHandover } from "../colours/useHandover";
// Shares the header, controls and text styles, so that all blocks stay alike
import structureStyles from "../structure/Structure.module.scss";
import styles from "./Accessibility.module.scss";

interface Problem {
  code: Observed["limitation"] | "expectation-differs" | "duplicate-id";
  /** The id of the property, or the duplicated id */
  subject: string;
  detail?: string;
}

interface Observations {
  properties: Record<string, Observed>;
  relationships: Relationship[];
  problems: Problem[];
}

/**
 * On the page as JSON, in `script[data-accessibility-report]`, for tools that validate the documentation. Readers do
 * not see it. It keeps what the documentation says apart from what this block read from the preview.
 *
 * What was read is not proof: a tool can check it on its own, by using and inspecting the component inside
 * `[data-accessibility-preview="<preview>"]`.
 */
export interface AccessibilityReport {
  component: string;
  /** Undefined without a preview */
  preview?: string;
  /** What is documented, for the selected options and the state of the preview */
  specification: {
    controls: { id: string; options: string[]; selected: string }[];
    properties: { id: string; observes?: string; selector?: string; expected?: string; value?: string; by?: string }[];
    commands: { keys: string[]; action: AccessibilityText; basis?: AccessibilityBasis }[];
    responsibilities: ReportedStatement[];
    questions: { id: string; question: AccessibilityText; answer: ReportedStatement[] }[];
  };
  /** Null without a preview */
  observed: Observations | null;
}

type ReportedStatement = { basis?: AccessibilityBasis; links: string[] };

interface Choices {
  controls: Record<string, string>;
  open: string[];
}

// Always the same objects, so that leaving out a prop does not look like a change
const NO_CONTROLS: AccessibilityControl[] = [];
const NO_PROPERTIES: AccessibilityProperty[] = [];
const NO_STATEMENTS: AccessibilityStatement[] = [];
const NO_QUESTIONS: AccessibilityQuestion[] = [];

const isObserved = (property: AccessibilityProperty): property is ObservedProperty => "observe" in property;

const reportStatement = ({ text, basis }: AccessibilityStatement): ReportedStatement => ({
  basis,
  links: linksIn(text)
});

function readPreview(preview: Element, properties: AccessibilityProperty[]): Observations {
  const next: Observations = { properties: {}, relationships: readRelationships(preview), problems: [] };
  properties.filter(isObserved).forEach(({ id, observe: observation, expected }) => {
    const observed = observe(preview, observation);
    next.properties[id] = observed;
    if (observed.limitation) next.problems.push({ code: observed.limitation, subject: id });
    else if (expected !== undefined && observed.value !== expected) {
      next.problems.push({ code: "expectation-differs", subject: id, detail: `${expected} → ${observed.value}` });
    }
  });
  readDuplicateIds(preview).forEach(id => next.problems.push({ code: "duplicate-id", subject: id }));
  return next;
}

const Hidden = ({ children }: { children: React.ReactNode }) => (
  <span className={structureStyles.caption}>{children}</span>
);

const RichText = ({ children }: { children: AccessibilityText }) => (
  <>
    {parseText(children).map((part, index) => {
      if (part.kind === "code") return <code key={index}>{part.text}</code>;
      if (part.kind === "link") {
        return (
          <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">
            {part.text}
            <Hidden> (opens in a new tab)</Hidden>
          </a>
        );
      }
      return <React.Fragment key={index}>{part.text}</React.Fragment>;
    })}
  </>
);

const Statements = ({ items }: { items: AccessibilityStatement[] }) => (
  <>
    {items.map(({ text, basis }) => (
      <p key={text} data-basis={basis}>
        <RichText>{text}</RichText>
      </p>
    ))}
  </>
);

const Keys = ({ keys }: { keys: string[] }) => (
  <>
    {keys.map((combination, index) => (
      <React.Fragment key={combination}>
        {index > 0 && <Hidden> or </Hidden>}
        <span className={styles.combination}>
          {combination.split("+").map((key, position) => {
            const { label, name } = describeKey(key);
            return (
              <React.Fragment key={key}>
                {position > 0 && " + "}
                <kbd>
                  {name ? (
                    <>
                      <span aria-hidden="true">{label}</span>
                      <Hidden>{name}</Hidden>
                    </>
                  ) : (
                    label
                  )}
                </kbd>
              </React.Fragment>
            );
          })}
        </span>{" "}
      </React.Fragment>
    ))}
  </>
);

/** A component with its accessible properties, keyboard use and the reasons behind them. Readers can use the component. */
const Accessibility = ({
  componentName,
  introduction,
  title,
  controls = NO_CONTROLS,
  renderPreview,
  hint,
  properties = NO_PROPERTIES,
  responsibilities = NO_STATEMENTS,
  keyboard,
  questions = NO_QUESTIONS
}: AccessibilityProps) => {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string[]>([]);
  const [observations, setObservations] = useState<Observations | null>(null);
  const anchor = useAnchor("accessibility-example");
  const previewRef = useRef<HTMLDivElement>(null);
  const hasPreview = Boolean(renderPreview);

  // What was chosen may no longer exist when the definitions change
  const selected = useMemo(
    () =>
      Object.fromEntries(
        controls.map(({ id, options }) => [id, (options.find(option => option.id === chosen[id]) ?? options[0]).id])
      ),
    [controls, chosen]
  );
  const visibleControls = controls.filter(({ when }) => applies(when, selected));
  const visibleProperties = useMemo(
    () => properties.filter(({ when }) => applies(when, selected)),
    [properties, selected]
  );

  // Reading the preview renders this block again, which must not render the component again
  const preview = useMemo(
    () => anchor && renderPreview?.({ controls: selected, id: anchor }),
    [anchor, renderPreview, selected]
  );

  const read = useCallback(() => {
    if (!anchor || !previewRef.current) return;
    const next = readPreview(previewRef.current, visibleProperties);
    setObservations(current => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
  }, [anchor, visibleProperties]);

  const choices: Choices = { controls: chosen, open };
  useHandover(anchor && `accessibility ${componentName} ${anchor}`, choices, previous => {
    setChosen(previous.controls);
    setOpen(previous.open);
  });

  // The component may have changed whenever this renders
  useLayoutEffect(read);

  // It also changes while it is used. This only listens: keys and focus are left to the component.
  useEffect(() => {
    const element = previewRef.current;
    if (!element) return;
    let timer: number;
    // A controlled input can still go back to its previous state after this event, without changing the DOM
    const readLater = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(read);
    };
    const observer = new MutationObserver(read);
    observer.observe(element, { attributes: true, characterData: true, childList: true, subtree: true });
    ["focusin", "focusout"].forEach(event => element.addEventListener(event, read));
    element.addEventListener("focusin", revealKeyboardFocus);
    ["input", "change"].forEach(event => element.addEventListener(event, readLater));
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      ["focusin", "focusout"].forEach(event => element.removeEventListener(event, read));
      element.removeEventListener("focusin", revealKeyboardFocus);
      ["input", "change"].forEach(event => element.removeEventListener(event, readLater));
    };
  }, [read, hasPreview]);

  const values: AccessibilityValues = { ...selected };
  visibleProperties.forEach(({ id }) => {
    const value = observations?.properties[id]?.value;
    if (value) values[id] = value;
  });
  const isShown = ({ when }: { when?: Record<string, string[]> }) => applies(when, values);

  const commands = (keyboard?.commands ?? []).filter(isShown);
  const notes = (keyboard?.notes ?? []).filter(isShown);
  const provided = responsibilities.filter(isShown);
  // Without an answer that applies, there is nothing to open a question for
  const answered = questions
    .map(question => ({ ...question, answer: question.answer.filter(isShown) }))
    .filter(({ answer }) => answer.length > 0);
  const hasSources = visibleProperties.some(({ source }) => source);
  const areAllObserved = visibleProperties.every(isObserved);
  const hintText = hint && (observations || !hasPreview) ? hint(values) : undefined;

  const report: AccessibilityReport | null =
    anchor && (observations || !hasPreview)
      ? {
          component: componentName,
          preview: hasPreview ? anchor : undefined,
          specification: {
            controls: visibleControls.map(({ id, options }) => ({
              id,
              options: options.map(option => option.id),
              selected: selected[id]
            })),
            properties: visibleProperties.map(property => ({
              id: property.id,
              by: property.source?.by,
              ...(isObserved(property)
                ? {
                    observes: property.observe.kind,
                    selector: "selector" in property.observe ? property.observe.selector : undefined,
                    expected: property.expected
                  }
                : { value: property.value })
            })),
            commands: commands.map(({ keys, action, basis }) => ({ keys, action, basis })),
            responsibilities: provided.map(reportStatement),
            questions: answered.map(({ id, question, answer }) => ({
              id,
              question,
              answer: answer.map(reportStatement)
            }))
          },
          observed: hasPreview ? observations : null
        }
      : null;

  const renderValue = (property: AccessibilityProperty) => {
    if (!isObserved(property)) return <RichText>{property.value}</RichText>;
    return observations && (observations.properties[property.id]?.value ?? "Not available");
  };

  const renderQuestions = (placement: AccessibilityQuestion["placement"]) => {
    const placed = answered.filter(question => (question.placement ?? "example") === placement);
    if (placed.length === 0) return null;
    return (
      <div className={styles.questions}>
        {placed.map(({ id, question, answer }) => (
          <details
            key={id}
            data-question={id}
            open={open.includes(id)}
            onToggle={event => {
              const isOpen = event.currentTarget.open;
              setOpen(current =>
                isOpen ? Array.from(new Set([...current, id])) : current.filter(item => item !== id)
              );
            }}
          >
            <summary>
              <RichText>{question}</RichText>
            </summary>
            <Statements items={answer} />
          </details>
        ))}
      </div>
    );
  };

  return (
    <div className={cx(structureStyles.structure, styles.accessibility)}>
      {introduction && (
        <p className={styles.introduction}>
          <RichText>{introduction}</RichText>
        </p>
      )}

      {(title || visibleControls.length > 0) && (
        <div className={cx(structureStyles.header, styles.header)}>
          {title && (
            <Title id={anchor && `${anchor}-title`} className={structureStyles.title}>
              {title}
            </Title>
          )}
          {visibleControls.map(({ id, name, options }) => (
            <div
              key={id}
              className={structureStyles.variants}
              role="group"
              aria-label={`${componentName} ${name}`}
              data-control={id}
            >
              {options.map(option => (
                <button
                  key={option.id}
                  type="button"
                  className={structureStyles.variant}
                  aria-pressed={option.id === selected[id]}
                  onClick={() => setChosen(current => ({ ...current, [id]: option.id }))}
                >
                  {option.name}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {hasPreview && (
        <div
          ref={previewRef}
          className={styles.preview}
          role="group"
          aria-label={`${componentName} example`}
          data-accessibility-preview={anchor}
        >
          <div className={styles.component}>{preview}</div>
        </div>
      )}
      {hintText && (
        <p className={cx(structureStyles.hint, styles.hint)} data-hint="">
          <RichText>{hintText}</RichText>
        </p>
      )}

      {visibleProperties.length > 0 &&
        (hasSources ? (
          <table className={styles.table}>
            <caption className={structureStyles.caption}>{componentName} accessibility properties</caption>
            <thead>
              <tr>
                <th scope="col">Property</th>
                <th scope="col">{areAllObserved ? "Current value" : "Value"}</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {visibleProperties.map(property => (
                <tr key={property.id} data-property={property.id} data-source={property.source?.by}>
                  <th scope="row">{property.name}</th>
                  <td className={styles.value}>{renderValue(property)}</td>
                  <td>{property.source && <RichText>{property.source.text}</RichText>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <dl className={styles.readout}>
            {visibleProperties.map(property => (
              <div key={property.id} data-property={property.id}>
                <dt>{property.name}</dt>
                <dd>{renderValue(property)}</dd>
              </div>
            ))}
          </dl>
        ))}

      {renderQuestions("example")}

      {provided.length > 0 && (
        <>
          <Title id={anchor && `${anchor}-responsibilities`} className={styles.title}>
            What you provide
          </Title>
          <ul className={styles.responsibilities}>
            {provided.map(({ text, basis }) => (
              <li key={text} data-basis={basis}>
                <RichText>{text}</RichText>
              </li>
            ))}
          </ul>
        </>
      )}

      {(commands.length > 0 || notes.length > 0) && (
        <>
          <Title id={anchor && `${anchor}-keyboard`} className={styles.title}>
            Keyboard
          </Title>
          {commands.length > 0 && (
            <table className={cx(styles.table, styles.keyboard)}>
              <caption className={structureStyles.caption}>{componentName} keyboard commands</caption>
              <thead>
                <tr>
                  <th scope="col">
                    <Hidden>Key</Hidden>
                  </th>
                  <th scope="col">
                    <Hidden>Action</Hidden>
                  </th>
                </tr>
              </thead>
              <tbody>
                {commands.map(({ keys, action, basis }) => (
                  // The action can follow the state of the component, so that its row stays while it changes
                  <tr key={keys.join()} data-command={keys.join(" ")} data-basis={basis}>
                    <th scope="row">
                      <Keys keys={keys} />
                    </th>
                    <td>
                      <RichText>{action}</RichText>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className={styles.notes}>
            <Statements items={notes} />
          </div>
        </>
      )}

      {renderQuestions("end")}

      {report && (
        <script type="application/json" data-accessibility-report="">
          {JSON.stringify(report)}
        </script>
      )}
    </div>
  );
};

export default Accessibility;
