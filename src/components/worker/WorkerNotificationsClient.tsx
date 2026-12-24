"use client";

import { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";

interface Notification {
  id: string;
  project_id: string | null;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export function WorkerNotificationsClient() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyNotificationId, setBusyNotificationId] = useState<string | null>(null);

  async function load() {
    const response = await fetch("/api/portals/worker/notifications");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Could not load notifications.");
    setNotifications(payload.notifications ?? []);
  }

  useEffect(() => {
    void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load notifications."));
  }, []);

  async function markRead(item: Notification) {
    setBusyNotificationId(item.id);
    setError(null);
    try {
      const response = await fetch("/api/portals/worker/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: item.id }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not update notification.");
      }
      setNotifications((current) =>
        current.map((notification) =>
          notification.id === item.id
            ? { ...notification, read_at: new Date().toISOString() }
            : notification
        )
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update notification.");
    } finally {
      setBusyNotificationId(null);
    }
  }

  async function deleteNotification(item: Notification) {
    setBusyNotificationId(item.id);
    setError(null);
    try {
      const response = await fetch("/api/portals/worker/notifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId: item.id }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not delete notification.");
      setNotifications((current) => current.filter((notification) => notification.id !== item.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete notification.");
    } finally {
      setBusyNotificationId(null);
    }
  }

  return (
    <section className="space-y-3">
      {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
      {notifications.map((item) => (
        <article key={item.id} className="nexora-card flex items-start justify-between gap-4 rounded-xl p-4">
          <div>
            <h2 className="font-semibold text-white">{item.title}</h2>
            <p className="mt-1 text-sm text-white/65">{item.body}</p>
            <time className="mt-2 block text-xs text-white/45">{new Date(item.created_at).toLocaleString()}</time>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!item.read_at && (
              <button
                type="button"
                disabled={Boolean(busyNotificationId)}
                onClick={() => void markRead(item)}
                className="rounded-lg border border-cyan-300/25 px-3 py-2 text-xs text-cyan-100 disabled:opacity-50"
              >
                Mark read
              </button>
            )}
            <button
              type="button"
              aria-label={`Delete notification: ${item.title}`}
              disabled={Boolean(busyNotificationId)}
              onClick={() => void deleteNotification(item)}
              className="rounded-lg border border-rose-300/20 p-2 text-rose-200 disabled:opacity-50"
            >
              {busyNotificationId === item.id ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </article>
      ))}
      {!notifications.length && !error && <p className="text-sm text-white/55">No notifications.</p>}
    </section>
  );
}
