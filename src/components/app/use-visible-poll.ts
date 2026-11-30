"use client";

import { useEffect, useRef } from "react";

/** What one poll found. "more" means "there is a backlog — ask again right away". "stop" ends polling (e.g. signed out). */
export type PollResult = "changed" | "idle" | "more" | "stop";

type Options = {
  /** Delay between polls while things are happening. */
  activeMs: number;
  /** Delay once nothing has changed for `quietAfterMs`. */
  idleMs: number;
  /** How long without a change before dropping to `idleMs`. Default 2 minutes. */
  quietAfterMs?: number;
  /** Polling is off while false (e.g. no thread open). */
  enabled?: boolean;
};

const MAX_BACKOFF_MS = 30_000;
const MAX_CONSECUTIVE_MORE = 10;

/**
 * Calls `tick` over and over for as long as the tab is visible — the browser side of lib/chat/sync.ts.
 * It runs once immediately, again whenever the tab comes back into view or the network returns (so a
 * laptop that slept catches up at once), slows down when nothing has changed for a while, and backs off
 * after errors. `tick` may change on every render; the latest one is always used.
 */
export function useVisiblePoll(tick: (signal: AbortSignal) => Promise<PollResult>, { activeMs, idleMs, quietAfterMs = 120_000, enabled = true }: Options) {
  const tickRef = useRef(tick);
  useEffect(() => {
    tickRef.current = tick;
  });

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | null = null;
    let running = false;
    let lastChange = Date.now();
    let failures = 0;

    function schedule(ms: number) {
      clearTimeout(timer);
      if (stopped) return;
      timer = setTimeout(run, ms);
    }

    async function run() {
      clearTimeout(timer);
      if (stopped || running) return;
      if (document.visibilityState !== "visible") return; // resumes from the visibilitychange handler
      running = true;
      controller = new AbortController();
      let next = activeMs;
      try {
        for (let i = 0; i < MAX_CONSECUTIVE_MORE; i++) {
          const result = await tickRef.current(controller.signal);
          failures = 0;
          if (result === "stop") {
            stopped = true;
            return;
          }
          if (result === "changed" || result === "more") lastChange = Date.now();
          if (result !== "more") break;
        }
        next = Date.now() - lastChange > quietAfterMs ? idleMs : activeMs;
      } catch {
        if (stopped) return; // aborted by cleanup
        failures += 1;
        next = Math.min(activeMs * 2 ** failures, MAX_BACKOFF_MS);
      } finally {
        running = false;
      }
      schedule(next);
    }

    function wake() {
      if (document.visibilityState !== "visible") return;
      lastChange = Date.now(); // coming back counts as activity: look closely for a while
      void run();
    }

    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    void run();

    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [activeMs, idleMs, quietAfterMs, enabled]);
}
