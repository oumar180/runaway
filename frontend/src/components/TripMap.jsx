import { useMemo } from 'react';
import { PLACE_STATES, duration, plural } from '../lib/format.js';
import { FRAME, layoutMap, mapStops } from '../lib/map.js';
import { toneOf } from './Borne.jsx';
import { Icon } from './Icon.jsx';

function links(stop) {
  const text = encodeURIComponent(`${stop.name}, ${stop.city}`);
  if (!stop.place)
    return [
      ['OpenStreetMap', `https://www.openstreetmap.org/search?query=${text}`],
      ['Google Maps', `https://www.google.com/maps/search/?api=1&query=${text}`],
    ];
  const { lat, lon } = stop.place;
  return [
    ['OpenStreetMap', `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}`],
    ['Google Maps', `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`],
  ];
}

function Pin({ node, selected, onSelect }) {
  return (
    <g
      className={`pin pin-${node.state} tone-${toneOf(node.day)} ${selected ? 'pin-selected' : ''}`}
      transform={`translate(${node.x.toFixed(1)} ${node.y.toFixed(1)})`}
      onClick={() => onSelect(node.id)}
    >
      <circle r="22" className="pin-target" />
      <circle r="14.5" className="pin-dot" />
      <text textAnchor="middle" dominantBaseline="central">
        {node.number}
      </text>
    </g>
  );
}

// The programme next to it says the same thing in text: the drawing is hidden from screen readers.
export function TripMap({ days, selected, onSelect, canEdit, onLocate }) {
  const stops = useMemo(() => mapStops(days), [days]);
  return <MapOf stops={stops} {...{ selected, onSelect, canEdit, onLocate }} />;
}

export function MapOf({ stops, selected, onSelect, canEdit, onLocate }) {
  const { nodes, links: lines, anchors, scale } = useMemo(() => layoutMap(stops), [stops]);
  const current = stops.find(stop => stop.id === selected);
  const count = state => stops.filter(stop => stop.state === state).length;
  const osm = stops.some(stop => stop.place?.source === 'OpenStreetMap');
  const { width, height } = FRAME;

  if (!stops.length)
    return (
      <section className="map" aria-label="Carte du voyage">
        <p className="map-empty">Ajoutez une activité : elle apparaîtra ici, à sa place dans le voyage.</p>
      </section>
    );

  return (
    <section className="map" aria-label="Carte du voyage">
      <svg viewBox={`0 0 ${width} ${height}`} className="map-drawing" aria-hidden="true" focusable="false">
        <defs>
          <pattern id="map-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.2" className="map-grid-dot" />
          </pattern>
        </defs>
        <rect width={width} height={height} fill="url(#map-grid)" />
        {lines.map(({ id, from, to, kind, minutes }) => (
          <g key={id}>
            <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className={`map-line map-line-${kind}`} />
            {minutes && (
              <text x={(from.x + to.x) / 2} y={(from.y + to.y) / 2 - 7} textAnchor="middle" className="map-minutes">
                {duration(minutes)}
              </text>
            )}
          </g>
        ))}
        {nodes
          .filter(node => node.anchor)
          .map(node => (
            <line key={node.id} x1={node.anchor.x} y1={node.anchor.y} x2={node.x} y2={node.y} className="map-leader" />
          ))}
        {anchors.map(({ x, y }) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="4" className="map-anchor" />
        ))}
        {[...nodes]
          .sort((a, b) => (a.id === selected) - (b.id === selected))
          .map(node => (
            <Pin key={node.id} node={node} selected={node.id === selected} onSelect={onSelect} />
          ))}
        {scale && (
          <g transform={`translate(20 ${height - 20})`} className="map-scale">
            <path d={`M0 -7 V0 H${scale.pixels.toFixed(1)} V-7`} />
            <text x={scale.pixels + 8} y="1">
              {scale.km < 1 ? `${scale.km * 1000} m` : `${scale.km} km`}
            </text>
          </g>
        )}
        {scale && (
          <g transform={`translate(${width - 28} 34)`} className="map-north">
            <path d="M0 -14 L7 8 L0 3 L-7 8Z" />
            <text textAnchor="middle" y="23">
              N
            </text>
          </g>
        )}
      </svg>

      {current ? (
        <div className="map-detail">
          <p>
            <strong>
              {current.number}. {current.name}
            </strong>
            <span className={`state state-${current.state}`}>{PLACE_STATES[current.state].label}</span>
          </p>
          <p className="fine">
            {current.place
              ? `${current.place.label}. Source : ${current.place.source}, le ${new Date(current.place.fetched_at).toLocaleDateString('fr-FR')}.`
              : 'Placée selon l’ordre de visite : sa vraie position n’est pas connue.'}
          </p>
          <p className="map-links">
            {canEdit && (
              <button type="button" className="link-button" onClick={() => onLocate(current)}>
                {current.place ? 'Vérifier la position' : 'Situer'}
              </button>
            )}
            {links(current).map(([label, href]) => (
              <a key={label} href={href} target="_blank" rel="noopener noreferrer">
                {label} <Icon name="external" size={14} />
              </a>
            ))}
          </p>
        </div>
      ) : (
        <ul className="map-legend">
          {Object.entries(PLACE_STATES).map(([state, { label, hint }]) => (
            <li key={state} title={hint}>
              <span className={`legend-dot legend-${state}`} aria-hidden="true" />
              {plural(count(state), label.toLowerCase())}
            </li>
          ))}
        </ul>
      )}
      <p className="fine map-note">
        Positions indicatives, sans fond de carte : seuls les lieux confirmés ont été vérifiés par le groupe.
        {osm && (
          <>
            {' '}
            Données{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
              © les contributeurs d’OpenStreetMap
            </a>
            .
          </>
        )}
      </p>
    </section>
  );
}
