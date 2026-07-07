"use client";

import { useState, useEffect, useRef } from "react";

export function useWaveform(url: string | null, barCount: number, initialBars?: number[]) {
  const [bars, setBars] = useState<number[]>(() =>
    initialBars ?? new Array(barCount).fill(0.08)
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isReady, setIsReady] = useState(!!initialBars);
  const abortRef = useRef<AbortController | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);

  useEffect(() => {
    if (!url || initialBars) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsAnalyzing(true);
    setIsReady(false);

    (async () => {
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error("fetch failed");

        const arrayBuffer = await res.arrayBuffer();
        if (controller.signal.aborted) return;

        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioCtx();
        const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

        // Use the first channel's raw PCM data
        const rawData = audioBuffer.getChannelData(0);
        const samplesPerBar = Math.floor(rawData.length / barCount);
        const amplitudes: number[] = [];

        for (let i = 0; i < barCount; i++) {
          let sum = 0;
          const start = i * samplesPerBar;
          for (let j = start; j < start + samplesPerBar; j++) {
            sum += Math.abs(rawData[j]);
          }
          amplitudes.push(sum / samplesPerBar);
        }

        // Normalize to 0-1 range
        const max = Math.max(...amplitudes);
        const normalized = amplitudes.map((a) =>
          Math.max(0.08, max > 0 ? a / max : 0)
        );

        if (!controller.signal.aborted) {
          audioBufferRef.current = audioBuffer;
          setBars(normalized);
          setIsReady(true);
        }

        await audioCtx.close();
      } catch {
        if (!controller.signal.aborted) {
          const placeholder: number[] = [];
          for (let i = 0; i < barCount; i++) {
            const pos = i / barCount;
            const base = 0.3 + Math.sin(pos * Math.PI) * 0.3;
            const variation = Math.sin(i * 1.7) * 0.15 + Math.sin(i * 3.1) * 0.1;
            placeholder.push(Math.min(1, Math.max(0.08, base + variation)));
          }
          setBars(placeholder);
          setIsReady(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsAnalyzing(false);
        }
      }
    })();

    return () => controller.abort();
  }, [url, barCount]);

  return { bars, isAnalyzing, isReady, audioBuffer: audioBufferRef.current };
}
