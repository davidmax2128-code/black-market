import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadAndScheduleDirectoryCsv, encodeCsv } from "@/lib/csv";

describe("CSV export encoding", () => {
  it("quotes fields and escapes commas, quotes, and line breaks", () => {
    expect(encodeCsv([["name", "details"], ["A, B", 'said "hello"', "two\nlines"]]))
      .toBe('"name","details"\r\n"A, B","said ""hello""","two\nlines"');
  });

  it("neutralizes spreadsheet formulas in text fields", () => {
    expect(encodeCsv([["=1+1", "  @SUM(A1:A2)", -100]]))
      .toBe('"\'=1+1","\'  @SUM(A1:A2)","-100"');
  });

  it("starts the CSV download before scheduling deletion", async () => {
    const events: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async () => {
      events.push("schedule");
      return new Response(JSON.stringify({ scheduledCount: 1 }), { status: 200 });
    }));

    await downloadAndScheduleDirectoryCsv(
      "CUSTOMER",
      ["11111111-1111-4111-8111-111111111111"],
      "customers.csv",
      [["id"]],
      () => events.push("download")
    );

    expect(events).toEqual(["download", "schedule"]);
  });

  it("does not schedule deletion if starting the CSV download fails", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(downloadAndScheduleDirectoryCsv(
      "WORKER",
      ["11111111-1111-4111-8111-111111111111"],
      "workers.csv",
      [["id"]],
      () => {
        throw new Error("Download failed.");
      }
    )).rejects.toThrow("Download failed.");

    expect(fetchMock).not.toHaveBeenCalled();
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
