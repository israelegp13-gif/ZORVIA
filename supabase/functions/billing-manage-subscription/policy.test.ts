import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { asaasDate, canReactivate, getPlanChangeMode } from "./policy.ts";

Deno.test("upgrade is effective immediately", () => assertEquals(getPlanChangeMode(1, 3), "immediate_upgrade"));
Deno.test("downgrade is scheduled for next renewal", () => assertEquals(getPlanChangeMode(3, 1), "next_renewal_downgrade"));
Deno.test("same plan is unchanged", () => assertEquals(getPlanChangeMode(2, 2), "unchanged"));
Deno.test("reactivation only while paid period remains", () => {
  const now = Date.parse("2027-01-01T12:00:00.000Z");
  assertEquals(canReactivate("2027-01-02T12:00:00.000Z", now), true);
  assertEquals(canReactivate("2026-12-31T12:00:00.000Z", now), false);
});
Deno.test("Asaas due date uses ISO calendar date", () => assertEquals(asaasDate("2027-02-03T18:00:00.000Z"), "2027-02-03"));
