"use client";

import { useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { MotionPreferenceSelect } from "@/components/ui/MotionPreferenceSelect";
import { date, text } from "../workspace-model";
import type { RecordValue, WorkspaceData } from "../workspace-model";
import { Checkbox, Field, Panel } from "../shared";

export function SettingsPanel({
  data,
  busy,
  runAction,
}: {
  data: WorkspaceData;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const deletionFormRef = useRef<HTMLFormElement>(null);

  return (
    <div className="customer-settings-layout">
      <Panel title="Preferences">
        <form
          className="customer-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "settings",
              languagePreference: String(form.get("languagePreference")),
              emailNotifications: form.get("emailNotifications") === "on",
              telegramNotifications: form.get("telegramNotifications") === "on",
            });
          }}
        >
          <label className="customer-field">
            <span>Language</span>
            <select name="languagePreference" defaultValue={text(data.profile?.language_preference, "en")}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
            </select>
          </label>
          <Checkbox label="Email alerts" name="emailNotifications" defaultChecked={Boolean(data.profile?.email_notifications ?? true)} />
          <Checkbox label="Telegram alerts" name="telegramNotifications" defaultChecked={Boolean(data.profile?.telegram_notifications)} />
          <button type="submit" disabled={busy} className="customer-primary-button">
            Save preferences
          </button>
        </form>
      </Panel>

      <Panel title="Motion">
        <p className="customer-motion-setting-description">
          Choose how much animation the workspace uses. Your choice is saved on
          this device. The default follows your system motion preference.
        </p>
        <MotionPreferenceSelect id="customer-settings-motion-mode" />
      </Panel>

      <Panel title="Active sessions">
        <div className="customer-session-list">
          {data.activeSessions.map((session) => (
            <div key={String(session.id)}>
              <span><ShieldCheck /></span>
              <div>
                <strong>{text(session.device_info)}</strong>
                <small>{text(session.ip_address)} · Last active {date(session.last_active_at, true)}</small>
              </div>
              <em>Active</em>
            </div>
          ))}
          {!data.activeSessions.length && (
            <p className="customer-empty-inline">No active session data.</p>
          )}
        </div>
        <button
          type="button"
          className="customer-secondary-button"
          disabled={busy}
          onClick={() => void runAction({ action: "sessions-sign-out-others" })}
        >
          Sign out other devices
        </button>
      </Panel>

      <Panel title="Delete account" className="customer-delete-panel">
        <p>
          If your wallet has a balance, a refund request is created automatically.
          Your account is deleted only after the administrator completes the refund.
        </p>
        <form
          ref={deletionFormRef}
          className="customer-form-grid customer-form-grid-two"
          onSubmit={(event) => {
            event.preventDefault();
            setDeleteConfirmation("");
            setDeleteDialogOpen(true);
          }}
        >
          <Field label="Reason (optional)" name="reason" />
          <Field label="Refund account holder" name="bankAccountName" />
          <Field label="Refund account number" name="bankAccountNumber" />
          <Field label="Refund IFSC" name="bankIfsc" />
          <button type="submit" disabled={busy} className="customer-danger-button">
            Request account deletion
          </button>
        </form>
      </Panel>
      <Dialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        title="Confirm account deletion request"
      >
        <p className="customer-confirmation-copy">
          This creates a formal deletion request and may initiate a refund. Type DELETE to confirm.
        </p>
        <label className="customer-field">
          <span>Type DELETE to continue</span>
          <input
            data-autofocus="true"
            value={deleteConfirmation}
            onChange={(event) => setDeleteConfirmation(event.target.value)}
            autoComplete="off"
          />
        </label>
        <div className="customer-topup-actions">
          <button
            type="button"
            className="customer-secondary-button"
            onClick={() => setDeleteDialogOpen(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="customer-danger-button"
            disabled={busy || deleteConfirmation !== "DELETE"}
            onClick={async () => {
              const form = deletionFormRef.current;
              if (!form) return;
              const values = new FormData(form);
              const result = await runAction({
                action: "delete-account",
                reason: String(values.get("reason") || ""),
                bankAccountName: String(values.get("bankAccountName") || ""),
                bankAccountNumber: String(values.get("bankAccountNumber") || ""),
                bankIfsc: String(values.get("bankIfsc") || ""),
              });
              if (result) {
                setDeleteDialogOpen(false);
                setDeleteConfirmation("");
                form.reset();
              }
            }}
          >
            Submit deletion request
          </button>
        </div>
      </Dialog>
    </div>
  );
}
