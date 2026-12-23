import React, { useEffect, useRef, useState } from 'react';
import { ClipboardPaste, X } from 'lucide-react';
import { maxChars } from './input.js';

export default function PasteText({ initial, close, open }) {
  const dialog = useRef(null);
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    node.querySelector('textarea').focus();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} className="settings paste" aria-labelledby="paste-title"
    onCancel={close}>
    <div className="row">
      <ClipboardPaste /><h2 id="paste-title">Tekst plakken</h2>
      <span className="spacer" />
      <button className="icon" aria-label="Sluiten" onClick={close}><X /></button>
    </div>
    <p>Plak een verslag, XML of een bericht. Alleen de tekst wordt overgenomen.</p>
    <textarea aria-label="Documenttekst" value={value} onChange={e => setValue(e.target.value)}
      autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
      placeholder="Plak hier je tekst…" />
    {value.length > maxChars && <p role="alert">Splits de tekst in stukken van maximaal 600.000 tekens.</p>}
    <div className="row actions">
      <small>{value.length.toLocaleString('nl-BE')} tekens</small>
      <span className="spacer" />
      <button onClick={close}>Annuleren</button>
      <button className="primary" disabled={!value.trim() || value.length > maxChars}
        onClick={() => open(new File([value], '', { type: 'text/plain' }))}>Tekst openen</button>
    </div>
  </dialog>;
}
