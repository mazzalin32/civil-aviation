"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

const BARS = 40;

/** Neutral placeholder bars (stable per note) shown until the recording is loaded on first play. */
function placeholderPeaks(seed: string): number[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Array.from({ length: BARS }, (_, i) => {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const wobble = ((h >>> 0) % 1000) / 1000;
    return 0.25 + 0.35 * Math.abs(Math.sin(i / 3)) + 0.2 * wobble;
  });
}

/** Loudness per bar (0–1) from the decoded audio: RMS of each slice, normalised, with a square
 *  root so quieter syllables stay visible next to loud ones (how voice-note waveforms usually look). */
function peaksFrom(buffer: AudioBuffer): number[] {
  const data = buffer.getChannelData(0);
  const slice = Math.max(1, Math.floor(data.length / BARS));
  const levels = Array.from({ length: BARS }, (_, i) => {
    let sum = 0;
    const end = Math.min(data.length, (i + 1) * slice);
    for (let j = i * slice; j < end; j++) sum += data[j] * data[j];
    return Math.sqrt(sum / Math.max(1, end - i * slice));
  });
  const top = Math.max(...levels) || 1;
  return levels.map((l) => Math.max(0.12, Math.sqrt(l / top)));
}

function formatTime(s: number) {
  if (!Number.isFinite(s) || s < 0) return "0:00";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

/**
 * A voice note in a chat message: play/pause, its waveform (filling in as it plays, click to
 * seek) and the time. The audio is fetched through the permission-checked download route only
 * when someone presses play — so file-access logs record a listen, not every page view — and
 * decoded once to draw the real waveform. (MediaRecorder's webm files carry no duration, so the
 * decoded buffer is also where the length comes from.)
 */
export function VoiceNotePlayer({
  id,
  viewUrl,
  downloadUrl,
  variant,
}: {
  id: string;
  viewUrl: string;
  downloadUrl: string;
  variant: "hub" | "tab";
}) {
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [peaks, setPeaks] = useState<number[]>(() => placeholderPeaks(id));
  const [realPeaks, setRealPeaks] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  async function load(): Promise<HTMLAudioElement | null> {
    if (audioRef.current) return audioRef.current;
    setStatus("loading");
    try {
      const res = await fetch(viewUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      const audio = new Audio(url);
      audio.addEventListener("timeupdate", () => setCurrent(audio.currentTime));
      audio.addEventListener("play", () => setPlaying(true));
      audio.addEventListener("pause", () => setPlaying(false));
      audio.addEventListener("ended", () => {
        setPlaying(false);
        setCurrent(0);
      });
      audio.addEventListener("loadedmetadata", () => {
        if (Number.isFinite(audio.duration)) setDuration((d) => d || audio.duration);
      });
      audioRef.current = audio;

      // The waveform is a nicety: if this browser can't decode the format, it still plays.
      try {
        const ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
        setPeaks(peaksFrom(decoded));
        setRealPeaks(true);
        setDuration(decoded.duration);
        void ctx.close();
      } catch {
        /* keep the placeholder bars */
      }
      setStatus("ready");
      return audio;
    } catch {
      setStatus("error");
      return null;
    }
  }

  async function toggle() {
    const audio = await load();
    if (!audio) return;
    if (audio.paused) await audio.play().catch(() => setStatus("error"));
    else audio.pause();
  }

  async function seek(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const audio = await load();
    if (!audio || !duration) return;
    audio.currentTime = ratio * duration;
    setCurrent(audio.currentTime);
  }

  const progress = duration ? current / duration : 0;
  const hub = variant === "hub";

  return (
    <div
      className={cn(
        "inline-flex max-w-full items-center gap-2 rounded-control border border-border bg-surface py-1 pr-2 pl-1 shadow-2xs",
        hub ? "text-xs" : "mt-1.5 text-[12px]",
      )}
      data-testid="voice-note"
      data-waveform={realPeaks ? "real" : "placeholder"}
    >
      <button
        type="button"
        onClick={toggle}
        disabled={status === "loading"}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
        className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-70"
      >
        {status === "loading" ? (
          <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" />
        ) : playing ? (
          <Pause className="size-3.5 fill-current" />
        ) : (
          <Play className="size-3.5 translate-x-px fill-current" />
        )}
      </button>

      <div
        role="slider"
        tabIndex={0}
        aria-label="Voice note position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(current)}
        aria-valuetext={`${formatTime(current)} of ${formatTime(duration)}`}
        onClick={seek}
        onKeyDown={(e) => {
          const audio = audioRef.current;
          if (!audio || !duration) return;
          if (e.key === "ArrowRight") audio.currentTime = Math.min(duration, audio.currentTime + 2);
          else if (e.key === "ArrowLeft") audio.currentTime = Math.max(0, audio.currentTime - 2);
          else if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            void toggle();
          }
        }}
        className="flex h-7 w-[150px] cursor-pointer items-center gap-[2px] rounded focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none sm:w-[180px]"
      >
        {peaks.map((p, i) => (
          <span
            key={i}
            className={cn(
              "w-[2px] flex-1 rounded-full",
              (i + 0.5) / peaks.length <= progress ? "bg-primary" : "bg-border",
            )}
            style={{ height: `${Math.round(p * 100)}%` }}
          />
        ))}
      </div>

      <span className="w-[34px] shrink-0 text-right text-text-muted tabular-nums">
        {status === "error" ? "Error" : formatTime(playing || current > 0 ? current : duration)}
      </span>
      <a
        href={downloadUrl}
        download
        title="Download voice note"
        className="rounded p-0.5 text-text-muted transition-colors hover:bg-surface-muted hover:text-text"
      >
        <Download className="size-3" />
      </a>
    </div>
  );
}
