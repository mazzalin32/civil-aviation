"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";

const METER_BARS = 18;

const CANDIDATE_MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/ogg"];

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return CANDIDATE_MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
}

function formatElapsed(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Click to record, click again to stop — the recording is handed to `onRecorded` as a File,
 *  ready to drop straight into the same attachment list a picked file would go into. */
export function VoiceRecorder({
  onRecorded,
  buttonClassName = "grid size-11 shrink-0 place-items-center rounded-control",
  iconClassName = "size-4",
}: {
  onRecorded: (file: File) => void;
  buttonClassName?: string;
  iconClassName?: string;
}) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Live waves while recording: an analyser on the mic stream feeds the bars below.
  const [levels, setLevels] = useState<number[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const frameRef = useRef<number | null>(null);

  function stopMeter() {
    if (frameRef.current) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    void audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setLevels([]);
  }

  function startMeter(stream: MediaStream) {
    try {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      audioCtxRef.current = ctx;
      const buf = new Uint8Array(analyser.fftSize);
      let last = 0;
      const tick = (t: number) => {
        // ~12 updates a second is plenty, and keeps re-renders cheap.
        if (t - last > 80) {
          last = t;
          analyser.getByteTimeDomainData(buf);
          let peak = 0;
          for (const v of buf) peak = Math.max(peak, Math.abs(v - 128) / 128);
          setLevels((prev) => [...prev, Math.min(1, peak * 2.5)].slice(-METER_BARS));
        }
        frameRef.current = requestAnimationFrame(tick);
      };
      frameRef.current = requestAnimationFrame(tick);
    } catch {
      /* no meter — recording still works */
    }
  }

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      void audioCtxRef.current?.close().catch(() => {});
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function start() {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Voice notes aren't supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: mimeType ?? "audio/webm" });
        if (blob.size > 0) {
          const ext = mimeType?.includes("ogg") ? "ogg" : "webm";
          onRecorded(new File([blob], `Voice note.${ext}`, { type: blob.type }));
        }
      };
      recorder.start();
      recorderRef.current = recorder;
      startMeter(stream);
      setRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    } catch {
      toast.error("Microphone access was denied. Allow it in your browser to record a voice note.");
    }
  }

  function stop() {
    recorderRef.current?.stop();
    recorderRef.current = null;
    stopMeter();
    setRecording(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={recording ? stop : start}
        className={cn(
          buttonClassName,
          "text-text-muted transition-colors hover:bg-surface-muted hover:text-text",
          recording &&
            "bg-danger-soft text-danger hover:bg-danger-soft motion-safe:animate-pulse motion-reduce:animate-none",
        )}
        aria-label={recording ? "Stop recording" : "Record a voice note"}
        title={recording ? `Recording ${formatElapsed(elapsed)} — click to stop` : "Record a voice note"}
      >
        {recording ? <Square className={cn(iconClassName, "fill-current")} /> : <Mic className={iconClassName} />}
      </button>
      {recording && (
        <span
          className="inline-flex shrink-0 items-center gap-2 self-center text-[12px] text-danger tabular-nums"
          aria-live="polite"
          data-testid="recording-meter"
        >
          <span className="flex h-6 w-[72px] items-center gap-[2px]" aria-hidden="true">
            {Array.from({ length: METER_BARS }, (_, i) => {
              const level = levels[i - (METER_BARS - levels.length)] ?? 0;
              return (
                <span
                  key={i}
                  className="w-[2px] flex-1 rounded-full bg-danger"
                  style={{ height: `${Math.max(10, Math.round(level * 100))}%` }}
                />
              );
            })}
          </span>
          {formatElapsed(elapsed)}
        </span>
      )}
    </>
  );
}
