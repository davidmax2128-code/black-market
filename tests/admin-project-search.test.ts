import { describe, expect, it } from "vitest";
import { matchesAdminProjectSearch } from "@/lib/admin/project-search";

describe("Super Admin project search", () => {
  it("matches case-insensitively across order, customer, worker, and project fields", () => {
    expect(
      matchesAdminProjectSearch("  alex PANDIAN ", [
        "order-123",
        "mood daaaa",
        "alex pandian",
      ])
    ).toBe(true);
  });

  it("matches every record when the query is blank and none when it is unmatched", () => {
    expect(matchesAdminProjectSearch("  ", ["order-123", "customer@example.com"])).toBe(true);
    expect(matchesAdminProjectSearch("missing", ["order-123", "customer@example.com"])).toBe(false);
  });
});
