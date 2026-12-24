import { dayCount, inputToCents } from './format.js';

// The brief of a trip, shared by the creation form and by « Modifier le voyage ».
export const EMPTY_BRIEF = {
  departure: 'paris',
  destination: '',
  start_date: '',
  end_date: '',
  travelers: '3',
  budget: '450',
  style: 'equilibre',
};

export function validateBrief(form) {
  const errors = {};
  const destination = form.destination.trim();
  if (destination.length < 2 || destination.length > 100)
    errors.destination = 'Indiquez une destination de 2 à 100 caractères.';
  if (!form.start_date) errors.start_date = 'Choisissez une date de départ.';
  if (!form.end_date) errors.end_date = 'Choisissez une date de retour.';
  const days = dayCount(form.start_date, form.end_date);
  if (form.start_date && form.end_date && (days < 1 || days > 14)) {
    errors.end_date =
      days < 1
        ? 'Le retour doit être le même jour ou après le départ.'
        : 'Le voyage dure au maximum 14 jours, dates incluses.';
  }
  const travelers = Number(form.travelers);
  if (!Number.isInteger(travelers) || travelers < 1 || travelers > 8) errors.travelers = 'Entre 1 et 8 voyageurs.';
  const cents = inputToCents(form.budget);
  if (cents == null || Number.isNaN(cents) || cents < 100 || cents > 1_000_000)
    errors.budget = 'Entre 1 € et 10 000 € par personne.';
  return errors;
}

export function briefToRequest(form) {
  return {
    departure: form.departure,
    destination: form.destination.trim(),
    start_date: form.start_date,
    end_date: form.end_date,
    travelers: Number(form.travelers),
    budget_cents: inputToCents(form.budget),
    style: form.style,
  };
}

// Names of server-side fields mapped to the inputs that show them.
export function fieldErrors(error) {
  return Object.fromEntries(
    Object.entries(error.fields || {}).map(([k, v]) => [k === 'budget_cents' ? 'budget' : k, v]),
  );
}
