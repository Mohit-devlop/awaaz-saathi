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
  const confidenceRef = useRef<number>(0.9);
  const manualStopRef = useRef<boolean>(false);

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

  const stopAudioVisuals = useCallback(() => {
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
    setWaveformLevels(Array.from({ length: 28 }, () => 0.12));
  }, []);

  useEffect(() => {
    return () => {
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

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    source.connect(analyser);

    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteFrequencyData(dataArray);
      const bars: number[] = [];
      for (let i = 0; i < 28; i++) {
        const val = dataArray[i % dataArray.length] ?? 0;
        const normalized = Math.max(0.1, Math.min(1, val / 190));
        bars.push(normalized);
      }
      setWaveformLevels(bars);
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
    return stream;
  }, []);

  const stopListening = useCallback(() => {
    manualStopRef.current = true;
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop error if already ended
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    stopAudioVisuals();
    setPhase("idle");
  }, [stopAudioVisuals]);

  const startListening = useCallback(async () => {
    if (phase === "listening" || phase === "requesting_permission") {
      stopListening();
      return;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    manualStopRef.current = false;
    finalBufferRef.current = "";
    confidenceRef.current = 0.88;
    setInterimTranscript("");
    setPhase("requesting_permission");

    let stream: MediaStream;
    try {
      stream = await startWaveformAnalyser();
    } catch {
      setPermission("denied");
      setPhase("idle");
      optionsRef.current.onError?.(
        "Microphone permission was denied or unavailable. Please allow microphone access in your browser bar or type your question below."
      );
      return;
    }

    const langOpt = getLanguageOption(optionsRef.current.language);
    setActiveSpeechLang(langOpt.bcp47);

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRec) {
      // Fallback: Record audio blob if server Whisper STT is available
      if (optionsRef.current.serverSttAvailable && typeof MediaRecorder !== "undefined") {
        audioChunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          stopAudioVisuals();
          const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
          if (blob.size < 500) {
            setPhase("idle");
            return;
          }
          setPhase("processing");
          try {
            const fd = new FormData();
            fd.append("audio", blob, "speech.webm");
            fd.append("language", langOpt.bcp47);
            const res = await fetch("/api/ai/stt", { method: "POST", body: fd });
            const data = (await res.json()) as { transcript?: string; error?: string };
            if (res.ok && data.transcript) {
              optionsRef.current.onFinalTranscript(data.transcript, 0.85);
            } else {
              optionsRef.current.onError?.(
                data.error || "Could not transcribe audio on server."
              );
            }
          } catch {
            optionsRef.current.onError?.("Network error while transcribing audio.");
          } finally {
            setPhase("idle");
          }
        };
        recorder.start();
        setPhase("listening");
        return;
      }

      stopAudioVisuals();
      setPhase("idle");
      optionsRef.current.onError?.(
        "Live browser speech recognition works best in Google Chrome or Microsoft Edge. You can also type your message below."
      );
      return;
    }

    const recognition = new SpeechRec();
    recognitionRef.current = recognition;
    recognition.lang = langOpt.bcp47;
    recognition.interimResults = true;
    recognition.continuous = false;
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
        finalBufferRef.current = (finalBufferRef.current + " " + finalChunk).trim();
      }
      setInterimTranscript((finalBufferRef.current + " " + interim).trim());
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      stopAudioVisuals();
      setPhase("idle");
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setPermission("denied");
        optionsRef.current.onError?.(
          "Microphone access blocked. Please enable microphone permission in browser settings."
        );
      } else if (event.error === "no-speech") {
        optionsRef.current.onFinalTranscript("", 0.1);
      } else if (event.error !== "aborted") {
        optionsRef.current.onError?.(
          `Speech recognition paused (${event.error}). Please try again or type your message.`
        );
      }
    };

    recognition.onend = () => {
      stopAudioVisuals();
      const text = finalBufferRef.current.trim() || interimTranscript.trim();
      setInterimTranscript("");
      if (!manualStopRef.current && text) {
        setPhase("idle");
        optionsRef.current.onFinalTranscript(text, confidenceRef.current);
      } else if (!manualStopRef.current && !text) {
        setPhase("idle");
      } else {
        setPhase("idle");
      }
    };

    try {
      recognition.start();
    } catch {
      stopAudioVisuals();
      setPhase("idle");
    }
  }, [interimTranscript, phase, startWaveformAnalyser, stopAudioVisuals, stopListening]);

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
      const indianFallback = voices.find((v) => v.lang.toLowerCase().includes("-in"));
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
