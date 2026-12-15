"use client";

import { CustomerPhoneManagement } from "@/components/customer/CustomerPhoneManagement";
import { text } from "../workspace-model";
import type { RecordValue, WorkspaceData } from "../workspace-model";
import { Field, Panel } from "../shared";

export function Profile({
  data,
  email,
  fullName,
  busy,
  runAction,
}: {
  data: WorkspaceData;
  email: string;
  fullName: string;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  return (
    <div className="customer-profile-layout">
      <Panel title="Profile information">
        <form
          className="customer-form-grid customer-form-grid-two"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "profile",
              fullName: String(form.get("fullName")),
              registrationNumber: String(form.get("registrationNumber")),
              telegramLink: String(form.get("telegramLink") || ""),
            });
          }}
        >
          <Field label="Full name" name="fullName" defaultValue={text(data.profile?.company_name, fullName)} required />
          <Field label="Registration number" name="registrationNumber" defaultValue={text(data.profile?.registration_number)} required />
          <Field label="Email" defaultValue={email} disabled />
          <Field label="Telegram link" name="telegramLink" defaultValue={text(data.profile?.telegram_link)} />
          <button type="submit" disabled={busy} className="customer-primary-button">
            Save profile
          </button>
        </form>
      </Panel>
      <CustomerPhoneManagement />
    </div>
  );
}
