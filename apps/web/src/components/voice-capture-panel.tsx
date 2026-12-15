"use client";

import * as React from "react";
import { Loader2, Mic, Square, Trash2, Upload, Volume2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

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
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

export interface VoiceCaptureSubmitPayload {
  transcript: string;
  audioFile: File | null;
  saveAudio: boolean;
}

export interface VoiceCapturePanelProps {
  placeholder?: string;
  submitLabel?: string;
  busy?: boolean;
  allowAudioStorage?: boolean;
  retentionDays?: number;
  initialTranscript?: string;
  onSubmit: (payload: VoiceCaptureSubmitPayload) => Promise<void> | void;
  className?: string;
}

/**
 * پنل مشترک ضبط و دریافت صوت در کاردو (قرارها، CRM، سفارش‌ها و وظایف).
 *
 * پیش‌فرض امن: فقط متن استخراج و ارسال می‌شود؛ ذخیرهٔ فایل صوتی روی سرور
 * تنها در صورت تیک‌زدن صریح کاربر و فعال‌بودن تنظیمات سرور انجام می‌گیرد.
 */
export function VoiceCapturePanel({
  placeholder = "مثال: سه‌شنبه هفته بعد ساعت چهار عصر با آقای احمدی برای اندازه‌گیری کابینت قرار بذار، دو ساعت قبل هم یادآوری کن",
  submitLabel = "تحلیل و استخراج خودکار",
  busy = false,
  allowAudioStorage = true,
  retentionDays = 30,
  initialTranscript = "",
  onSubmit,
  className,
}: VoiceCapturePanelProps) {
  const [transcript, setTranscript] = React.useState(initialTranscript);
  const [interimText, setInterimText] = React.useState("");
  const [audioFile, setAudioFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [recording, setRecording] = React.useState(false);
  const [saveAudio, setSaveAudio] = React.useState(false);
  const [micError, setMicError] = React.useState<string | null>(null);

  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const recognitionRef = React.useRef<SpeechRecognitionLike | null>(null);
  const chunksRef = React.useRef<BlobPart[]>([]);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const stopMediaResources = React.useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore recognition stop errors
    }
    recognitionRef.current = null;

    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore recorder stop errors
      }
    }
    recorderRef.current = null;

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setRecording(false);
    setInterimText("");
  }, []);

  React.useEffect(() => {
    return () => {
      stopMediaResources();
    };
  }, [stopMediaResources]);

  React.useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const attachAudio = (file: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setAudioFile(file);
    setPreviewUrl(file ? URL.createObjectURL(file) : null);
    if (!file) {
      setSaveAudio(false);
    }
  };

  const startRecording = async () => {
    setMicError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicError("مرورگر امکان دسترسی به میکروفن را نمی‌دهد؛ متن یا فایل صوتی را انتخاب کنید.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType =
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : undefined;
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size > 0) {
          const file = new File([blob], `voice-${Date.now()}.webm`, {
            type: blob.type || "audio/webm",
          });
          attachAudio(file);
        }
        for (const track of stream.getTracks()) track.stop();
        streamRef.current = null;
      };
      recorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);

      const SpeechCtor =
        (window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionLike;
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }).SpeechRecognition ??
        (window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }).webkitSpeechRecognition;

      if (SpeechCtor) {
        try {
          const recognition = new SpeechCtor();
          recognition.lang = "fa-IR";
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.onresult = (event) => {
            let finalAddition = "";
            let interim = "";
            for (let i = event.resultIndex; i < event.results.length; i += 1) {
              const res = event.results[i];
              const text = res?.[0]?.transcript?.trim() ?? "";
              if (!text) continue;
              if (res.isFinal) {
                finalAddition += (finalAddition ? " " : "") + text;
              } else {
                interim += (interim ? " " : "") + text;
              }
            }
            if (finalAddition) {
              setTranscript((prev) => [prev.trim(), finalAddition].filter(Boolean).join(" "));
            }
            setInterimText(interim);
          };
          recognition.onerror = () => {
            // اگر تبدیل گفتار مرورگر خطا بدهد، فایل صوتی همچنان ضبط می‌شود.
          };
          recognition.start();
          recognitionRef.current = recognition;
        } catch {
          recognitionRef.current = null;
        }
      }
    } catch {
      setMicError("دسترسی به میکروفن تأیید نشد؛ می‌توانید متن را بنویسید یا فایل صوتی آپلود کنید.");
      stopMediaResources();
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    if (file) {
      setMicError(null);
      attachAudio(file);
    }
    event.target.value = "";
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const combinedTranscript = [transcript.trim(), interimText.trim()].filter(Boolean).join(" ").trim();
    if (!combinedTranscript && !audioFile) return;
    await onSubmit({
      transcript: combinedTranscript,
      audioFile,
      saveAudio: Boolean(allowAudioStorage && audioFile && saveAudio),
    });
  };

  return (
    <form onSubmit={handleSubmit} className={cn("space-y-3", className)} dir="rtl">
      <div className="flex flex-wrap items-center gap-2">
        {recording ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={stopMediaResources}
            className="gap-1.5"
          >
            <Square className="size-3.5" /> توقف ضبط
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={startRecording}
            disabled={busy}
            className="gap-1.5"
          >
            <Mic className="size-4 text-primary" /> شروع ضبط صوتی
          </Button>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy || recording}
          className="gap-1.5"
        >
          <Upload className="size-3.5" /> انتخاب فایل صوتی
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          onChange={handleFileChange}
          className="hidden"
          aria-label="آپلود فایل صوتی"
        />

        {recording && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive">
            <span className="size-2 animate-pulse rounded-full bg-destructive" />
            در حال شنیدن…
          </span>
        )}
      </div>

      {micError && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
          {micError}
        </p>
      )}

      {previewUrl && audioFile && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
          <Volume2 className="size-4 shrink-0 text-muted-foreground" />
          <audio controls src={previewUrl} className="h-8 min-w-0 flex-1" />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-destructive"
            onClick={() => attachAudio(null)}
            aria-label="حذف فایل صوتی"
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      )}

      <label className="flex flex-col gap-1 text-xs">
        <span className="font-medium text-muted-foreground">متن گفتار یا دستور فارسی (قابل ویرایش)</span>
        <Textarea
          rows={3}
          value={interimText ? `${transcript} ${interimText}`.trim() : transcript}
          onChange={(event) => {
            setInterimText("");
            setTranscript(event.target.value);
          }}
          placeholder={placeholder}
        />
      </label>

      <label
        className={cn(
          "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs",
          !allowAudioStorage || !audioFile ? "opacity-70" : "cursor-pointer",
        )}
      >
        <Checkbox
          checked={saveAudio}
          disabled={!allowAudioStorage || !audioFile}
          onCheckedChange={(checked) => setSaveAudio(Boolean(checked))}
          className="mt-0.5"
        />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">ذخیرهٔ فایل صوتی روی سرور (اختیاری)</span>
          <span className="text-[11px] text-muted-foreground">
            {!allowAudioStorage
              ? "ذخیرهٔ فایل صوتی در تنظیمات غیرفعال شده است؛ فقط متن ذخیره می‌شود."
              : audioFile
                ? `به‌صورت پیش‌فرض فقط متن ذخیره می‌شود. با انتخاب این گزینه، صوت تا ${retentionDays.toLocaleString("fa-IR")} روز با دسترسی محدود نگهداری می‌شود.`
                : "برای نگهداری صوت روی سرور، ابتدا صدا را ضبط یا فایل صوتی انتخاب کنید."}
          </span>
        </span>
      </label>

      <div className="flex justify-end">
        <Button
          type="submit"
          size="sm"
          disabled={busy || (!transcript.trim() && !interimText.trim() && !audioFile)}
        >
          {busy && <Loader2 className="me-1.5 size-4 animate-spin" />}
          {busy ? "در حال پردازش…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
