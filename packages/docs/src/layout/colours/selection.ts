import { type ColourCondition, type ColourDimension } from "./Colours.types";

/** The selected option of each dimension, by dimension id */
export type Properties = Record<string, string>;

/** Whether a condition holds. It says nothing about dimensions that it leaves out. */
export const applies = (condition: ColourCondition = {}, properties: Properties) =>
  Object.entries(condition).every(([dimension, options]) => options.includes(properties[dimension]));

/** Whether the options selected so far can be completed to a supported combination */
function isPossible(dimensions: ColourDimension[], unsupported: ColourCondition[], properties: Properties): boolean {
  const next = dimensions.find(({ id }) => !(id in properties));
  if (!next) return !unsupported.some(condition => applies(condition, properties));
  return next.options.some(({ id }) => isPossible(dimensions, unsupported, { ...properties, [next.id]: id }));
}

/**
 * Turns what was chosen into a supported combination. Dimensions keep their choice in the order they are given, and
 * later ones fall back to their first option that is supported with it. Also returns the options that are.
 */
export function resolveSelection(dimensions: ColourDimension[], unsupported: ColourCondition[], chosen: Properties) {
  const properties: Properties = {};
  const supported: Record<string, string[]> = {};
  dimensions.forEach(({ id, options }) => {
    const ids = options.map(option => option.id);
    supported[id] = ids.filter(option => isPossible(dimensions, unsupported, { ...properties, [id]: option }));
    properties[id] = supported[id].includes(chosen[id]) ? chosen[id] : supported[id][0] ?? ids[0];
  });
  return { properties, supported };
}
