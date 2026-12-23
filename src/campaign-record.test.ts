import { expect, it } from 'vitest';
import { checkCampaignMessage, checkCampaignTitle, validateCampaignDetails } from './campaign-record';

it('stores a trimmed title and an optional trimmed message', () => {
  expect(validateCampaignDetails({ title: '  Diwali edit ' })).toEqual({ ok: true, value: { title: 'Diwali edit' } });
  expect(validateCampaignDetails({ title: 'Eid edit', message: ' Fresh bags all week. ' }))
    .toEqual({ ok: true, value: { title: 'Eid edit', message: 'Fresh bags all week.' } });
});

it('refuses empty, too long, priced or extra fields', () => {
  for (const input of [{ title: '' }, { title: 'x'.repeat(61) }, { title: 'Sale ₹999' }, { title: 'Sale', message: 'Only Rs 500' },
    { title: 'Sale', message: 'x'.repeat(141) }, { title: 'Sale', price: 1 }, null, ['Sale']]) {
    expect(validateCampaignDetails(input).ok, JSON.stringify(input)).toBe(false);
  }
  expect(checkCampaignTitle('Festive 20% week').ok).toBe(true);
  expect(checkCampaignMessage('   ').ok).toBe(false);
});
