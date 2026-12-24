import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';

// A short list of actions behind one button. Plain buttons in a list: Tab moves through them, Escape closes.
export function Menu({ label, items, disabled }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const opener = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return undefined;
    const outside = event => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  return (
    <div
      className="menu"
      ref={root}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        opener.current?.focus();
      }}
      onBlur={event => {
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        ref={opener}
        className="icon-button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-disabled={disabled}
        onClick={() => !disabled && setOpen(!open)}
      >
        <Icon name="more" />
      </button>
      {open && (
        <ul className="menu-list" id={id}>
          {items.filter(Boolean).map(({ icon, text, onSelect, danger }) => (
            <li key={text}>
              <button
                type="button"
                className={danger ? 'menu-danger' : ''}
                onClick={() => {
                  setOpen(false);
                  // Back on the opener first: an action that opens a dialog returns the focus there.
                  opener.current?.focus();
                  onSelect();
                }}
              >
                <Icon name={icon} size={18} /> {text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
