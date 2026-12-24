"use client";

import { useEffect } from "react";
import { motion } from "framer-motion";
import { Bell, X } from "lucide-react";
import { date, text, type RecordValue } from "./workspace/workspace-model";

export function CustomerNotificationPopover({
  notifications,
  unreadCount,
  busy,
  reducedMotion,
  onAction,
  onClose,
}: {
  notifications: RecordValue[];
  unreadCount: number;
  busy: boolean;
  reducedMotion: boolean;
  onAction: (payload: Record<string, unknown>) => Promise<unknown>;
  onClose: () => void;
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reducedMotion ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
      transition={{ duration: reducedMotion ? 0 : 0.2 }}
      className="customer-notification-popover"
      id="customer-notification-popover"
      role="region"
      aria-label="Notifications"
    >
      <div className="customer-popover-header">
        <div>
          <p>Notifications</p>
          <span>{unreadCount} unread updates</span>
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onAction({ action: "notifications-read-all" })}
            >
              Mark all read
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="customer-popover-close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="customer-popover-list">
        {notifications.slice(0, 6).map((notification) => (
          <div
            key={String(notification.id)}
            className={
              notification.is_read
                ? "customer-notification-item"
                : "customer-notification-item is-unread"
            }
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void onAction({
                  action: "notification-read",
                  notificationId: notification.id,
                });
              }}
            >
              <span className="customer-notification-icon">
                <Bell className="h-3.5 w-3.5" />
              </span>
              <span>
                <strong>{text(notification.title)}</strong>
                <small>{text(notification.message)}</small>
                <em>{date(notification.created_at, true)}</em>
              </span>
            </button>
            <button
              type="button"
              aria-label="Delete notification"
              className="customer-notification-delete"
              disabled={busy}
              onClick={() =>
                void onAction({
                  action: "notification-delete",
                  notificationId: notification.id,
                })
              }
            >
              <X />
            </button>
          </div>
        ))}
        {!notifications.length && (
          <p className="customer-empty-copy">No notifications yet.</p>
        )}
      </div>
    </motion.div>
  );
}
