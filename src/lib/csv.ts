type CsvValue = string | number | null | undefined;

export async function scheduleDirectoryPurge(
  role: "CUSTOMER" | "WORKER",
  userIds: string[]
) {
  const response = await fetch("/api/admin/exports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role, userIds }),
  });
  const payload = await response.json();
  if (!response.ok) {
    if (payload.code === "MFA_STEPUP_REQUIRED") {
      window.location.assign(
        `/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`
      );
      return;
    }
    throw new Error(payload.error ?? "Could not schedule the exported records for deletion.");
  }
  if (payload.scheduledCount !== userIds.length) {
    throw new Error("The complete export set was not scheduled for deletion.");
  }
}

export function encodeCsv(rows: readonly (readonly CsvValue[])[]): string {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const text = value == null ? "" : String(value);
          const safeText =
            typeof value === "string" && /^[\t\r ]*[=+\-@]/.test(value)
              ? `'${value}`
              : text;
          return `"${safeText.replace(/"/g, '""')}"`;
        })
        .join(",")
    )
    .join("\r\n");
}

export function downloadCsv(filename: string, rows: readonly (readonly CsvValue[])[]) {
  const blob = new Blob(["\uFEFF", encodeCsv(rows)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function downloadAndScheduleDirectoryCsv(
  role: "CUSTOMER" | "WORKER",
  userIds: string[],
  filename: string,
  rows: readonly (readonly CsvValue[])[],
  startDownload: typeof downloadCsv = downloadCsv
) {
  startDownload(filename, rows);
  await scheduleDirectoryPurge(role, userIds);
}
