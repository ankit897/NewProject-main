/**
 * Class 6, task 8.1: the design's zero-cost budget as a local, checkable fixture.
 *
 * This is arithmetic for the lesson, not a billing monitor or a deployment switch. It
 * compares the illustrative month in design.md with each Spark meter the design names,
 * records what happens at each limit, and keeps the launch BLOCKED until every piece of
 * human evidence is present. Passing arithmetic alone never unblocks a launch.
 *
 * Units: provider meters are decimal (1 MB = 10^6 bytes, 1 GB = 10^9 bytes); image sizes
 * are binary (1 KiB = 1024 bytes).
 */
export const KiB = 1024;
export const MB = 1_000_000;
export const GB = 1_000_000_000;

/** The design's stated assumptions. Hidden bags count: they still occupy storage. */
export interface UsageAssumptions {
  readonly bags: number;
  readonly averagePhotoBytes: number;
  readonly maxPhotoBytes: number;
  readonly metadataBytesPerBag: number;
  readonly visitsPerMonth: number;
  readonly peakDayVisits: number;
  readonly photosPerVisit: number;
  readonly extraPhotoReadsPerMonth: number;
  readonly ownerChangesPerMonth: number;
  readonly ownerSessionsOnPeakDay: number;
  readonly photoUploadsPerMonth: number;
  /** Records, protocol, console and retries on top of photo downloads. */
  readonly downloadOverhead: number;
  readonly staticBytesPerVisitOrChange: number;
  readonly retainedReleases: number;
  readonly releaseBytes: number;
  /** The festival poster (Requirement 8.12): at most one stored, read once per Gallery visit while live. */
  readonly campaignPosters: number;
  readonly campaignReadsPerVisit: number;
}

export const designAssumptions: UsageAssumptions = Object.freeze({
  bags: 24,
  averagePhotoBytes: 180 * KiB,
  maxPhotoBytes: 240 * KiB,
  metadataBytesPerBag: 2 * KiB,
  visitsPerMonth: 500,
  peakDayVisits: 60,
  photosPerVisit: 6 + 1, // six gallery photos and one fresh detail
  extraPhotoReadsPerMonth: 100,
  ownerChangesPerMonth: 30,
  ownerSessionsOnPeakDay: 2,
  photoUploadsPerMonth: 10,
  downloadOverhead: 0.25,
  staticBytesPerVisitOrChange: 0.5 * MB,
  retainedReleases: 10,
  releaseBytes: 2 * MB,
  campaignPosters: 1,
  campaignReadsPerVisit: 1,
});

/** Base64 stores every 3 bytes as 4 characters. */
export function base64Bytes(bytes: number): number {
  return Math.ceil(bytes / 3) * 4;
}

export interface UsageForecast {
  /** Realtime Database bytes stored, at the average and at the maximum photo size. */
  readonly databaseStoredBytes: { readonly average: number; readonly atPhotoCap: number };
  /** Realtime Database bytes downloaded per month, with the overhead allowance. */
  readonly databaseDownloadBytes: { readonly average: number; readonly atPhotoCap: number; readonly photosOnlyAverage: number };
  /** Bytes the owner sends to the database per month (inbound, not a download meter). */
  readonly databaseUploadBytesAtCap: number;
  /** The live campaign poster on top of the bags, at the photo cap. Hidden or live, it is stored. */
  readonly campaignStoredBytesAtCap: number;
  readonly campaignDownloadBytesAtCap: number;
  readonly largestStringBytes: number;
  readonly realtimeConnections: number;
  readonly hostingStoredBytes: number;
  readonly hostingTransferBytesPerMonth: number;
  readonly hostingTransferBytesPeakDay: number;
  readonly authAccounts: number;
  readonly passwordResetEmailsOnRecoveryDay: number;
}

export function forecast(usage: UsageAssumptions = designAssumptions): UsageForecast {
  const storedPerBag = (photo: number) => base64Bytes(photo) + usage.metadataBytesPerBag;
  const photoReads = usage.visitsPerMonth * usage.photosPerVisit + usage.extraPhotoReadsPerMonth;
  const downloads = (photo: number) => photoReads * base64Bytes(photo) * (1 + usage.downloadOverhead);
  return {
    databaseStoredBytes: { average: usage.bags * storedPerBag(usage.averagePhotoBytes), atPhotoCap: usage.bags * storedPerBag(usage.maxPhotoBytes) },
    databaseDownloadBytes: {
      photosOnlyAverage: photoReads * base64Bytes(usage.averagePhotoBytes),
      average: downloads(usage.averagePhotoBytes),
      atPhotoCap: downloads(usage.maxPhotoBytes),
    },
    databaseUploadBytesAtCap: usage.photoUploadsPerMonth * base64Bytes(usage.maxPhotoBytes),
    campaignStoredBytesAtCap: usage.campaignPosters * storedPerBag(usage.maxPhotoBytes),
    campaignDownloadBytesAtCap: usage.visitsPerMonth * usage.campaignReadsPerVisit * base64Bytes(usage.maxPhotoBytes) * (1 + usage.downloadOverhead),
    largestStringBytes: base64Bytes(usage.maxPhotoBytes),
    // The owner's tab and the console. Visitor REST reads are short and not realtime.
    realtimeConnections: 2,
    hostingStoredBytes: usage.retainedReleases * usage.releaseBytes,
    hostingTransferBytesPerMonth: (usage.visitsPerMonth + usage.ownerChangesPerMonth) * usage.staticBytesPerVisitOrChange,
    hostingTransferBytesPeakDay: (usage.peakDayVisits + usage.ownerSessionsOnPeakDay) * usage.staticBytesPerVisitOrChange,
    authAccounts: 1,
    passwordResetEmailsOnRecoveryDay: 1,
  };
}

/** One Spark meter from the design, its official source and what happens at the limit. */
export interface Meter {
  readonly name: string;
  readonly limit: number;
  readonly unit: 'bytes' | 'bytes/month' | 'bytes/day' | 'connections' | 'accounts/hour/IP' | 'emails/day';
  readonly projected: number;
  readonly source: string;
  readonly atLimit: string;
}

export function meters(projection: UsageForecast = forecast()): Meter[] {
  return [
    {
      name: 'Realtime Database storage (at the photo cap, with the campaign poster)',
      limit: 1 * GB,
      unit: 'bytes',
      projected: projection.databaseStoredBytes.atPhotoCap + projection.campaignStoredBytesAtCap,
      source: 'https://firebase.google.com/docs/database/usage/billing',
      atLimit: 'The database can be shut off. Storage does not shrink at the monthly reset: remove stored bytes first. Hidden photos still count.',
    },
    {
      name: 'Realtime Database downloads (at the photo cap, with the campaign poster)',
      limit: 10 * GB,
      unit: 'bytes/month',
      projected: projection.databaseDownloadBytes.atPhotoCap + projection.campaignDownloadBytesAtCap,
      source: 'https://firebase.google.com/docs/database/usage/billing',
      atLimit: 'The database can be shut off until the next billing cycle, when the download allowance resets. No paid overage on Spark.',
    },
    {
      name: 'Realtime Database simultaneous connections',
      limit: 100,
      unit: 'connections',
      projected: projection.realtimeConnections,
      source: 'https://firebase.google.com/docs/database/usage/limits',
      atLimit: 'Extra realtime connections are refused until one closes; existing ones continue.',
    },
    {
      name: 'Realtime Database single string size',
      limit: 10 * MB,
      unit: 'bytes',
      projected: projection.largestStringBytes,
      source: 'https://firebase.google.com/docs/database/usage/limits',
      atLimit: 'A larger write is rejected. There is no automatic larger instance.',
    },
    {
      name: 'Hosting storage',
      limit: 10 * GB,
      unit: 'bytes',
      projected: projection.hostingStoredBytes,
      source: 'https://firebase.google.com/docs/hosting/usage-quotas-pricing',
      atLimit: 'New releases cannot deploy until space is freed by removing old releases.',
    },
    {
      name: 'Hosting transfer (guide figure)',
      limit: 10 * GB,
      unit: 'bytes/month',
      projected: projection.hostingTransferBytesPerMonth,
      source: 'https://firebase.google.com/docs/hosting/usage-quotas-pricing',
      atLimit: 'A short grace period, then the site is disabled until next month. Confirm the operative cutoff and reset for the project.',
    },
    {
      name: 'Hosting transfer (pricing-table figure)',
      limit: 360 * MB,
      unit: 'bytes/day',
      projected: projection.hostingTransferBytesPeakDay,
      source: 'https://firebase.google.com/pricing',
      atLimit: 'Enforcement of the daily figure is not assumed. Budget under it and confirm the cutoff and reset before launch.',
    },
    {
      name: 'Authentication new accounts',
      limit: 100,
      unit: 'accounts/hour/IP',
      projected: projection.authAccounts,
      source: 'https://firebase.google.com/docs/auth/limits',
      atLimit: 'Requests over the rate are limited or refused; wait before retrying. No paid fallback.',
    },
    {
      name: 'Authentication password-reset emails',
      limit: 150,
      unit: 'emails/day',
      projected: projection.passwordResetEmailsOnRecoveryDay,
      source: 'https://firebase.google.com/docs/auth/limits',
      atLimit: 'Further emails are refused until the next day. No SMS or paid recovery fallback.',
    },
  ];
}

/** Human evidence the owner and learner must record. Arithmetic cannot supply any of it. */
export interface LaunchEvidence {
  readonly checkedOn?: string;
  readonly ownerRegion?: string;
  readonly commercialUseConfirmed?: boolean;
  readonly sparkPlanConfirmed?: boolean;
  readonly noLinkedBillingAccount?: boolean;
  readonly cutoffsAndResetsConfirmed?: boolean;
  readonly hostingTransferFigureReconciled?: boolean;
  readonly actualReleaseAndUsageCompared?: boolean;
  readonly billingAuthorityWithOwner?: boolean;
}

const evidenceChecks: readonly [keyof LaunchEvidence, string][] = [
  ['checkedOn', 'date the official sources were checked'],
  ['ownerRegion', 'owner’s region for the current terms'],
  ['commercialUseConfirmed', 'commercial use at $0 setup and $0 recurring confirmed in the current terms'],
  ['sparkPlanConfirmed', 'Spark plan seen on the actual project'],
  ['noLinkedBillingAccount', 'no linked Google Cloud Billing account'],
  ['cutoffsAndResetsConfirmed', 'what stops at each limit and what restores it'],
  ['hostingTransferFigureReconciled', 'which Hosting transfer figure (10 GB/month or 360 MB/day) applies'],
  ['actualReleaseAndUsageCompared', 'actual release size, sample photo/visit and peak forecast compared with every meter'],
  ['billingAuthorityWithOwner', 'only the owner can link billing or enable services'],
];

export type LaunchDecision =
  | { readonly status: 'BLOCKED'; readonly reasons: readonly string[] }
  | { readonly status: 'EVIDENCE COMPLETE'; readonly note: string };

/**
 * BLOCKED while any meter is over its limit or any evidence is missing. Complete evidence
 * still needs the owner's final sign-off; this fixture never deploys or changes anything.
 */
export function launchDecision(evidence: LaunchEvidence, projection: UsageForecast = forecast()): LaunchDecision {
  const reasons: string[] = [];
  for (const meter of meters(projection)) {
    if (!(meter.projected <= meter.limit)) reasons.push(`${meter.name}: projected ${meter.projected} exceeds ${meter.limit} ${meter.unit}`);
  }
  for (const [key, description] of evidenceChecks) {
    const value = evidence[key];
    if (value === undefined || value === false || value === '') reasons.push(`Missing evidence: ${description}`);
  }
  return reasons.length > 0
    ? { status: 'BLOCKED', reasons }
    : { status: 'EVIDENCE COMPLETE', note: 'Arithmetic and evidence recorded. The owner’s final sign-off is still required; nothing here launches.' };
}

/** The example in the lesson: the arithmetic passes, but no launch evidence exists yet. */
export const lessonEvidence: LaunchEvidence = Object.freeze({});
