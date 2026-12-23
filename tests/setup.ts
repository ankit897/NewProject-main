import fc from 'fast-check';

// Future numbered properties run in memory. Keep fast-check's seed/path failure reports.
fc.configureGlobal({ numRuns: 100 });
