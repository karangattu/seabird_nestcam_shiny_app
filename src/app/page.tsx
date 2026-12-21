"use client";

import { useState, useEffect } from "react";
import { ReviewProgressProvider } from "@/components/ReviewProgress";
import { AnnotationWorkspace } from "@/components/AnnotationWorkspace";
import { ManagementDashboard } from "@/components/ManagementDashboard";
import { UpdateBanner } from "@/components/UpdateBanner";
import { WhatsNewDialog } from "@/components/WhatsNewDialog";
import { initDynamicSupabase } from "@/lib/supabase";

export default function HomePage() {
  const [view, setView] = useState<"workspace" | "dashboard">("workspace");
  const [isConfigLoaded, setIsConfigLoaded] = useState(false);

  useEffect(() => {
    let isMounted = true;
    async function loadConfig() {
      try {
        const res = await fetch("/api/config");
        if (res.ok) {
          const config = await res.json();
          if (config.supabaseUrl && config.supabaseAnonKey) {
            initDynamicSupabase(config.supabaseUrl, config.supabaseAnonKey);
          }
        }
      } catch (err) {
        console.error("Failed to load Supabase config, using defaults:", err);
      } finally {
        if (isMounted) {
          setIsConfigLoaded(true);
        }
      }
    }
    loadConfig();
    return () => {
      isMounted = false;
    };
  }, []);

  if (!isConfigLoaded) {
    return (
      <div className="init-screen">
        <div className="init-screen-card">
          <h2>Initializing...</h2>
          <p>Configuring database connection</p>
        </div>
      </div>
    );
  }

  return (
    <ReviewProgressProvider>
      <UpdateBanner />
      <WhatsNewDialog />
      <div className="view-fade" hidden={view !== "workspace"}>
        <AnnotationWorkspace active={view === "workspace"} onOpenDashboard={() => setView("dashboard")} />
      </div>
      {view === "dashboard" && (
        <div className="view-fade">
          <ManagementDashboard onBack={() => setView("workspace")} />
        </div>
      )}
    </ReviewProgressProvider>
  );
}