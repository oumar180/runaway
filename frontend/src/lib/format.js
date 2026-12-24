export const DEPARTURES = { paris: 'Paris', toulouse: 'Toulouse' };

export const STYLES = {
  equilibre: { label: 'Un peu de tout', hint: 'Villages, nature et terrasses' },
  nature: { label: 'Grands espaces', hint: 'Sentiers, sommets, ciel ouvert' },
  culture: { label: 'Ville et culture', hint: 'Ruelles, musées, marchés' },
  plage: { label: 'Au bord de l’eau', hint: 'Baignades, criques, sable' },
};

export const CATEGORIES = {
  visite: 'Visite',
  activite: 'Activité',
  temps_libre: 'Temps libre',
  repas: 'Repas',
  trajet: 'Trajet',
};

export const MOMENTS = [
  ['matin', 'Matin'],
  ['midi', 'Midi'],
  ['apres_midi', 'Après-midi'],
  ['soir', 'Soir'],
];

export const MOMENT_LABELS = Object.fromEntries(MOMENTS);

export const TRAVEL_MODES = {
  a_pied: 'À pied',
  velo: 'À vélo',
  transports: 'En transports',
  train: 'En train',
  voiture: 'En voiture',
  autre: 'Autrement',
};

export const UNITS = { stay: 'pour le séjour', night: 'par nuit', day: 'par jour' };

export const PLACE_STATES = {
  supposed: { label: 'Supposé', hint: 'Un nom, sans position vérifiée' },
  located: { label: 'Localisé', hint: 'Une position trouvée, à confirmer' },
  confirmed: { label: 'Confirmé', hint: 'Une position validée par le groupe' },
};

const euroFormats = {
  0: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }),
  2: new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }),
};

export function euros(cents) {
  if (cents == null) return 'inconnu';
  return euroFormats[cents % 100 === 0 ? 0 : 2].format(cents / 100);
}

export function centsToInput(cents) {
  if (cents == null) return '';
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2).replace('.', ',');
}

// '' means unknown (null); '0' is an explicit zero; anything else unparsable is NaN.
export function inputToCents(value) {
  const text = String(value).replace(/\s/g, '').replace(',', '.');
  if (text === '') return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return Number.NaN;
  return Math.round(Number(text) * 100);
}

function utcDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const fullFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const shortFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

export function dateRange(start, end) {
  if (!start || !end) return '';
  if (start === end) return fullFormat.format(utcDate(start));
  return `${shortFormat.format(utcDate(start))} → ${fullFormat.format(utcDate(end))}`;
}

export function dayDate(start, number) {
  const date = utcDate(start);
  date.setUTCDate(date.getUTCDate() + number - 1);
  return dayFormat.format(date);
}

export function dayCount(start, end) {
  if (!start || !end) return null;
  return Math.round((utcDate(end) - utcDate(start)) / 86_400_000) + 1;
}

export function plural(count, word, many = `${word}s`) {
  return `${count} ${count > 1 ? many : word}`;
}

export function duration(minutes) {
  if (minutes == null) return '';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`;
}

const momentFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

export function dateTime(iso) {
  // SQLite returns UTC dates without saying so.
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? '' : momentFormat.format(date);
}

// Both ways of writing the dates of a trip share this: « 14 au 16 mai 2027 ».
export function shortRange(start, end) {
  if (!start || !end) return '';
  if (start === end) return fullFormat.format(utcDate(start));
  if (start.slice(0, 7) === end.slice(0, 7))
    return `${utcDate(start).getUTCDate()} au ${fullFormat.format(utcDate(end))}`;
  return `${shortFormat.format(utcDate(start))} au ${fullFormat.format(utcDate(end))}`;
}
