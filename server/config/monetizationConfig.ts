export interface MonetizationTierConfig {
  id: 'fan_funding' | 'watch_page_ads';
  name: string;
  shortLabel: string;
  description: string;
  subscribersRequired: number;
  uploadsRequired90d: number;
  watchHoursRequired12m: number;
  shortsViewsRequired90d: number;
  notes: string[];
}

/**
 * Official YouTube Partner Program (YPP) baseline threshold config.
 * Kept isolated in config so any future YouTube policy change requires editing only this file.
 */
export const YOUTUBE_MONETIZATION_TIERS: MonetizationTierConfig[] = [
  {
    id: 'fan_funding',
    name: 'Expanded YPP — Fan Funding & Shopping',
    shortLabel: 'Tier 1: Fan Funding',
    description:
      'Unlocks channel memberships, Super Chat, Super Stickers, Super Thanks, and promoting your own products with YouTube Shopping.',
    subscribersRequired: 500,
    uploadsRequired90d: 3,
    watchHoursRequired12m: 3000,
    shortsViewsRequired90d: 3_000_000,
    notes: [
      'Requires no active Community Guidelines strikes (verified in YouTube Studio).',
      'Requires 2-Step Verification and an eligible country/region.',
    ],
  },
  {
    id: 'watch_page_ads',
    name: 'Full YPP — Watch Page & Shorts Feed Ads',
    shortLabel: 'Tier 2: Ad Revenue Sharing',
    description:
      'Unlocks Watch Page ad revenue sharing and YouTube Shorts feed ad revenue sharing in addition to fan funding.',
    subscribersRequired: 1000,
    uploadsRequired90d: 3,
    watchHoursRequired12m: 4000,
    shortsViewsRequired90d: 10_000_000,
    notes: [
      'Watch hours on Shorts do not count toward the 4,000-hour Watch Page threshold.',
      'Valid public watch hours and valid public Shorts views shown in YouTube Studio Earn tab are authoritative.',
    ],
  },
];

export interface MonetizationStatusEvaluation {
  tiers: Array<
    MonetizationTierConfig & {
      subscriberProgressPct: number;
      uploads90dProgressPct: number;
      watchHoursProgressPct: number;
      shortsViewsProgressPct: number;
      meetsWatchPathEst: boolean;
      meetsShortsPathEst: boolean;
    }
  >;
  observed: {
    subscribers: number | null;
    publicUploads90d: number;
    analyticsWatchHours12m: number | null;
    analyticsShortsViews90d: number | null;
  };
  studioOnlyChecks: string[];
  disclaimer: string;
}

export function evaluateMonetizationReadiness(input: {
  subscribers: number | null;
  publicUploads90d: number;
  analyticsWatchHours12m: number | null;
  analyticsShortsViews90d: number | null;
}): MonetizationStatusEvaluation {
  const subs = input.subscribers ?? 0;
  const uploads = Math.max(0, input.publicUploads90d);
  const watchHrs = input.analyticsWatchHours12m ?? 0;
  const shortsViews = input.analyticsShortsViews90d ?? 0;

  const pct = (val: number, target: number) =>
    Math.max(0, Math.min(100, Math.round((val / target) * 100)));

  const tiers = YOUTUBE_MONETIZATION_TIERS.map((tier) => {
    const subOk = input.subscribers !== null && subs >= tier.subscribersRequired;
    const upOk = uploads >= tier.uploadsRequired90d;
    const watchOk = input.analyticsWatchHours12m !== null && watchHrs >= tier.watchHoursRequired12m;
    const shortsOk =
      input.analyticsShortsViews90d !== null && shortsViews >= tier.shortsViewsRequired90d;

    return {
      ...tier,
      subscriberProgressPct: input.subscribers === null ? 0 : pct(subs, tier.subscribersRequired),
      uploads90dProgressPct: pct(uploads, tier.uploadsRequired90d),
      watchHoursProgressPct:
        input.analyticsWatchHours12m === null ? 0 : pct(watchHrs, tier.watchHoursRequired12m),
      shortsViewsProgressPct:
        input.analyticsShortsViews90d === null ? 0 : pct(shortsViews, tier.shortsViewsRequired90d),
      meetsWatchPathEst: subOk && upOk && watchOk,
      meetsShortsPathEst: subOk && upOk && shortsOk,
    };
  });

  return {
    tiers,
    observed: input,
    studioOnlyChecks: [
      'Active Community Guidelines strikes count',
      'Official YPP-validated public watch hours (excluding Shorts/ad campaigns/private)',
      'AdSense account verification & country eligibility',
      '2-Step Verification status on the Google Account',
    ],
    disclaimer:
      'Subscriber count and 90-day upload count come from YouTube Data API v3. Watch hours and Shorts views are Analytics API v2 estimates; YouTube Studio Earn tab holds the authoritative valid-public figures.',
  };
}
