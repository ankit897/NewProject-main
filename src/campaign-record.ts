/**
 * The festival campaign (Requirement 8.12): one optional poster with a short title and
 * message that the owner can put at the top of the Gallery and take down again.
 *
 * | Location            | Shape                                                         |
 * | ------------------- | ------------------------------------------------------------- |
 * | `/campaign/details` | `title` (trimmed, 1–60), optional `message` (trimmed, 1–140)    |
 * | `/campaign/poster`  | one prepared display JPEG, the same shape as `/photos/{id}`     |
 * | `/campaign/live`    | exactly `true` while shown; absent while taken down             |
 *
 * It follows the bag rules: details and poster are public only while `live` is `true`,
 * taking it down removes only the marker, and no text may state a price. A discount
 * printed on the poster itself cannot be checked, so the owner sees a reminder.
 * `database.rules.json` enforces the same shapes. Nothing here contacts a service.
 */
import { containsPriceAmount, type PhotoRecord, type RecordCheck } from './listing-record';

export const campaignDetailKeys = ['title', 'message'] as const;
export const maxCampaignTitleLength = 60;
export const maxCampaignMessageLength = 140;

export interface CampaignDetails {
  readonly title: string;
  readonly message?: string;
}

export interface Campaign {
  readonly details: CampaignDetails;
  readonly poster: PhotoRecord;
}

export const posterPriceReminder =
  'Keep prices off the poster. Visitors still ask for prices by DM.';

const rejected = (problem: string): RecordCheck<never> => ({ ok: false, problem });

export function checkCampaignTitle(value: unknown): RecordCheck<string> {
  if (typeof value !== 'string' || value.trim() === '') return rejected('Enter a short campaign title.');
  const title = value.trim();
  if (title.length > maxCampaignTitleLength) return rejected(`Shorten the title to ${maxCampaignTitleLength} characters or fewer.`);
  if (containsPriceAmount(title)) return rejected('Leave prices out of the campaign title. Visitors ask for prices by DM.');
  return { ok: true, value: title };
}

export function checkCampaignMessage(value: unknown): RecordCheck<string> {
  if (typeof value !== 'string' || value.trim() === '') return rejected('Leave the message out instead of saving an empty one.');
  const message = value.trim();
  if (message.length > maxCampaignMessageLength) return rejected(`Shorten the message to ${maxCampaignMessageLength} characters or fewer.`);
  if (containsPriceAmount(message)) return rejected('Leave prices out of the campaign message. Visitors ask for prices by DM.');
  return { ok: true, value: message };
}

/** Checks and normalizes `/campaign/details`. Only `title` and `message` are allowed. */
export function validateCampaignDetails(input: unknown): RecordCheck<CampaignDetails> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return rejected('Campaign details hold a short title and an optional message.');
  }
  const record = input as Record<string, unknown>;
  const extra = Object.keys(record).find(key => !(campaignDetailKeys as readonly string[]).includes(key));
  if (extra !== undefined) return rejected(`Campaign details store only ${campaignDetailKeys.join(', ')}. Remove “${extra}”.`);
  const title = checkCampaignTitle(record.title);
  if (!title.ok) return title;
  if (record.message === undefined) return { ok: true, value: Object.freeze({ title: title.value }) };
  const message = checkCampaignMessage(record.message);
  if (!message.ok) return message;
  return { ok: true, value: Object.freeze({ title: title.value, message: message.value }) };
}
