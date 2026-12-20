"use client";

import * as React from "react";
import { apiUrl } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { toFa } from "@/lib/format";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string; message?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function formatVoiceElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return toFa(`${mm}:${ss}`);
}

export interface UseStudioVoiceInputOptions {
  draftId?: string | null;
  onTranscript: (
    text: string,
    meta: { mode: "browser" | "server"; costToman?: number },
  ) => void;
}

export function useStudioVoiceInput({
  draftId,
  onTranscript,
}: UseStudioVoiceInputOptions) {
  const [recording, setRecording] = React.useState(false);
  const [transcribing, setTranscribing] = React.useState(false);
  const [interimText, setInterimText] = React.useState("");
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [supported, setSupported] = React.useState(false);

  const onTranscriptRef = React.useRef(onTranscript);
  const draftIdRef = React.useRef(draftId);
  React.useEffect(() => {
    onTranscriptRef.current = onTranscript;
    draftIdRef.current = draftId;
  }, [onTranscript, draftId]);

  React.useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const hasSpeech = Boolean(getSpeechRecognitionCtor());
      const hasMedia =
        typeof navigator !== "undefined" &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== "undefined";
      setSupported(hasSpeech || hasMedia);
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  const recRef = React.useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const timerRef = React.useRef<number | null>(null);
  const restartTimerRef = React.useRef<number | null>(null);
  const stopGraceTimerRef = React.useRef<number | null>(null);
  const chunksRef = React.useRef<BlobPart[]>([]);
  const committedPartsRef = React.useRef<string[]>([]);
  const sessionFinalsRef = React.useRef<string[]>([]);
  const interimRef = React.useRef("");
  const isRecordingRef = React.useRef(false);
  const fatalSpeechErrorRef = React.useRef(false);
  const cancelledRef = React.useRef(false);
  const deliveredRef = React.useRef(false);
  const waitingStopSpeechRef = React.useRef(false);
  const mediaStoppedBlobRef = React.useRef<Blob | null>(null);

  const clearTimer = React.useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearRestartTimer = React.useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const clearStopGraceTimer = React.useCallback(() => {
    if (stopGraceTimerRef.current !== null) {
      window.clearTimeout(stopGraceTimerRef.current);
      stopGraceTimerRef.current = null;
    }
  }, []);

  const composeFullTranscript = React.useCallback((liveOverride?: string) => {
    const live = liveOverride !== undefined ? liveOverride : interimRef.current;
    return [...committedPartsRef.current, ...sessionFinalsRef.current, live]
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }, []);

  const flushCurrentSessionToCommitted = React.useCallback(() => {
    const piece = [...sessionFinalsRef.current, interimRef.current]
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (piece) {
      committedPartsRef.current.push(piece);
    }
    sessionFinalsRef.current = [];
    interimRef.current = "";
  }, []);

  const stopTracks = React.useCallback(() => {
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
  }, []);

  const cleanupAll = React.useCallback(() => {
    isRecordingRef.current = false;
    waitingStopSpeechRef.current = false;
    mediaStoppedBlobRef.current = null;
    clearTimer();
    clearRestartTimer();
    clearStopGraceTimer();
    if (recRef.current) {
      try {
        recRef.current.abort();
      } catch {
        // ignore
      }
      recRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    stopTracks();
  }, [clearRestartTimer, clearStopGraceTimer, clearTimer, stopTracks]);

  React.useEffect(() => cleanupAll, [cleanupAll]);

  const deliverBrowserTranscript = React.useCallback(() => {
    if (deliveredRef.current || cancelledRef.current) return false;
    const combined = composeFullTranscript();
    if (!combined) return false;
    deliveredRef.current = true;
    onTranscriptRef.current(combined, { mode: "browser" });
    return true;
  }, [composeFullTranscript]);

  const uploadAudioFallback = React.useCallback(async (blob: Blob) => {
    if (deliveredRef.current || cancelledRef.current || blob.size === 0) return;
    setTranscribing(true);
    try {
      const form = new FormData();
      const mime = (blob.type || "audio/webm").toLowerCase();
      const ext = mime.includes("mp4") || mime.includes("m4a")
        ? "mp4"
        : mime.includes("ogg")
          ? "ogg"
          : mime.includes("wav")
            ? "wav"
            : mime.includes("mpeg") || mime.includes("mp3")
              ? "mp3"
              : "webm";
      form.append("file", blob, `voice-${Date.now()}.${ext}`);
      if (draftIdRef.current) {
        form.append("draftId", draftIdRef.current);
      }
      const token = useAuthStore.getState().token;
      const res = await fetch(`${apiUrl()}/studio-agent/transcribe`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const json = (await res.json().catch(() => ({}))) as {
        text?: string;
        costToman?: number;
        message?: string;
      };
      if (!res.ok) {
        throw new Error(json?.message || "تبدیل صوت به متن انجام نشد.");
      }
      const text = typeof json.text === "string" ? json.text.trim() : "";
      if (!text) {
        setError("صدای واضحی تشخیص داده نشد؛ لطفاً دوباره ضبط کنید.");
        return;
      }
      deliveredRef.current = true;
      onTranscriptRef.current(text, {
        mode: "server",
        costToman: typeof json.costToman === "number" ? json.costToman : undefined,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "خطا در ارسال صوت به سرور",
      );
    } finally {
      setTranscribing(false);
    }
  }, []);

  const finalizeStopDelivery = React.useCallback(
    (fallbackBlob: Blob | null) => {
      if (deliveredRef.current || cancelledRef.current) return;
      waitingStopSpeechRef.current = false;
      clearStopGraceTimer();
      setInterimText("");
      if (deliverBrowserTranscript()) {
        mediaStoppedBlobRef.current = null;
        return;
      }
      if (fallbackBlob && fallbackBlob.size > 0) {
        mediaStoppedBlobRef.current = null;
        void uploadAudioFallback(fallbackBlob);
      } else if (!recorderRef.current) {
        setError("صدایی دریافت نشد؛ لطفاً واضح‌تر صحبت کنید.");
      }
    },
    [clearStopGraceTimer, deliverBrowserTranscript, uploadAudioFallback],
  );

  const start = React.useCallback(async () => {
    if (recording || transcribing) return;
    setError(null);
    setInterimText("");
    setElapsedSeconds(0);
    committedPartsRef.current = [];
    sessionFinalsRef.current = [];
    interimRef.current = "";
    chunksRef.current = [];
    fatalSpeechErrorRef.current = false;
    cancelledRef.current = false;
    deliveredRef.current = false;
    waitingStopSpeechRef.current = false;
    mediaStoppedBlobRef.current = null;
    clearRestartTimer();
    clearStopGraceTimer();

    const SpeechCtor = getSpeechRecognitionCtor();
    const canMedia =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";

    if (!SpeechCtor && !canMedia) {
      setError("مرورگر شما از میکروفون یا تبدیل گفتار پشتیبانی نمی‌کند.");
      return;
    }

    isRecordingRef.current = true;
    let mediaStarted = false;

    function launchSpeechSession(): boolean {
      if (!SpeechCtor || !isRecordingRef.current || cancelledRef.current) {
        return false;
      }
      try {
        const rec = new SpeechCtor();
        rec.lang = "fa-IR";
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        rec.onresult = (ev) => {
          const finals: string[] = [];
          let live = "";
          for (let i = 0; i < ev.results.length; i++) {
            const item = ev.results[i];
            const txt = item?.[0]?.transcript?.trim() || "";
            if (!txt) continue;
            if (item.isFinal) {
              finals.push(txt);
            } else {
              live += (live ? " " : "") + txt;
            }
          }
          if (finals.length > 0) {
            sessionFinalsRef.current = finals;
          }
          interimRef.current = live;
          setInterimText(composeFullTranscript(live));
        };
        rec.onerror = (ev) => {
          const code = ev.error || "";
          if (
            code === "not-allowed" ||
            code === "service-not-allowed" ||
            code === "audio-capture"
          ) {
            fatalSpeechErrorRef.current = true;
            if (!mediaStarted) {
              setError("دسترسی به میکروفون داده نشد.");
            }
          }
        };
        rec.onend = () => {
          flushCurrentSessionToCommitted();
          recRef.current = null;
          if (waitingStopSpeechRef.current) {
            // Final trailing words from async browser SpeechRecognition.onend just arrived
            if (!recorderRef.current || mediaStoppedBlobRef.current !== null) {
              finalizeStopDelivery(mediaStoppedBlobRef.current);
            }
            return;
          }
          if (
            isRecordingRef.current &&
            !cancelledRef.current &&
            !fatalSpeechErrorRef.current
          ) {
            clearRestartTimer();
            restartTimerRef.current = window.setTimeout(() => {
              restartTimerRef.current = null;
              launchSpeechSession();
            }, 100);
          }
        };
        rec.start();
        recRef.current = rec;
        return true;
      } catch {
        recRef.current = null;
        return false;
      }
    }

    const speechStarted = SpeechCtor ? launchSpeechSession() : false;

    if (canMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const preferredMimes = [
          "audio/webm;codecs=opus",
          "audio/webm",
          "audio/mp4",
          "audio/ogg",
        ];
        const mimeType =
          typeof MediaRecorder.isTypeSupported === "function"
            ? preferredMimes.find((m) => MediaRecorder.isTypeSupported(m))
            : undefined;
        const recorder = new MediaRecorder(
          stream,
          mimeType ? { mimeType } : undefined,
        );
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          const mime = recorder.mimeType || mimeType || "audio/webm";
          const blob = new Blob(chunksRef.current, { type: mime });
          stopTracks();
          recorderRef.current = null;
          if (cancelledRef.current) return;
          if (waitingStopSpeechRef.current && recRef.current !== null) {
            // Wait briefly for browser SpeechRecognition.onend to flush trailing words
            mediaStoppedBlobRef.current = blob;
            return;
          }
          finalizeStopDelivery(blob);
        };
        recorder.start(1000);
        recorderRef.current = recorder;
        mediaStarted = true;
      } catch {
        stopTracks();
        if (!speechStarted) {
          isRecordingRef.current = false;
          setError("امکان دسترسی به میکروفون وجود ندارد.");
          return;
        }
      }
    }

    if (!speechStarted && !mediaStarted) {
      isRecordingRef.current = false;
      setError("امکان شروع ضبط صدا وجود ندارد.");
      return;
    }

    setRecording(true);
    clearTimer();
    timerRef.current = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
  }, [
    clearRestartTimer,
    clearStopGraceTimer,
    clearTimer,
    composeFullTranscript,
    finalizeStopDelivery,
    flushCurrentSessionToCommitted,
    recording,
    stopTracks,
    transcribing,
  ]);

  const stop = React.useCallback(() => {
    if (!recording) return;
    isRecordingRef.current = false;
    clearTimer();
    clearRestartTimer();
    setRecording(false);

    if (recRef.current) {
      waitingStopSpeechRef.current = true;
      try {
        recRef.current.stop();
      } catch {
        recRef.current = null;
      }
    }

    const speechStillFlushing =
      waitingStopSpeechRef.current && recRef.current !== null;

    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        stopTracks();
        recorderRef.current = null;
        if (!speechStillFlushing) {
          finalizeStopDelivery(null);
          return;
        }
      }
    } else if (!speechStillFlushing) {
      stopTracks();
      finalizeStopDelivery(null);
      return;
    } else {
      stopTracks();
    }

    if (speechStillFlushing) {
      clearStopGraceTimer();
      stopGraceTimerRef.current = window.setTimeout(() => {
        stopGraceTimerRef.current = null;
        if (waitingStopSpeechRef.current && !deliveredRef.current) {
          flushCurrentSessionToCommitted();
          finalizeStopDelivery(mediaStoppedBlobRef.current);
        }
      }, 350);
    }
  }, [
    clearRestartTimer,
    clearStopGraceTimer,
    clearTimer,
    finalizeStopDelivery,
    flushCurrentSessionToCommitted,
    recording,
    stopTracks,
  ]);

  const cancel = React.useCallback(() => {
    isRecordingRef.current = false;
    cancelledRef.current = true;
    waitingStopSpeechRef.current = false;
    mediaStoppedBlobRef.current = null;
    clearTimer();
    clearRestartTimer();
    clearStopGraceTimer();
    setRecording(false);
    setInterimText("");
    setElapsedSeconds(0);
    cleanupAll();
  }, [cleanupAll, clearRestartTimer, clearStopGraceTimer, clearTimer]);

  const clearError = React.useCallback(() => setError(null), []);

  return {
    supported,
    recording,
    transcribing,
    interimText,
    elapsedSeconds,
    error,
    clearError,
    start,
    stop,
    cancel,
  };
}
