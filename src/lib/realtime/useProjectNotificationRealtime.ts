"use client";

import { useEffect, useRef, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type ProjectRealtimeStatus = "connecting" | "connected" | "unavailable";

export function useProjectNotificationRealtime(onChange: () => void) {
  const onChangeRef = useRef(onChange);
  const [status, setStatus] = useState<ProjectRealtimeStatus>("connecting");

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let refreshTimer: number | undefined;

    async function subscribe() {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error || !data.user) {
          setStatus("unavailable");
          return;
        }

        channel = supabase
          .channel(`project-notifications:${data.user.id}`)
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "project_notifications",
              filter: `recipient_id=eq.${data.user.id}`,
            },
            () => {
              window.clearTimeout(refreshTimer);
              refreshTimer = window.setTimeout(() => {
                if (active) onChangeRef.current();
              }, 250);
            }
          )
          .subscribe((connectionState) => {
            if (active) {
              setStatus(
                connectionState === "SUBSCRIBED" ? "connected" : "unavailable"
              );
            }
          });
      } catch {
        if (active) setStatus("unavailable");
      }
    }

    void subscribe();

    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, []);

  return status;
}
