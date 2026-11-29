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
  0: SpeechRecognitionAlternativeLike;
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

  const optionsRef = useRef(options);
  optionsRef.current = options;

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
      stopAudioVisuals();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopAudioVisuals]);

  const startWaveformAnalyser = useCallback(async () => {
    const env = optionsRef.current.noiseEnvironment;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: env !== "quiet" ? true : true,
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
        const normalized = Math.max(0.1, Math.min(1, val / 170));
        bars.push(normalized);
      }
      if (peak > 14) {
        setMicSignalActive(true);
      }
      setWaveformLevels(bars);
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
    return stream;
  }, []);

  const uploadRecordedAudioToServerSTT = useCallback(
    async (langBcp47: string): Promise<boolean> => {
      if (!optionsRef.current.serverSttAvailable) return false;
      const chunks = audioChunksRef.current;
      if (!chunks || chunks.length === 0) return false;
      const blob = new Blob(chunks, { type: "audio/webm" });
      if (blob.size < 600) return false;

      setPhase("processing");
      try {
        const fd = new FormData();
        fd.append("audio", blob, "speech.webm");
        fd.append("language", langBcp47);
        const res = await fetch("/api/ai/stt", { method: "POST", body: fd });
        const data = (await res.json()) as { transcript?: string; error?: string };
        if (res.ok && data.transcript?.trim()) {
          optionsRef.current.onFinalTranscript(data.transcript.trim(), 0.9);
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        setPhase("idle");
      }
    },
    []
  );

  const stopListening = useCallback(() => {
    clearSilenceTimer();
    // Keep discardOnEndRef = false so whatever interim/final text was spoken gets submitted!
    discardOnEndRef.current = false;

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // If already stopped, submit buffered text manually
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

  const startRecognitionSession = useCallback(
    (langBcp47: string, stream: MediaStream | null) => {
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
            stopAudioVisuals();
            const ok = await uploadRecordedAudioToServerSTT(langBcp47);
            if (!ok) {
              setPhase("idle");
              optionsRef.current.onError?.(
                "Could not transcribe audio. Please speak clearly or type below."
              );
            }
          };
          recorder.start();
          setPhase("listening");
          return;
        }

        stopAudioVisuals();
        setPhase("idle");
        optionsRef.current.onError?.(
          "Your current browser does not support Web Speech Recognition. Please open http://localhost:3005 in Google Chrome or Microsoft Edge (or configure GEMINI_API_KEY / OPENAI_API_KEY in .env.local for server audio transcription)."
        );
        return;
      }

      // Optionally record backup audio in parallel if server STT is configured
      if (
        stream &&
        optionsRef.current.serverSttAvailable &&
        typeof MediaRecorder !== "undefined"
      ) {
        try {
          audioChunksRef.current = [];
          const rec = new MediaRecorder(stream);
          mediaRecorderRef.current = rec;
          rec.ondataavailable = (ev) => {
            if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
          };
          rec.start();
        } catch {
          mediaRecorderRef.current = null;
        }
      }

      const recognition = new SpeechRec();
      recognitionRef.current = recognition;
      recognition.lang = langBcp47;
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setPhase("listening");
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = "";
        let finalChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const alt = res[0];
          if (!alt) continue;
          if (res.isFinal) {
            finalChunk += alt.transcript + " ";
            if (typeof alt.confidence === "number" && alt.confidence > 0) {
              confidenceRef.current = alt.confidence;
            }
          } else {
            interim += alt.transcript;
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

        // Auto-stop ~2.2 seconds after the user finishes speaking
        clearSilenceTimer();
        if (interimBufferRef.current) {
          silenceTimerRef.current = setTimeout(() => {
            try {
              recognition.stop();
            } catch {
              // ignore
            }
          }, 2200);
        }
      };

      recognition.onerror = async (event: SpeechRecognitionErrorEventLike) => {
        clearSilenceTimer();

        // Windows mic lock fix: if getUserMedia clashed with SpeechRecognition, release stream and retry solo
        if (
          event.error === "audio-capture" &&
          stream &&
          !retriedWithoutStreamRef.current
        ) {
          retriedWithoutStreamRef.current = true;
          stopAudioVisuals();
          startRecognitionSession(langBcp47, null);
          return;
        }

        if (
          mediaRecorderRef.current &&
          mediaRecorderRef.current.state === "recording"
        ) {
          mediaRecorderRef.current.stop();
        }

        stopAudioVisuals();

        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          discardOnEndRef.current = true;
          setPermission("denied");
          setPhase("idle");
          optionsRef.current.onError?.(
            "Microphone or speech service permission was blocked by this browser. If you are using an embedded preview or Brave, open http://localhost:3005 in Google Chrome or Microsoft Edge."
          );
        } else if (event.error === "network") {
          discardOnEndRef.current = true;
          // Try server STT fallback if available
          const usedServer = await uploadRecordedAudioToServerSTT(langBcp47);
          if (!usedServer) {
            setPhase("idle");
            optionsRef.current.onError?.(
              "Browser Web Speech service could not reach the speech recognition server ('network' error). Use Google Chrome with internet access on http://localhost:3005, or add GEMINI_API_KEY / OPENAI_API_KEY in .env.local for direct server-side multilingual speech recognition."
            );
          }
        } else if (event.error === "no-speech") {
          // Only report no-speech if nothing was captured yet
          const captured = (
            finalBufferRef.current.trim() || interimBufferRef.current.trim()
          ).trim();
          if (!captured) {
            discardOnEndRef.current = true;
            setPhase("idle");
            optionsRef.current.onError?.(
              "No speech was detected. Please check your microphone input in Windows Settings, speak clearly near the mic, or select your exact spoken language pill above."
            );
          }
        } else if (event.error !== "aborted") {
          discardOnEndRef.current = true;
          setPhase("idle");
          optionsRef.current.onError?.(
            `Speech recognition error (${event.error}). Try selecting your spoken language (e.g. Hindi or Gujarati) or type your message below.`
          );
        }
      };

      recognition.onend = () => {
        clearSilenceTimer();
        if (
          mediaRecorderRef.current &&
          mediaRecorderRef.current.state === "recording"
        ) {
          try {
            mediaRecorderRef.current.stop();
          } catch {
            // ignore
          }
        }
        stopAudioVisuals();
        const text = (
          finalBufferRef.current.trim() || interimBufferRef.current.trim()
        ).trim();
        finalBufferRef.current = "";
        interimBufferRef.current = "";
        setInterimTranscript("");
        setPhase("idle");

        if (!discardOnEndRef.current && text) {
          optionsRef.current.onFinalTranscript(text, confidenceRef.current);
        }
        discardOnEndRef.current = false;
      };

      try {
        recognition.start();
      } catch {
        stopAudioVisuals();
        setPhase("idle");
      }
    },
    [clearSilenceTimer, stopAudioVisuals, uploadRecordedAudioToServerSTT]
  );

  const startListening = useCallback(async () => {
    if (phase === "listening" || phase === "requesting_permission") {
      stopListening();
      return;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    discardOnEndRef.current = false;
    retriedWithoutStreamRef.current = false;
    finalBufferRef.current = "";
    interimBufferRef.current = "";
    confidenceRef.current = 0.88;
    setInterimTranscript("");
    setPhase("requesting_permission");

    let stream: MediaStream | null = null;
    try {
      stream = await startWaveformAnalyser();
    } catch {
      setPermission("denied");
      setPhase("idle");
      optionsRef.current.onError?.(
        "Microphone permission was denied or no microphone device was found. Allow microphone access in your browser address bar or type your question below."
      );
      return;
    }

    const langOpt = getLanguageOption(optionsRef.current.language);
    setActiveSpeechLang(langOpt.bcp47);
    startRecognitionSession(langOpt.bcp47, stream);
  }, [phase, startRecognitionSession, startWaveformAnalyser, stopListening]);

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
    startListening,
    stopListening,
    speakText,
    stopSpeaking,
  };
}
