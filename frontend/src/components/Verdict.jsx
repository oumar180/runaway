import { euros, plural } from '../lib/format.js';
import { Icon } from './Icon.jsx';

// The only place that puts a scenario into words. No verdict on an incomplete or doubtful budget, whatever the data says.
export function verdictOf(scenario) {
  const missing = scenario.missing_items || [];
  const doubts = scenario.to_review_items || [];
  if (scenario.exceeded && !doubts.length) return { tone: 'danger', icon: 'alert', text: 'Au-dessus du plafond' };
  if (!scenario.complete)
    return {
      tone: 'unknown',
      icon: 'info',
      text: `Impossible de conclure : ${plural(missing.length, 'poste inconnu', 'postes inconnus')}`,
    };
  if (doubts.length)
    return {
      tone: 'warn',
      icon: 'alert',
      text: `Impossible de conclure : ${plural(doubts.length, 'montant')} à revoir`,
    };
  if (scenario.within_budget === true) return { tone: 'ok', icon: 'check', text: 'Dans le plafond' };
  if (scenario.within_budget === false) return { tone: 'danger', icon: 'alert', text: 'Au-dessus du plafond' };
  return { tone: 'unknown', icon: 'info', text: 'Impossible de conclure' };
}

// Nothing known is not « 0 € »: an empty budget has no amount at all.
export function nothingKnown(scenario) {
  const posts = scenario.posts || [];
  return posts.length > 0 && posts.every(post => post.cents == null);
}

export function knownAmount(scenario, cents = scenario.known_total_cents) {
  if (nothingKnown(scenario)) return 'Rien de chiffré';
  return scenario.complete ? euros(cents) : `${euros(cents)} connus`;
}

export function Verdict({ scenario }) {
  const { tone, icon, text } = verdictOf(scenario);
  return (
    <p className={`status status-${tone}`}>
      <Icon name={icon} size={16} /> {text}
    </p>
  );
}
