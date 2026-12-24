// Layout of the hand-drawn map. No street, no background: only what is known about each stop.
// A located stop is placed at scale. A supposed one is placed by its order, between its neighbours.
export const FRAME = { width: 480, height: 440, padding: 62 };
const GAP = 34;
const KM_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const EARTH_KM_PER_DEGREE = 111.32;

// A journey is the line between two stops, not a stop.
export function mapStops(days) {
  let number = 0;
  return days.flatMap(day =>
    day.stops
      .filter(stop => stop.category !== 'trajet')
      .map(stop => {
        number += 1;
        return { ...stop, day: day.number, number, state: stop.place?.state || 'supposed' };
      }),
  );
}

function project(stops) {
  const known = stops.filter(stop => stop.place);
  const { width, height, padding } = FRAME;
  const middle = { x: width / 2, y: height / 2 };
  if (!known.length) return { positions: new Map(), kmPerPixel: null };
  const lat = known.reduce((sum, stop) => sum + stop.place.lat, 0) / known.length;
  const shrink = Math.cos((lat * Math.PI) / 180);
  const flat = known.map(stop => ({
    id: stop.id,
    x: stop.place.lon * shrink * EARTH_KM_PER_DEGREE,
    y: -stop.place.lat * EARTH_KM_PER_DEGREE,
  }));
  const xs = flat.map(p => p.x);
  const ys = flat.map(p => p.y);
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [w, h] = [right - left, bottom - top];
  // Everything at the same place (within 50 m): there is no distance to draw.
  if (Math.max(w, h) < 0.05) return { positions: new Map(flat.map(p => [p.id, { ...middle }])), kmPerPixel: null };
  const scale = Math.min((width - 2 * padding) / (w || 1e-9), (height - 2 * padding) / (h || 1e-9));
  return {
    positions: new Map(
      flat.map(p => [
        p.id,
        { x: middle.x + (p.x - (left + right) / 2) * scale, y: middle.y + (p.y - (top + bottom) / 2) * scale },
      ]),
    ),
    kmPerPixel: 1 / scale,
  };
}

// Like a metro line: rows read left to right, then right to left.
function serpentine(count) {
  const { width, height, padding } = FRAME;
  const perRow = count <= 4 ? count : Math.min(5, Math.ceil(count / Math.ceil(count / 5)));
  const rows = Math.ceil(count / perRow);
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / perRow);
    const rank = row % 2 ? perRow - 1 - (i % perRow) : i % perRow;
    return {
      x: perRow === 1 ? width / 2 : padding + (rank * (width - 2 * padding)) / (perRow - 1),
      y: (rows === 1 ? height / 2 : padding + (row * (height - 2 * padding)) / (rows - 1)) + (rank % 2 ? 22 : -22),
    };
  });
}

function inside({ x, y }) {
  const { width, height } = FRAME;
  return { x: Math.min(width - 28, Math.max(28, x)), y: Math.min(height - 46, Math.max(28, y)) };
}

export function layoutMap(stops) {
  const { positions, kmPerPixel } = project(stops);
  let nodes;
  if (!positions.size) {
    const path = serpentine(stops.length);
    nodes = stops.map((stop, i) => ({ ...stop, ...path[i] }));
  } else {
    nodes = stops.map((stop, i) => {
      if (positions.has(stop.id)) return { ...stop, ...positions.get(stop.id), fixed: true };
      let before = i - 1;
      let after = i + 1;
      while (before >= 0 && !positions.has(stops[before].id)) before -= 1;
      while (after < stops.length && !positions.has(stops[after].id)) after += 1;
      const a = positions.get(stops[before]?.id) || positions.get(stops[after]?.id);
      const b = positions.get(stops[after]?.id) || a;
      const side = i % 2 ? 1 : -1;
      const share = before >= 0 && after < stops.length ? (i - before) / (after - before) : 0;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 2 * GAP) {
        const turn = i * 2.4;
        return { ...stop, x: a.x + Math.cos(turn) * 78, y: a.y + Math.sin(turn) * 78 };
      }
      return {
        ...stop,
        x: a.x + (b.x - a.x) * share + ((a.y - b.y) / length) * 34 * side,
        y: a.y + (b.y - a.y) * share + ((b.x - a.x) / length) * 34 * side,
      };
    });
  }

  // Several stops at the same real place: fanned around it, tied to the true point.
  const anchors = [];
  const taken = new Map();
  for (const node of nodes.filter(n => n.fixed)) {
    const key = `${Math.round(node.x / 14)}:${Math.round(node.y / 14)}`;
    taken.set(key, [...(taken.get(key) || []), node]);
  }
  for (const group of taken.values()) {
    if (group.length < 2) continue;
    const { x, y } = group[0];
    anchors.push({ x, y });
    const radius = Math.max(26, (group.length * GAP) / (2 * Math.PI));
    group.forEach((node, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / group.length;
      Object.assign(node, { anchor: { x, y }, x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius });
    });
  }

  // Supposed stops step aside, so that every number can be read. Located ones do not move.
  for (let round = 0; round < 60; round += 1) {
    let moved = false;
    nodes.forEach((node, i) => {
      if (node.fixed) return;
      nodes.forEach((other, j) => {
        if (i === j) return;
        const dx = node.x - other.x || (i - j) * 0.7;
        const dy = node.y - other.y || 0.9;
        const distance = Math.hypot(dx, dy);
        if (distance >= GAP) return;
        const push = (GAP - distance) / 2 + 0.5;
        Object.assign(node, inside({ x: node.x + (dx / distance) * push, y: node.y + (dy / distance) * push }));
        moved = true;
      });
    });
    if (!moved) break;
  }

  const links = nodes.slice(1).map((node, i) => ({
    id: node.id,
    from: nodes[i],
    to: node,
    // Dotted while nobody knows how to get there, thick once the journey is confirmed.
    kind: node.travel?.confirmed ? 'confirmed' : node.travel?.mode ? 'chosen' : 'unknown',
    minutes: node.travel?.confirmed ? node.travel.minutes : null,
  }));

  let scale = null;
  if (kmPerPixel) {
    const km = KM_STEPS.filter(step => step / kmPerPixel <= 130).pop();
    if (km) scale = { km, pixels: km / kmPerPixel };
  }
  return { nodes, links, anchors, scale };
}
