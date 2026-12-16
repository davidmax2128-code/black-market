"use client";

import { useEffect, useState } from "react";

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
    const response = await fetch("/api/portals/worker/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationId: item.id }),
    });
    const payload = await response.json();
    if (!response.ok) {
      setError(payload.error ?? "Could not update notification.");
      return;
    }
    setNotifications((current) =>
      current.map((notification) =>
        notification.id === item.id
          ? { ...notification, read_at: new Date().toISOString() }
          : notification
      )
    );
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
          {!item.read_at && (
            <button
              type="button"
              onClick={() => void markRead(item)}
              className="shrink-0 rounded-lg border border-cyan-300/25 px-3 py-2 text-xs text-cyan-100"
            >
              Mark read
            </button>
          )}
        </article>
      ))}
      {!notifications.length && !error && <p className="text-sm text-white/55">No notifications.</p>}
    </section>
  );
}
