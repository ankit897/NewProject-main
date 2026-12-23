import { expect, it } from 'vitest';
import { base64Bytes, designAssumptions, forecast, GB, KiB, launchDecision, lessonEvidence, MB, meters } from './budget';

const projection = forecast();

it('stores about 5.95 MB at the average photo size and under 8 MB at the cap', () => {
  // 24 × (240 KiB base64 + 2 KiB) = 5,947,392 bytes.
  expect(base64Bytes(180 * KiB)).toBe(240 * KiB);
  expect(projection.databaseStoredBytes.average).toBe(24 * 242 * KiB);
  expect(projection.databaseStoredBytes.average / MB).toBeCloseTo(5.95, 2);
  expect(projection.databaseStoredBytes.atPhotoCap).toBeLessThan(8 * MB);
});

it('downloads about 1.11 GB a month at the average size and under 1.5 GB at the cap', () => {
  // (500 × 7 + 100) × 240 KiB ≈ 0.885 GB of photos, plus 25 %.
  expect(projection.databaseDownloadBytes.photosOnlyAverage / GB).toBeCloseTo(0.885, 3);
  expect(projection.databaseDownloadBytes.average / GB).toBeCloseTo(1.11, 2);
  expect(projection.databaseDownloadBytes.atPhotoCap).toBeLessThan(1.5 * GB);
  // Ten maximum-size uploads are inbound bytes, kept apart from the download meter.
  expect(projection.databaseUploadBytesAtCap / MB).toBeCloseTo(3.28, 2);
});

it('adds the festival poster and still fits: under 8.3 MB stored and 1.7 GB downloaded at the cap', () => {
  expect(projection.campaignStoredBytesAtCap).toBe(322 * KiB);
  expect(projection.databaseStoredBytes.atPhotoCap + projection.campaignStoredBytesAtCap).toBeLessThan(8.3 * MB);
  expect(projection.campaignDownloadBytesAtCap / GB).toBeCloseTo(0.205, 3);
  expect(projection.databaseDownloadBytes.atPhotoCap + projection.campaignDownloadBytesAtCap).toBeLessThan(1.7 * GB);
});

it('keeps Hosting within 20 MB stored, 265 MB a month and 31 MB on the peak day', () => {
  expect(projection.hostingStoredBytes).toBeLessThanOrEqual(20 * MB);
  expect(projection.hostingTransferBytesPerMonth).toBe(265 * MB);
  expect(projection.hostingTransferBytesPeakDay).toBe(31 * MB);
});

it('compares every design meter, both Hosting transfer figures included, with its limit-outcome', () => {
  const all = meters(projection);
  expect(all.map(meter => meter.name)).toEqual([
    'Realtime Database storage (at the photo cap, with the campaign poster)',
    'Realtime Database downloads (at the photo cap, with the campaign poster)',
    'Realtime Database simultaneous connections',
    'Realtime Database single string size',
    'Hosting storage',
    'Hosting transfer (guide figure)',
    'Hosting transfer (pricing-table figure)',
    'Authentication new accounts',
    'Authentication password-reset emails',
  ]);
  for (const meter of all) {
    expect(meter.projected, meter.name).toBeLessThanOrEqual(meter.limit);
    expect(meter.atLimit.length, `${meter.name}: outcome at the limit`).toBeGreaterThan(20);
    expect(meter.source).toMatch(/^https:\/\/firebase\.google\.com\//);
  }
  expect(designAssumptions.bags).toBe(24);
});

it('stays BLOCKED without launch evidence even though the arithmetic passes', () => {
  const decision = launchDecision(lessonEvidence);
  expect(decision.status).toBe('BLOCKED');
  if (decision.status !== 'BLOCKED') return;
  expect(decision.reasons.every(reason => reason.startsWith('Missing evidence'))).toBe(true);
  expect(decision.reasons).toHaveLength(9);
  // One missing item is enough to block.
  const almost = launchDecision({
    checkedOn: '2026-12-19', ownerRegion: 'IN', commercialUseConfirmed: true, sparkPlanConfirmed: true,
    noLinkedBillingAccount: true, cutoffsAndResetsConfirmed: true, hostingTransferFigureReconciled: false,
    actualReleaseAndUsageCompared: true, billingAuthorityWithOwner: true,
  });
  expect(almost.status).toBe('BLOCKED');
  // A forecast over a limit blocks even with every piece of evidence.
  const crowded = forecast({ ...designAssumptions, visitsPerMonth: 50_000 });
  const complete = { checkedOn: 'x', ownerRegion: 'x', commercialUseConfirmed: true, sparkPlanConfirmed: true, noLinkedBillingAccount: true,
    cutoffsAndResetsConfirmed: true, hostingTransferFigureReconciled: true, actualReleaseAndUsageCompared: true, billingAuthorityWithOwner: true };
  expect(launchDecision(complete, crowded).status).toBe('BLOCKED');
  expect(launchDecision(complete).status).toBe('EVIDENCE COMPLETE');
});
