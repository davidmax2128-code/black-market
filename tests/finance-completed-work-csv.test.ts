import { describe, expect, it } from "vitest";
import {
  buildCompletedWorkCsvRows,
  buildCompletedWorkJsonRecords,
} from "@/lib/finance/completed-work-csv";

describe("Finance completed-work exports", () => {
  it("exports finished work with product, order, customer, and worker details", () => {
    const rows = buildCompletedWorkCsvRows([
      {
        status: "DELIVERED",
        completion_date: "2026-12-20",
        delivered_at: "2026-12-20T12:00:00.000Z",
        project_title_snapshot: "Brand refresh",
        completion_description: "Final assets delivered.",
        tasks_completed: "Logo, color palette",
        product: {
          name: "Design package",
          slug: "design-package",
          description: "Full product description",
          short_description: "Brand identity design",
          price_cents: 12500,
        },
        order: { amount_cents: 15000, currency: "INR" },
        customer: { full_name: "Customer One" },
        worker: { full_name: "Worker One" },
      },
      {
        status: "SUBMITTED",
        completion_date: "2026-12-21",
        delivered_at: null,
        project_title_snapshot: "Unfinished work",
        completion_description: "Awaiting review.",
        tasks_completed: "Initial draft",
        product: null,
        order: null,
        customer: null,
        worker: null,
      },
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual([
      "2026-12-20",
      "2026-12-20T12:00:00.000Z",
      "DELIVERED",
      "Design package",
      "design-package",
      "Brand identity design",
      125,
      150,
      "INR",
      "Customer One",
      "Worker One",
      "Brand refresh",
      "Final assets delivered.",
      "Logo, color palette",
    ]);
  });

  it("exports the same finished-work details as JSON and excludes unfinished records", () => {
    const records = [
      {
        status: "APPROVED",
        completion_date: "2026-12-20",
        delivered_at: null,
        project_title_snapshot: "Brand refresh",
        completion_description: "Final assets delivered.",
        tasks_completed: "Logo, color palette",
        product: {
          name: "Design package",
          slug: "design-package",
          description: "Full product description",
          short_description: "Brand identity design",
          price_cents: 12500,
        },
        order: { amount_cents: 15000, currency: "INR" },
        customer: { full_name: "Customer One" },
        worker: { full_name: "Worker One" },
      },
      {
        status: "SUBMITTED",
        completion_date: "2026-12-21",
        delivered_at: null,
        project_title_snapshot: "Unfinished work",
        completion_description: "Awaiting review.",
        tasks_completed: "Initial draft",
        product: null,
        order: null,
        customer: null,
        worker: null,
      },
    ];

    expect(buildCompletedWorkJsonRecords(records)).toEqual([
      {
        completionDate: "2026-12-20",
        deliveredAt: null,
        workStatus: "APPROVED",
        product: {
          name: "Design package",
          slug: "design-package",
          details: "Brand identity design",
          currentRateInr: 125,
        },
        order: { amount: 150, currency: "INR" },
        customerName: "Customer One",
        workerWhoCompletedWork: "Worker One",
        project: "Brand refresh",
        completionNotes: "Final assets delivered.",
        tasksCompleted: "Logo, color palette",
      },
    ]);
  });
});
