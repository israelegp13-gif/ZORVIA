export type PlanChangeMode = "immediate_upgrade" | "next_renewal_downgrade" | "unchanged";

export function getPlanChangeMode(currentSortOrder: number, targetSortOrder: number): PlanChangeMode {
  if (targetSortOrder < currentSortOrder) return "immediate_upgrade";
  if (targetSortOrder > currentSortOrder) return "next_renewal_downgrade";
  return "unchanged";
}

export function asaasDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("invalid_period_end");
  return date.toISOString().slice(0, 10);
}

export function canReactivate(currentPeriodEndsAt: string, now = Date.now()): boolean {
  const end = Date.parse(currentPeriodEndsAt);
  return Number.isFinite(end) && end > now;
}
