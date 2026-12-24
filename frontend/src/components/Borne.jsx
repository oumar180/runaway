// The mark of the project: the painted kilometre stone of French roads, one per day.
export const TONES = 5;
export const toneOf = day => ((day - 1) % TONES) + 1;

export function Borne({ day, small = false }) {
  return (
    <span className={`borne tone-${toneOf(day)} ${small ? 'borne-small' : ''}`} aria-hidden="true">
      <span>J{day}</span>
    </span>
  );
}
