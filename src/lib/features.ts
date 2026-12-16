/**
 * Feature flags for simplifying the AFEX CRM UI without deleting code.
 *
 * Flip any flag to `true` to restore the feature, its navigation entry,
 * its dashboard widgets, and its routes.
 */
export const FEATURES = {
  pipelines: false,
  flows: false,
  aiAgents: false,
  notifications: false,
  twoFactorAuth: true,
  apiKeys:
    process.env.API_KEYS_ENABLED === "true" ||
    process.env.NEXT_PUBLIC_API_KEYS_ENABLED === "true",
} as const;

export type FeatureKey = keyof typeof FEATURES;

const FEATURE_ROUTE_MAP: ReadonlyArray<{
  prefix: string;
  flag: FeatureKey;
}> = [
  { prefix: "/pipelines", flag: "pipelines" },
  { prefix: "/flows", flag: "flows" },
  { prefix: "/agents", flag: "aiAgents" },
  { prefix: "/notifications", flag: "notifications" },
  { prefix: "/settings/api-keys", flag: "apiKeys" },
];

/**
 * Returns `false` when `pathname` belongs to a feature that is currently
 * disabled via `FEATURES`. Used by both the sidebar and route middleware.
 */
export function isFeatureRouteEnabled(pathname: string): boolean {
  const match = FEATURE_ROUTE_MAP.find(
    ({ prefix }) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  return match ? FEATURES[match.flag] : true;
}
