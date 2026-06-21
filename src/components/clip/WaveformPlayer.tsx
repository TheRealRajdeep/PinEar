"use client";

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { PlayIcon, PauseIcon } from "@hugeicons/core-free-icons";
import { formatDuration } from "@/lib/format";

interface WaveformPlayerProps {
  platform: "SOUNDCLOUD" | "YOUTUBE_MUSIC";
  externalId: string;
  startMs: number;
  endMs: number;
}

const BAR_COUNT = 50;

let activePlayer: (() => void) | null = null;

function generateBars(seed: string): number[] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const bars: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    hash = ((hash * 1103515245 + 12345) & 0x7fffffff);
    const pos = i / BAR_COUNT;
    const base = 0.3 + Math.sin(pos * Math.PI) * 0.25;
    const noise = (hash % 100) / 100 * 0.35;
    bars.push(Math.min(1, Math.max(0.1, base + noise)));
  }
  return bars;
}

export function WaveformPlayer({
  platform,
  externalId,
  startMs,
  endMs,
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

  const bars = useMemo(() => generateBars(`${platform}-${externalId}`), [platform, externalId]);

  const apiUrl = `/api/music/stream-url?platform=${platform}&id=${externalId}`;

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

    if (!audioRef.current) {
      audioRef.current = new Audio(url);
      audioRef.current.preload = "auto";
    }

    const audio = audioRef.current;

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
      audio.load();
    }
  }, [startSec, tick, halt]);

  const togglePlay = useCallback(async () => {
    if (isPlaying) {
      halt();
      return;
    }

    if (platform === "YOUTUBE_MUSIC") {
      playAudio(`${apiUrl}&proxy=1`);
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
  }, [isPlaying, platform, apiUrl, resolvedUrl, playAudio, halt]);

  useEffect(() => {
    return () => halt();
  }, [halt]);

  return (
    <div className="flex items-center gap-3">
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
          const barProgress = i / BAR_COUNT;
          const isPlayed = isPlaying && barProgress <= progress;

          return (
            <div
              key={i}
              className="flex-1 rounded-full transition-colors duration-100"
              style={{
                height: `${height * 100}%`,
                backgroundColor: isPlayed
                  ? "#a78bfa"
                  : "rgba(136,136,136,0.2)",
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
