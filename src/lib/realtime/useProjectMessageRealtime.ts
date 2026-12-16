"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ProjectRealtimeStatus } from "@/lib/realtime/useProjectNotificationRealtime";

export function useProjectMessageRealtime(
  projectId: string,
  onChange: () => void
): ProjectRealtimeStatus {
  const onChangeRef = useRef(onChange);
  const [status, setStatus] = useState<ProjectRealtimeStatus>("connecting");

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!projectId) {
      setStatus("unavailable");
      return;
    }

    let active = true;
    let supabase: ReturnType<typeof createSupabaseBrowserClient> | null = null;
    let channel: RealtimeChannel | null = null;
    let refreshTimer: number | undefined;

    async function subscribe() {
      try {
        supabase = createSupabaseBrowserClient();
        const { data, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error || !data.user) {
          setStatus("unavailable");
          return;
        }

        channel = supabase
          .channel(`project-messages:${projectId}:${data.user.id}`)
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "project_messages",
              filter: `project_id=eq.${projectId}`,
            },
            () => {
              window.clearTimeout(refreshTimer);
              refreshTimer = window.setTimeout(() => {
                if (active) onChangeRef.current();
              }, 150);
            }
          )
          .subscribe((connectionState) => {
            if (!active) return;
            setStatus(
              connectionState === "SUBSCRIBED" ? "connected" : "unavailable"
            );
          });
      } catch {
        if (active) setStatus("unavailable");
      }
    }

    void subscribe();

    return () => {
      active = false;
      window.clearTimeout(refreshTimer);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [projectId]);

  return status;
}
