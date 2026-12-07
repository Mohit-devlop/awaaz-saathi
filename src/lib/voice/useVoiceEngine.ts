"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getLanguageOption } from "@/lib/constants/languages";
import { LanguageCode, NoiseEnvironment } from "@/types";

export type VoicePhase =
  | "idle"
  | "requesting_permission"
  | "listening"
  | "processing"
  | "speaking";

export type MicPermissionState = "unknown" | "granted" | "denied" | "prompt";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  }
}

export interface VoiceEngineOptions {
  language: LanguageCode;
  noiseEnvironment: NoiseEnvironment;
  speechRate?: number;
  serverSttAvailable?: boolean;
  onFinalTranscript: (transcript: string, confidence: number) => void;
  onError?: (message: string) => void;
}

export function useVoiceEngine(options: VoiceEngineOptions) {
  const [phase, setPhase] = useState<VoicePhase>("idle");
  const [permission, setPermission] = useState<MicPermissionState>("unknown");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [micSignalActive, setMicSignalActive] = useState(false);
  const [waveformLevels, setWaveformLevels] = useState<number[]>(() =>
    Array.from({ length: 28 }, () => 0.12)
  );
  const [speechSupported, setSpeechSupported] = useState(true);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [activeSpeechLang, setActiveSpeechLang] = useState<string>("hi-IN");
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  useEffect(() => {
    if (phase !== "listening") {
      setRecordingSeconds(0);
      return;
    }
    const startMs = Date.now();
    const timer = setInterval(() => {
      setRecordingSeconds(Math.floor((Date.now() - startMs) / 1000));
    }, 500);
    return () => clearInterval(timer);
  }, [phase]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const finalBufferRef = useRef<string>("");
  const interimBufferRef = useRef<string>("");
  const confidenceRef = useRef<number>(0.9);
  const discardOnEndRef = useRef<boolean>(false);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retriedWithoutStreamRef = useRef<boolean>(false);
  const autoLangFallbackTriedRef = useRef<boolean>(false);
  const micHadSignalRef = useRef<boolean>(false);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const phaseRef = useRef<VoicePhase>(phase);
  phaseRef.current = phase;

  useEffect(() => {
    const hasSpeech =
      typeof window !== "undefined" &&
      Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    setSpeechSupported(hasSpeech);
    setTtsSupported(typeof window !== "undefined" && "speechSynthesis" in window);

    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "microphone" as PermissionName })
        .then((status) => {
          setPermission(status.state as MicPermissionState);
          status.onchange = () => setPermission(status.state as MicPermissionState);
        })
        .catch(() => {
          setPermission("unknown");
        });
    }
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopAudioVisuals = useCallback(() => {
    clearSilenceTimer();
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setMicSignalActive(false);
    setWaveformLevels(Array.from({ length: 28 }, () => 0.12));
  }, [clearSilenceTimer]);

  useEffect(() => {
    return () => {
      discardOnEndRef.current = true;
      recognitionRef.current?.abort();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
        mediaRecorderRef.current = null;
      }
      stopAudioVisuals();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopAudioVisuals]);

  const startWaveformAnalyser = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      throw new Error("SECURE_CONTEXT_REQUIRED");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    mediaStreamRef.current = stream;
    setPermission("granted");

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      await ctx.resume().catch(() => undefined);
    }
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteFrequencyData(dataArray);
      const bars: number[] = [];
      let peak = 0;
      for (let i = 0; i < 28; i++) {
        const val = dataArray[i % dataArray.length] ?? 0;
        if (val > peak) peak = val;
        const normalized = Math.max(0.1, Math.min(1, val / 160));
        bars.push(normalized);
      }
      if (peak > 12) {
        micHadSignalRef.current = true;
        setMicSignalActive(true);
      }
      setWaveformLevels(bars);
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
    return stream;
  }, []);

  const stopRecorderAndCollectBlob = useCallback(async (): Promise<Blob | null> => {
    const rec = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (rec && rec.state !== "inactive") {
      await new Promise<void>((resolve) => {
        rec.onstop = () => resolve();
        rec.onerror = () => resolve();
        try {
          rec.stop();
        } catch {
          resolve();
        }
      });
    }
    const chunks = audioChunksRef.current;
    audioChunksRef.current = [];
    if (!chunks || chunks.length === 0) return null;
    return new Blob(chunks, { type: rec?.mimeType || "audio/webm" });
  }, []);

  const uploadRecordedAudioToServerSTT = useCallback(
    async (langBcp47: string, preCollectedBlob?: Blob | null): Promise<boolean> => {
      if (!optionsRef.current.serverSttAvailable) {
        audioChunksRef.current = [];
        return false;
      }
      const blob = preCollectedBlob ?? (await stopRecorderAndCollectBlob());
      if (!blob || blob.size < 600) return false;

      setPhase("processing");
      try {
        const ext = blob.type.includes("mp4")
          ? "mp4"
          : blob.type.includes("ogg")
          ? "ogg"
          : blob.type.includes("wav")
          ? "wav"
          : "webm";
        const fd = new FormData();
        fd.append("audio", blob, `speech.${ext}`);
        fd.append("language", langBcp47);
        const res = await fetch("/api/ai/stt", { method: "POST", body: fd });
        const data = (await res.json().catch(() => ({}))) as {
          transcript?: string;
          error?: string;
        };
        if (res.ok && data.transcript?.trim()) {
          optionsRef.current.onFinalTranscript(data.transcript.trim(), 0.9);
          return true;
        }
        setPhase("idle");
        return false;
      } catch {
        setPhase("idle");
        return false;
      }
    },
    [stopRecorderAndCollectBlob]
  );

  const stopListening = useCallback(() => {
    clearSilenceTimer();
    discardOnEndRef.current = false;

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        const buffered = (
          finalBufferRef.current.trim() || interimBufferRef.current.trim()
        ).trim();
        stopAudioVisuals();
        setPhase("idle");
        if (buffered) {
          setInterimTranscript("");
          optionsRef.current.onFinalTranscript(buffered, confidenceRef.current);
        }
      }
    } else if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === "recording"
    ) {
      mediaRecorderRef.current.stop();
    } else {
      stopAudioVisuals();
      setPhase("idle");
    }
  }, [clearSilenceTimer, stopAudioVisuals]);

  const cancelListening = useCallback(() => {
    clearSilenceTimer();
    discardOnEndRef.current = true;
    finalBufferRef.current = "";
    interimBufferRef.current = "";
    audioChunksRef.current = [];
    setInterimTranscript("");

    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try {
        rec.abort();
      } catch {
        // ignore
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
      mediaRecorderRef.current = null;
    }
    stopAudioVisuals();
    setPhase("idle");
  }, [clearSilenceTimer, stopAudioVisuals]);

  const startRecognitionSession = useCallback(
    (langBcp47: string, stream: MediaStream | null) => {
      setActiveSpeechLang(langBcp47);
      const SpeechRec =
        window.SpeechRecognition || window.webkitSpeechRecognition;

      if (!SpeechRec) {
        if (
          stream &&
          optionsRef.current.serverSttAvailable &&
          typeof MediaRecorder !== "undefined"
        ) {
          audioChunksRef.current = [];
          const recorder = new MediaRecorder(stream);
          mediaRecorderRef.current = recorder;
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
          };
          recorder.onstop = async () => {
            const chunks = audioChunksRef.current;
            audioChunksRef.current = [];
            mediaRecorderRef.current = null;
            const blob =
              chunks.length > 0
                ? new Blob(chunks, { type: recorder.mimeType || "audio/webm" })
                : null;
            stopAudioVisuals();
            const ok = await uploadRecordedAudioToServerSTT(langBcp47, blob);
            if (!ok) {
              setPhase("idle");
              optionsRef.current.onError?.(
                "Could not transcribe audio. Please speak clearly or type below."
              );
            }
          };
          recorder.start(250);
          setPhase("listening");
          return;
        }

        stopAudioVisuals();
        setPhase("idle");
        optionsRef.current.onError?.(
          "This browser does not support Web Speech Recognition. Use Google Chrome / Microsoft Edge on HTTPS, or type your question below."
        );
        return;
      }

      if (
        stream &&
        optionsRef.current.serverSttAvailable &&
        typeof MediaRecorder !== "undefined" &&
        (!mediaRecorderRef.current || mediaRecorderRef.current.state === "inactive")
      ) {
        try {
          audioChunksRef.current = [];
          const rec = new MediaRecorder(stream);
          mediaRecorderRef.current = rec;
          rec.ondataavailable = (ev) => {
            if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
          };
          rec.start(250);
        } catch {
          mediaRecorderRef.current = null;
        }
      }

      const recognition = new SpeechRec();
      recognitionRef.current = recognition;
      recognition.lang = langBcp47;
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        if (recognitionRef.current !== recognition) return;
        setPhase("listening");
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        if (recognitionRef.current !== recognition) return;
        let interim = "";
        let finalChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          // Pick first non-empty alternative
          let chosen: SpeechRecognitionAlternativeLike | undefined;
          for (let a = 0; a < (res.length || 1); a++) {
            if (res[a]?.transcript?.trim()) {
              chosen = res[a];
              break;
            }
          }
          if (!chosen) continue;

          if (res.isFinal) {
            finalChunk += chosen.transcript + " ";
            if (typeof chosen.confidence === "number" && chosen.confidence > 0) {
              confidenceRef.current = chosen.confidence;
            }
          } else {
            interim += chosen.transcript;
          }
        }

        if (finalChunk) {
          finalBufferRef.current = (
            finalBufferRef.current +
            " " +
            finalChunk
          ).trim();
        }
        interimBufferRef.current = (
          finalBufferRef.current +
          " " +
          interim
        ).trim();
        setInterimTranscript(interimBufferRef.current);

        // Auto-stop ~2.0 seconds after user finishes speaking
        clearSilenceTimer();
        if (interimBufferRef.current) {
          silenceTimerRef.current = setTimeout(() => {
            try {
              recognition.stop();
            } catch {
              // ignore
            }
          }, 2000);
        }
      };

      recognition.onerror = async (event: SpeechRecognitionErrorEventLike) => {
        if (recognitionRef.current !== recognition) return;
        clearSilenceTimer();

        // Windows exclusive mic driver fix: release getUserMedia stream and retry solo
        if (
          event.error === "audio-capture" &&
          stream &&
          !retriedWithoutStreamRef.current
        ) {
          retriedWithoutStreamRef.current = true;
          await stopRecorderAndCollectBlob();
          stopAudioVisuals();
          startRecognitionSession(langBcp47, null);
          return;
        }

        // In Auto mode, if hi-IN fails with language-not-supported, fall back seamlessly to en-IN
        if (
          event.error === "language-not-supported" &&
          optionsRef.current.language === "auto" &&
          !autoLangFallbackTriedRef.current
        ) {
          autoLangFallbackTriedRef.current = true;
          startRecognitionSession("en-IN", stream);
          return;
        }

        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          discardOnEndRef.current = true;
          await stopRecorderAndCollectBlob();
          stopAudioVisuals();
          setPermission("denied");
          setPhase("idle");
          optionsRef.current.onError?.(
            "Microphone permission was blocked. Please allow microphone access in your browser site settings and try again."
          );
        } else if (event.error === "network") {
          discardOnEndRef.current = true;
          const recordedBlob = await stopRecorderAndCollectBlob();
          stopAudioVisuals();
          const usedServer = await uploadRecordedAudioToServerSTT(langBcp47, recordedBlob);
          if (!usedServer) {
            setPhase("idle");
            optionsRef.current.onError?.(
              "Speech-to-text could not reach the recognition service. Check your internet connection or type your question below."
            );
          }
        } else if (event.error === "no-speech") {
          const captured = (
            finalBufferRef.current.trim() || interimBufferRef.current.trim()
          ).trim();
          if (!captured) {
            discardOnEndRef.current = true;
            const recordedBlob = await stopRecorderAndCollectBlob();
            stopAudioVisuals();
            // In Auto mode, if hi-IN heard silence even though mic detected sound, try server STT if available
            const usedServer = await uploadRecordedAudioToServerSTT(langBcp47, recordedBlob);
            if (!usedServer) {
              setPhase("idle");
              optionsRef.current.onError?.(
                micHadSignalRef.current
                  ? "Your microphone heard audio, but Speech-to-Text returned empty text. Try tapping your exact spoken language pill above (e.g. ગુજરાતી, हिन्दी, English) and speak clearly."
                  : "No microphone audio detected. Check your device microphone / mute switch and try again."
              );
            }
          }
        } else if (event.error !== "aborted") {
          discardOnEndRef.current = true;
          await stopRecorderAndCollectBlob();
          stopAudioVisuals();
          setPhase("idle");
          optionsRef.current.onError?.(
            `Speech recognition error (${event.error}). Try selecting your spoken language pill above or typing below.`
          );
        }
      };

      recognition.onend = async () => {
        if (recognitionRef.current !== recognition) return;
        recognitionRef.current = null;
        clearSilenceTimer();

        const shouldDiscard = discardOnEndRef.current;
        discardOnEndRef.current = false;

        const text = (
          finalBufferRef.current.trim() || interimBufferRef.current.trim()
        ).trim();
        finalBufferRef.current = "";
        interimBufferRef.current = "";
        setInterimTranscript("");

        if (!shouldDiscard && !text && micHadSignalRef.current) {
          const recordedBlob = await stopRecorderAndCollectBlob();
          stopAudioVisuals();
          const usedServer = await uploadRecordedAudioToServerSTT(langBcp47, recordedBlob);
          if (!usedServer) {
            setPhase("idle");
            optionsRef.current.onError?.(
              "Awaaz sunai di par speech-to-text convert nahi ho paya. Upar apni exact language (e.g. हिन्दी / ગુજરાતી / English) chunein ya Chrome browser mein try karein."
            );
          }
          return;
        }

        await stopRecorderAndCollectBlob();
        stopAudioVisuals();
        setPhase("idle");

        if (!shouldDiscard && text) {
          optionsRef.current.onFinalTranscript(text, confidenceRef.current);
        }
      };

      try {
        recognition.start();
      } catch {
        recognitionRef.current = null;
        void stopRecorderAndCollectBlob();
        stopAudioVisuals();
        setPhase("idle");
      }
    },
    [
      clearSilenceTimer,
      stopAudioVisuals,
      stopRecorderAndCollectBlob,
      uploadRecordedAudioToServerSTT,
    ]
  );

  const startListening = useCallback(async () => {
    if (
      phaseRef.current === "listening" ||
      phaseRef.current === "requesting_permission"
    ) {
      stopListening();
      return;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    discardOnEndRef.current = false;
    retriedWithoutStreamRef.current = false;
    autoLangFallbackTriedRef.current = false;
    micHadSignalRef.current = false;
    finalBufferRef.current = "";
    interimBufferRef.current = "";
    confidenceRef.current = 0.88;
    setInterimTranscript("");
    setPhase("requesting_permission");

    let stream: MediaStream | null = null;
    try {
      stream = await startWaveformAnalyser();
    } catch (err) {
      const isHttpsError =
        err instanceof Error && err.message === "SECURE_CONTEXT_REQUIRED";
      if (!isHttpsError) {
        setPermission("denied");
      }
      setPhase("idle");
      optionsRef.current.onError?.(
        isHttpsError
          ? "Mobile browsers require HTTPS (or localhost) to access the microphone. Use the live HTTPS link or type your question below."
          : "Microphone permission was denied or no microphone device was found. Allow microphone access in your browser settings or type your question below."
      );
      return;
    }

    const langOpt = getLanguageOption(optionsRef.current.language);
    startRecognitionSession(langOpt.bcp47, stream);
  }, [startRecognitionSession, startWaveformAnalyser, stopListening]);

  const speakText = useCallback(
    (text: string, bcp47Lang = "hi-IN", onFinished?: () => void) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        onFinished?.();
        return;
      }
      const clean = text.replace(/\[DEMO MODE\]/gi, "").trim();
      if (!clean) {
        onFinished?.();
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.lang = bcp47Lang;
      utterance.rate = optionsRef.current.speechRate ?? 0.96;

      const voices = window.speechSynthesis.getVoices();
      const exact = voices.find(
        (v) => v.lang.toLowerCase() === bcp47Lang.toLowerCase()
      );
      const prefix = voices.find((v) =>
        v.lang.toLowerCase().startsWith(bcp47Lang.split("-")[0].toLowerCase())
      );
      const indianFallback = voices.find((v) =>
        v.lang.toLowerCase().includes("-in")
      );
      if (exact || prefix || indianFallback) {
        utterance.voice = exact || prefix || indianFallback || null;
      }

      utterance.onstart = () => setPhase("speaking");
      utterance.onend = () => {
        setPhase("idle");
        onFinished?.();
      };
      utterance.onerror = () => {
        setPhase("idle");
        onFinished?.();
      };

      window.speechSynthesis.speak(utterance);
    },
    []
  );

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPhase((prev) => (prev === "speaking" ? "idle" : prev));
  }, []);

  return {
    phase,
    setPhase,
    permission,
    interimTranscript,
    micSignalActive,
    waveformLevels,
    speechSupported,
    ttsSupported,
    activeSpeechLang,
    recordingSeconds,
    startListening,
    stopListening,
    cancelListening,
    speakText,
    stopSpeaking,
  };
}
