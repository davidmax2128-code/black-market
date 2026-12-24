type CompletedWorkCsvRecord = {
  status: string;
  completion_date: string;
  delivered_at: string | null;
  project_title_snapshot: string;
  completion_description: string;
  tasks_completed: string;
  product: {
    name: string;
    slug: string;
    description: string;
    short_description: string;
    price_cents: number;
  } | null;
  order: { amount_cents: number; currency: string } | null;
  customer: { full_name: string } | null;
  worker: { full_name: string } | null;
};

const finishedStatuses = new Set(["APPROVED", "DELIVERED", "CLOSED"]);

function finishedRecords(records: readonly CompletedWorkCsvRecord[]) {
  return records.filter((record) => finishedStatuses.has(record.status));
}

export function buildCompletedWorkCsvRows(records: readonly CompletedWorkCsvRecord[]) {
  return [
    [
      "Completion date",
      "Delivered at",
      "Work status",
      "Product",
      "Product slug",
      "Product details",
      "Product rate (INR)",
      "Order amount",
      "Order currency",
      "Customer name",
      "Worker who completed the work",
      "Project",
      "Completion notes",
      "Tasks completed",
    ],
    ...finishedRecords(records).map((record) => [
      record.completion_date,
      record.delivered_at,
      record.status,
      record.product?.name ?? "",
      record.product?.slug ?? "",
      record.product?.short_description || record.product?.description || "",
      record.product ? record.product.price_cents / 100 : null,
      record.order ? record.order.amount_cents / 100 : null,
      record.order?.currency ?? "",
      record.customer?.full_name ?? "",
      record.worker?.full_name ?? "",
      record.project_title_snapshot,
      record.completion_description,
      record.tasks_completed,
    ]),
  ];
}

export function buildCompletedWorkJsonRecords(records: readonly CompletedWorkCsvRecord[]) {
  return finishedRecords(records).map((record) => ({
    completionDate: record.completion_date,
    deliveredAt: record.delivered_at,
    workStatus: record.status,
    product: record.product
      ? {
          name: record.product.name,
          slug: record.product.slug,
          details: record.product.short_description || record.product.description,
          currentRateInr: record.product.price_cents / 100,
        }
      : null,
    order: record.order
      ? {
          amount: record.order.amount_cents / 100,
          currency: record.order.currency,
        }
      : null,
    customerName: record.customer?.full_name ?? "",
    workerWhoCompletedWork: record.worker?.full_name ?? "",
    project: record.project_title_snapshot,
    completionNotes: record.completion_description,
    tasksCompleted: record.tasks_completed,
  }));
}
