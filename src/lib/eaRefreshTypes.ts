export type EaRefreshFailure = {
  type: string;
  error: "ea_refused" | "ea_busy" | "ea_quota_unavailable" | "ea_timeout" |
    "ea_not_found" | "ea_unreachable" | "ea_bad_response";
  retryAfterSeconds: number;
  status?: 403 | 429;
};

export type EaRefreshSummary = {
  imported: number;
  duplicate: number;
  not_ours: number;
  invalid: number;
  teams_created: number;
};

export type EaRefreshResponse =
  | { status: "completed"; summary: EaRefreshSummary; failures: EaRefreshFailure[]; staleTypes: string[] }
  | { error: "ea_unavailable" | "import_failed"; failures: EaRefreshFailure[]; staleTypes: string[] }
  | { error: "integration_unavailable" | "authentication_required" | "membership_required" | "forbidden" | "rate_limited" | "refresh_failed" };
