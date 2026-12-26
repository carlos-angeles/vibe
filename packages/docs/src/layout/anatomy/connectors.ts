export interface Bounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** A part whose marker shares a row with others. All coordinates are relative to the canvas. */
export interface Target {
  bounds: Bounds;
  /** Where the line leaves the marker, and where it ends next to the part */
  markerY: number;
  partY: number;
}

export interface Connector {
  markerX: number;
  /** SVG path from the marker to the part, made of vertical and horizontal lines only */
  path: string;
  partX: number;
  partY: number;
}

const MARKER_GAP = 8;
/** Keeps a line away from the corners of its part, and from parts it passes */
const EDGE_GAP = 4;
/** Least space between the lines of bent connectors */
const LINE_GAP = 6;
/** Trying every order doubles in cost with each marker, so longer rows keep the order of their parts */
const MAX_REORDERED = 8;
/** Far above any distance from a part's center, so these are only paid when nothing else fits */
const COVERS_PART = 100;
const BENT = 10000;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const center = ({ bounds }: Target) => (bounds.left + bounds.right) / 2;

/** Where a line may meet the part. Always holds a whole pixel, however narrow the part is. */
function anchorRange(target: Target) {
  const reach = Math.max((target.bounds.right - target.bounds.left) / 2 - EDGE_GAP, 0.5);
  return { min: center(target) - reach, max: center(target) + reach };
}

/** Parts that lie between this one and its marker, which a line should go around. */
function partsInTheWay({ bounds, markerY, partY }: Target, all: Bounds[]) {
  return all.filter(other => (markerY < partY ? other.bottom <= bounds.top : other.top >= bounds.bottom));
}

/**
 * Finds the cheapest marker positions, in whole pixels, that are at least `step` apart.
 * Works from right to left: `best` holds the cost of placing the markers not yet in `placed` at `x` or later.
 * Returns null when they do not fit.
 */
function findPositions(
  costs: ((x: number) => number)[],
  { min, max, step, keepOrder }: { min: number; max: number; step: number; keepOrder: boolean }
) {
  const columns = max - min + 1;
  const all = 2 ** costs.length - 1;
  const best: Record<number, Float64Array> = { [all]: new Float64Array(columns + 1) };
  const choice: Record<number, Int8Array> = {};
  const next = (column: number) => Math.min(column + step, columns);

  for (let placed = all - 1; placed >= 0; placed--) {
    // When keeping the order, the markers placed so far are always the first ones: 0, 1, 11, 111...
    if (keepOrder && (placed & (placed + 1)) !== 0) continue;
    const candidates = costs.map((_, i) => i).filter(i => !(placed & (1 << i)) && best[placed | (1 << i)]);
    best[placed] = new Float64Array(columns + 1).fill(Infinity);
    choice[placed] = new Int8Array(columns).fill(-1);
    for (let column = columns - 1; column >= 0; column--) {
      best[placed][column] = best[placed][column + 1];
      candidates.forEach(i => {
        const cost = costs[i](min + column) + best[placed | (1 << i)][next(column)];
        if (cost < best[placed][column]) {
          best[placed][column] = cost;
          choice[placed][column] = i;
        }
      });
    }
  }

  if (best[0][0] === Infinity) return null;
  const positions: number[] = [];
  for (let placed = 0, column = 0; placed !== all; ) {
    const i = choice[placed][column];
    if (i === -1) {
      column++;
    } else {
      positions[i] = min + column;
      placed |= 1 << i;
      column = next(column);
    }
  }
  return positions;
}

/**
 * Connects a row of markers to their parts with straight vertical lines, each as close to the center of its part as the
 * others allow. Lines bend only when the parts are too tightly packed for every marker to sit over its own.
 */
export function connectRow(targets: Target[], allBounds: Bounds[], markerSize: number, rowWidth: number): Connector[] {
  if (targets.length === 0) return [];
  // In the order of the parts, so that bent lines do not cross
  const row = [...targets].sort((a, b) => center(a) - center(b));
  const ranges = row.map(anchorRange);
  const min = Math.ceil(markerSize / 2);
  const max = Math.max(Math.floor(rowWidth - markerSize / 2), min);
  // Markers sit closer together when the row cannot hold them otherwise
  const step = Math.max(
    Math.min(Math.ceil(markerSize + MARKER_GAP), Math.floor((max - min) / Math.max(row.length - 1, 1))),
    1
  );

  const costs = (bentCost: number) =>
    row.map((target, i) => {
      const { bounds } = target;
      const obstacles = partsInTheWay(target, allBounds);
      return (x: number) => {
        const anchor = clamp(x, ranges[i].min, ranges[i].max);
        const covered = obstacles.filter(({ left, right }) => anchor > left - EDGE_GAP && anchor < right + EDGE_GAP);
        // Relative to the width, so that a wide part makes room for a narrow one
        const distance = Math.abs(x - center(target)) / Math.max(bounds.right - bounds.left, 1);
        return distance + covered.length * COVERS_PART + (anchor === x ? 0 : bentCost);
      };
    });

  const area = { min, max, step };
  const positions =
    (row.length <= MAX_REORDERED && findPositions(costs(Infinity), { ...area, keepOrder: false })) ||
    findPositions(costs(BENT), { ...area, keepOrder: true }) ||
    row.map((_, i) => min + i * step);

  const anchors = positions.map((x, i) => clamp(x, ranges[i].min, ranges[i].max));
  if (anchors.some((anchor, i) => anchor !== positions[i])) {
    // Lines next to a bent one may have to bend too, so that they end in the same order as they start
    for (let i = row.length - 2; i >= 0; i--) {
      anchors[i] = Math.max(Math.min(anchors[i], anchors[i + 1] - LINE_GAP), ranges[i].min);
    }
    for (let i = 1; i < row.length; i++) {
      anchors[i] = Math.min(Math.max(anchors[i], anchors[i - 1] + LINE_GAP), ranges[i].max);
    }
  }

  // Each bent line turns at its own height, before the nearest part. Going outwards, lines turn closer to the marker.
  const toRight = row.map((_, i) => i).filter(i => positions[i] > anchors[i]);
  const toLeft = row.map((_, i) => i).filter(i => positions[i] < anchors[i]);
  const { markerY } = row[0];
  const nearest = row.map(({ partY }) => partY).sort((a, b) => Math.abs(a - markerY) - Math.abs(b - markerY))[0];
  const turnY = (i: number) => {
    const side = positions[i] > anchors[i] ? toRight : [...toLeft].reverse();
    return markerY + ((nearest - markerY) * (side.indexOf(i) + 1)) / (side.length + 1);
  };

  const connectors = row.map((target, i) => {
    const bend = positions[i] === anchors[i] ? "" : `V ${turnY(i)} H ${anchors[i]} `;
    return {
      markerX: positions[i],
      path: `M ${positions[i]} ${markerY} ${bend}V ${target.partY}`,
      partX: anchors[i],
      partY: target.partY
    };
  });
  return targets.map(target => connectors[row.indexOf(target)]);
}
