import { useState } from 'react';
import { maxNameLength, maxTypeLength, photoPriceTagReminder } from '../src/listing-record';

export function LocalOwnerForm() {
  const [result, setResult] = useState('');
  return (
    <form className="owner-form liquid-surface" aria-labelledby="practice-title" aria-describedby="practice-note"
      onChange={() => setResult('')}
      onInvalid={() => setResult('Choose a bag photo and enter a short name.')}
      onSubmit={event => {
        event.preventDefault();
        setResult('Practice form checked. Nothing was saved or uploaded.');
      }}>
      <div className="owner-form-heading" data-motion-target="repeated">
        <p className="section-kicker">Local-only exercise</p>
        <h2 id="practice-title">Practice owner form</h2>
        <p id="practice-note">Try the fields with an approved practice photo. Nothing is uploaded, saved or published.</p>
      </div>
      <label data-motion-target="repeated">Bag photo (required)
        <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required
          aria-describedby="photo-price-note" />
      </label>
      {/* A record validator cannot read a price printed inside a photograph. */}
      <p id="photo-price-note">{photoPriceTagReminder}</p>
      <label data-motion-target="repeated">Short name (required)
        <input name="name" type="text" maxLength={maxNameLength} pattern={'.*\\S.*'} required />
      </label>
      <label data-motion-target="repeated">Bag type (optional)
        <input name="type" type="text" maxLength={maxTypeLength} />
      </label>
      <div className="owner-actions" data-motion-target="repeated">
        <button type="submit">Check practice form</button>
        <p className="form-result" role="status" aria-live="polite" aria-atomic="true">{result}</p>
      </div>
    </form>
  );
}
