import { describe, expect, it } from "vitest";
import { fetchAllPages } from "@/lib/finance/fetch-all-pages";

describe("fetchAllPages", () => {
  it("loads every page, including a final empty page when the total is an exact multiple", async () => {
    const requests: Array<[number, number]> = [];
    const result = await fetchAllPages(
      async (from, to) => {
        requests.push([from, to]);
        const rows = [0, 1, 2, 3];
        return { data: rows.slice(from, to + 1), error: null };
      },
      2
    );

    expect(result).toEqual({ data: [0, 1, 2, 3], error: null });
    expect(requests).toEqual([[0, 1], [2, 3], [4, 5]]);
  });

  it("returns the database error instead of presenting a partial result as complete", async () => {
    const failure = new Error("database unavailable");
    const result = await fetchAllPages(
      async () => ({ data: null, error: failure }),
      2
    );

    expect(result).toEqual({ data: null, error: failure });
  });
});
