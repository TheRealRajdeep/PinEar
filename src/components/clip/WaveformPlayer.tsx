"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { PlayIcon, PauseIcon } from "@hugeicons/core-free-icons";
import { formatDuration } from "@/lib/format";
import { useWaveform } from "@/hooks/useWaveform";

interface WaveformPlayerProps {
  platform: "SOUNDCLOUD" | "YOUTUBE_MUSIC";
  externalId: string;
  startMs: number;
  endMs: number;
  waveformData?: number[] | null;
}

const BAR_COUNT = 50;

let activePlayer: (() => void) | null = null;

export function WaveformPlayer({
  platform,
  externalId,
  startMs,
  endMs,
  waveformData,
}: WaveformPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const animRef = useRef<number>(0);
  const pendingPlayRef = useRef<AbortController | null>(null);
  const fullStopRef = useRef<() => void>(() => {});
  const clipDuration = endMs - startMs;
  const startSec = startMs / 1000;

  const apiUrl = `/api/music/stream-url?platform=${platform}&id=${externalId}`;
  const analyzeUrl = waveformData ? null : `${apiUrl}&proxy=1`;
  const { bars, isReady } = useWaveform(analyzeUrl, BAR_COUNT, waveformData ?? undefined);

  const halt = useCallback(() => {
    pendingPlayRef.current?.abort();
    pendingPlayRef.current = null;
    audioRef.current?.pause();
    cancelAnimationFrame(animRef.current);
    setIsPlaying(false);
    setProgress(0);
    if (activePlayer === fullStopRef.current) activePlayer = null;
  }, []);

  fullStopRef.current = halt;

  const tick = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const elapsed = (audio.currentTime - startSec) * 1000;

    if (elapsed >= clipDuration || audio.ended) {
      halt();
      return;
    }

    setProgress(elapsed / clipDuration);
    animRef.current = requestAnimationFrame(tick);
  }, [startSec, clipDuration, halt]);

  const playAudio = useCallback((url: string) => {
    if (activePlayer && activePlayer !== fullStopRef.current) activePlayer();
    halt();

    const existing = audioRef.current;
    if (!existing || existing.src !== url) {
      existing?.pause();
      existing?.removeAttribute("src");
      existing?.load();
      audioRef.current = new Audio(url);
      audioRef.current.crossOrigin = "anonymous";
      audioRef.current.preload = "auto";
    }

    const audio = audioRef.current;
    if (!audio) return;

    const ac = new AbortController();
    pendingPlayRef.current = ac;

    const play = () => {
      if (ac.signal.aborted) return;
      audio.currentTime = startSec;
      activePlayer = fullStopRef.current;
      audio.play().catch(() => {});
      setIsPlaying(true);
      setProgress(0);
      animRef.current = requestAnimationFrame(tick);
    };

    if (audio.readyState >= 2) {
      play();
    } else {
      audio.addEventListener("canplay", play, { once: true, signal: ac.signal });
    }
  }, [startSec, tick, halt]);

  const togglePlay = useCallback(async () => {
    if (isPlaying) {
      halt();
      return;
    }

    if (resolvedUrl) {
      playAudio(resolvedUrl);
      return;
    }

    try {
      const res = await fetch(apiUrl);
      if (!res.ok) return;
      const data = await res.json();
      if (data?.url) {
        setResolvedUrl(data.url);
        playAudio(data.url);
      }
    } catch {}
  }, [isPlaying, apiUrl, resolvedUrl, playAudio, halt]);

  // Prefetch stream URL when component scrolls into view
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || resolvedUrl) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          observer.disconnect();
          fetch(apiUrl)
            .then((res) => {
              if (!res.ok) return;
              return res.json();
            })
            .then((data) => {
              if (data?.url) {
                setResolvedUrl(data.url);
                // Warm the cache via progressive endpoint (fire-and-forget)
                const progressiveUrl = data.url
                  .replace("/stream?", "/stream/progressive?")
                  .replace("/sc/stream?", "/sc/stream/progressive?");
                if (progressiveUrl !== data.url) {
                  fetch(progressiveUrl).catch(() => {});
                }
                // Pre-create Audio element pointing to the seekable endpoint
                if (!audioRef.current || audioRef.current.src !== data.url) {
                  audioRef.current?.pause();
                  audioRef.current?.removeAttribute("src");
                  audioRef.current?.load();
                  const audio = new Audio(data.url);
                  audio.crossOrigin = "anonymous";
                  audio.preload = "auto";
                  audioRef.current = audio;
                }
              }
            })
            .catch(() => {});
        }
      },
      { threshold: 0.5, rootMargin: "200px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [apiUrl, resolvedUrl]);

  useEffect(() => {
    return () => halt();
  }, [halt]);

  return (
    <div ref={containerRef} className="flex items-center gap-3">
      <button
        onClick={togglePlay}
        className="w-9 h-9 flex-shrink-0 rounded-full bg-accent/10 border border-accent/20
          flex items-center justify-center hover:bg-accent/20 transition-colors cursor-pointer active:scale-95"
      >
        <HugeiconsIcon
          icon={isPlaying ? PauseIcon : PlayIcon}
          size={16}
          className="text-accent"
        />
      </button>

      <div className="flex-1 flex items-center gap-[1px] h-8">
        {bars.map((height, i) => {
          const barPos = i / bars.length;
          const dist = barPos - progress;
          const glowSpan = 4 / bars.length;

          let intensity = 0;
          if (isPlaying) {
            if (dist < 0) {
              intensity = 1;
            } else if (dist < glowSpan) {
              intensity = 1 - dist / glowSpan;
            }
          }

          const scale = isPlaying && Math.abs(dist) < glowSpan * 0.6
            ? 1 + 0.18 * (1 - Math.abs(dist) / (glowSpan * 0.6))
            : 1;

          const r = Math.round(136 + (167 - 136) * intensity);
          const g = Math.round(136 + (139 - 136) * intensity);
          const b = Math.round(136 + (250 - 136) * intensity);
          const a = 0.2 + 0.8 * intensity;

          return (
            <div
              key={i}
              className="flex-1 rounded-full"
              style={{
                height: isReady ? `${height * 100}%` : "2px",
                backgroundColor: isReady
                  ? `rgba(${r},${g},${b},${a})`
                  : "rgba(136,136,136,0.2)",
                transform: `scaleY(${scale})`,
                transition: isReady
                  ? "height 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) " + (i * 6) + "ms, background-color 180ms ease, transform 200ms ease"
                  : "none",
              }}
            />
          );
        })}
      </div>

      <span className="text-[10px] text-muted font-mono flex-shrink-0 w-8 text-right">
        {isPlaying
          ? formatDuration(Math.round(progress * clipDuration))
          : formatDuration(clipDuration)}
      </span>
    </div>
  );
}
