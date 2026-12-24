import { describe, expect, it } from 'vitest';
import { FRAME, layoutMap, mapStops } from './map.js';

const stop = (id, place = null, extra = {}) => ({ id, name: id, category: 'visite', place, travel: null, ...extra });
const at = (lat, lon, state = 'located') => ({ lat, lon, state });
const layout = stops => layoutMap(mapStops([{ number: 1, stops }]));
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const close = nodes => nodes.flatMap((a, i) => nodes.slice(i + 1).map(b => gap(a, b)));

describe('numbers', () => {
  it('follow the order of the visit across days, without the journeys', () => {
    const stops = mapStops([
      { number: 1, stops: [stop('train', null, { category: 'trajet' }), stop('a')] },
      { number: 2, stops: [stop('b')] },
    ]);
    expect(stops.map(({ id, number, day, state }) => [id, number, day, state])).toEqual([
      ['a', 1, 1, 'supposed'],
      ['b', 2, 2, 'supposed'],
    ]);
  });
});

describe('located stops are at scale', () => {
  it('keeps north up, east right and the real proportions', () => {
    // At 60° north, one degree of longitude is half as long as one degree of latitude.
    const { nodes, scale } = layout([
      stop('sw', at(59.95, 10)),
      stop('nw', at(60.05, 10)),
      stop('ne', at(60.05, 10.1)),
    ]);
    const [sw, nw, ne] = nodes;
    expect(nw.y).toBeLessThan(sw.y);
    expect(ne.x).toBeGreaterThan(nw.x);
    expect(gap(nw, ne) / gap(sw, nw)).toBeCloseTo(0.5, 2);
    // The scale bar tells the truth: 0.1° of latitude is 11.13 km.
    expect((gap(sw, nw) / scale.pixels) * scale.km).toBeCloseTo(11.13, 1);
  });

  it('never moves a located stop to make room for a supposed one', () => {
    const alone = layout([stop('a', at(43.4, -1.5)), stop('b', at(43.5, -1.4))]).nodes;
    const crowded = layout([
      stop('a', at(43.4, -1.5)),
      ...Array.from({ length: 6 }, (_, i) => stop(`s${i}`)),
      stop('b', at(43.5, -1.4)),
    ]).nodes;
    expect(gap(crowded[0], alone[0]) + gap(crowded.at(-1), alone[1])).toBeLessThan(0.001);
  });

  it('shows no distance when everything is at the same place', () => {
    const { nodes, anchors, scale } = layout([stop('a', at(43.4, -1.5)), stop('b', at(43.4, -1.5))]);
    expect(scale).toBeNull();
    expect(anchors).toHaveLength(1);
    expect(nodes.every(node => node.anchor)).toBe(true);
    expect(gap(...nodes)).toBeGreaterThan(30);
  });
});

describe('every number can be read', () => {
  it.each([
    ['nothing located', Array.from({ length: 14 }, (_, i) => stop(`s${i}`))],
    ['one located', [stop('a', at(43.4, -1.5)), ...Array.from({ length: 6 }, (_, i) => stop(`s${i}`))]],
    [
      'two located, many between',
      [stop('a', at(43.4, -1.5)), ...Array.from({ length: 8 }, (_, i) => stop(`s${i}`)), stop('b', at(43.5, -1.4))],
    ],
    ['a single stop', [stop('a')]],
  ])('%s', (_name, stops) => {
    const { nodes } = layout(stops);
    expect(nodes).toHaveLength(stops.length);
    expect(Math.min(99, ...close(nodes))).toBeGreaterThan(26);
    for (const { x, y } of nodes) {
      expect(x).toBeGreaterThan(14);
      expect(x).toBeLessThan(FRAME.width - 14);
      expect(y).toBeGreaterThan(14);
      expect(y).toBeLessThan(FRAME.height - 14);
    }
  });

  it('draws the same map twice', () => {
    const stops = [stop('a', at(43.4, -1.5)), stop('b'), stop('c'), stop('d', at(43.5, -1.4))];
    expect(layout(stops)).toEqual(layout(stops));
  });
});

describe('the line says what is known of the journey', () => {
  it('is dotted, then thin, then thick with its duration', () => {
    const { links } = layout([
      stop('a'),
      stop('b'),
      stop('c', null, { travel: { mode: 'velo', minutes: 20, confirmed: false } }),
      stop('d', null, { travel: { mode: 'velo', minutes: 20, confirmed: true } }),
    ]);
    expect(links.map(({ kind, minutes }) => [kind, minutes])).toEqual([
      ['unknown', null],
      ['chosen', null],
      ['confirmed', 20],
    ]);
  });
});
