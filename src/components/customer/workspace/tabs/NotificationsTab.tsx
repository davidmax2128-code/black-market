"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Loader2, Trash2 } from "lucide-react";
import { date, text } from "../workspace-model";
import type { RecordValue, WorkspaceData } from "../workspace-model";
import { EmptyState, Panel } from "../shared";

interface ProjectNotification {
  id: string;
  title: string;
  body: string;
  event_key: string;
  read_at: string | null;
  created_at: string;
}

export function Notifications({
  data,
  busy,
  runAction,
}: {
  data: WorkspaceData;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  const [projectNotifications, setProjectNotifications] = useState<ProjectNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingProjectNotificationId, setDeletingProjectNotificationId] = useState<string | null>(null);

  const loadProjectNotifications = useCallback(async () => {
    const response = await fetch("/api/portals/customer/notifications", {
      cache: "no-store",
    });
    const payload = (await response.json()) as {
      notifications?: ProjectNotification[];
      error?: string;
    };
    if (!response.ok) {
      throw new Error(payload.error ?? "Could not load project notifications.");
    }
    setProjectNotifications(payload.notifications ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    loadProjectNotifications()
      .catch((cause) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load project notifications."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadProjectNotifications]);

  async function markProjectRead(notificationId: string) {
    setError(null);
    try {
      const response = await fetch("/api/portals/customer/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not mark the notification as read.");
      }
      await loadProjectNotifications();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not mark the notification as read."
      );
    }
  }

  async function deleteProjectNotification(notificationId: string) {
    setError(null);
    setDeletingProjectNotificationId(notificationId);
    try {
      const response = await fetch("/api/portals/customer/notifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not delete the notification.");
      }
      setProjectNotifications((current) =>
        current.filter((notification) => notification.id !== notificationId)
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not delete the notification."
      );
    } finally {
      setDeletingProjectNotificationId(null);
    }
  }

  const unreadWorkspaceCount = data.notifications.filter(
    (notification) => !notification.is_read
  ).length;
  const unreadProjectCount = projectNotifications.filter(
    (notification) => !notification.read_at
  ).length;

  return (
    <div className="customer-support-layout">
      <Panel title="Workspace notifications">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-sm text-zinc-400">
            {unreadWorkspaceCount
              ? `${unreadWorkspaceCount} unread`
              : "All workspace notifications are read"}
          </p>
          {unreadWorkspaceCount > 0 && (
            <button
              type="button"
              className="customer-secondary-button"
              disabled={busy}
              onClick={() => void runAction({ action: "notifications-read-all" })}
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Mark all read
            </button>
          )}
        </div>

        {data.notifications.length ? (
          <div className="customer-support-tickets">
            {data.notifications.map((notification) => (
              <article
                key={String(notification.id)}
                className="rounded-xl border border-white/10 bg-white/[0.02] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <strong className="block text-sm">{text(notification.title)}</strong>
                    <p className="mt-1 text-sm leading-6 text-zinc-400">
                      {text(notification.message)}
                    </p>
                    <small className="mt-2 block text-xs text-zinc-500">
                      {date(notification.created_at, true)}
                    </small>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {notification.is_read ? (
                      <span className="text-xs text-zinc-500">Read</span>
                    ) : (
                      <button
                        type="button"
                        className="customer-secondary-button"
                        disabled={busy}
                        onClick={() =>
                          void runAction({
                            action: "notification-read",
                            notificationId: notification.id,
                          })
                        }
                      >
                        Mark read
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete notification: ${text(notification.title)}`}
                      className="customer-secondary-button"
                      disabled={busy}
                      onClick={() =>
                        void runAction({
                          action: "notification-delete",
                          notificationId: notification.id,
                        })
                      }
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Bell}
            title="No notifications"
            copy="Order and account notifications will appear here."
          />
        )}
      </Panel>

      <Panel title="Project notifications">
        {loading ? (
          <p className="flex items-center gap-2 text-sm text-zinc-400" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading project notifications…
          </p>
        ) : error ? (
          <p className="customer-form-error" role="alert">{error}</p>
        ) : projectNotifications.length ? (
          <div className="customer-support-tickets">
            {projectNotifications.map((notification) => (
              <article
                key={notification.id}
                className="rounded-xl border border-white/10 bg-white/[0.02] p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <strong className="block text-sm">{notification.title}</strong>
                    <p className="mt-1 text-sm leading-6 text-zinc-400">
                      {notification.body}
                    </p>
                    <small className="mt-2 block text-xs text-zinc-500">
                      {date(notification.created_at, true)}
                    </small>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {!notification.read_at ? (
                      <button
                        type="button"
                        className="customer-secondary-button"
                        disabled={Boolean(deletingProjectNotificationId)}
                        onClick={() => void markProjectRead(notification.id)}
                      >
                        Mark read
                      </button>
                    ) : (
                      <span className="text-xs text-zinc-500">Read</span>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete notification: ${notification.title}`}
                      className="customer-secondary-button"
                      disabled={Boolean(deletingProjectNotificationId)}
                      onClick={() => void deleteProjectNotification(notification.id)}
                    >
                      {deletingProjectNotificationId === notification.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Bell}
            title="No project updates"
            copy="Assigned-work and delivery updates will appear here."
          />
        )}
        {unreadProjectCount > 0 && (
          <p className="mt-4 text-xs text-zinc-500">{unreadProjectCount} unread project updates</p>
        )}
      </Panel>
    </div>
  );
}
