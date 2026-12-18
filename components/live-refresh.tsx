"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pause, Play, RefreshCw, Radio } from "lucide-react";
import { cx } from "@/components/ui";

/**
 * Keeps a server-rendered monitoring view current. The page itself remains the
 * source of truth — this only re-runs it on an interval, when the tab regains
 * focus, or when the operator asks for an immediate refresh.
 */
export function LiveRefresh({
  intervalMs = 15000,
  label = "Live monitoring",
}: {
  intervalMs?: number;
  label?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [paused, setPaused] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);

  const refresh = useCallback(() => {
    startTransition(() => router.refresh());
    setLastUpdated(Date.now());
    setSeconds(0);
  }, [router]);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [paused, intervalMs, refresh]);

  useEffect(() => {
    const ticker = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(ticker);
  }, []);

  return (
    <div
      className={cx(
        "inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px]",
        paused ? "border-white/10 bg-white/[0.02] text-slate-500" : "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-200",
      )}
      title={`Refreshing every ${Math.round(intervalMs / 1000)}s while this tab is visible`}
    >
      {paused ? (
        <Radio className="h-3 w-3" />
      ) : (
        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
        </span>
      )}
      <span className="font-medium">{paused ? "Paused" : isPending ? "Updating" : label}</span>
      {lastUpdated !== null ? (
        <span className="text-slate-500">{seconds < 5 ? "just now" : `${seconds}s ago`}</span>
      ) : null}
      <button
        type="button"
        onClick={() => setPaused((value) => !value)}
        aria-label={paused ? "Resume automatic refresh" : "Pause automatic refresh"}
        className="rounded p-0.5 hover:bg-white/10"
      >
        {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
      </button>
      <button
        type="button"
        onClick={refresh}
        aria-label="Refresh now"
        className="rounded p-0.5 hover:bg-white/10"
      >
        <RefreshCw className={cx("h-3 w-3", isPending ? "animate-spin" : "")} />
      </button>
    </div>
  );
}
