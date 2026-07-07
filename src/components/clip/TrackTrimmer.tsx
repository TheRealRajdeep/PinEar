"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { motion } from "framer-motion";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft01Icon,
  PlayIcon,
  PauseIcon,
  Tick02Icon,
  VolumeHighIcon,
  VolumeMute02Icon,
} from "@hugeicons/core-free-icons";
import { PlatformBadge } from "./PlatformBadge";
import { formatDuration } from "@/lib/format";
import { useHaptics } from "@/hooks/useHaptics";
import { useWaveform } from "@/hooks/useWaveform";
import type { UnifiedSearchResult } from "@/server/music/types";

interface TrackTrimmerProps {
  track: UnifiedSearchResult;
  initialStartMs?: number;
  initialEndMs?: number;
  initialBars?: number[];
  initialBuffer?: AudioBuffer;
  onConfirm: (startMs: number, endMs: number, audio: HTMLAudioElement | null, bars: number[], audioBuffer: AudioBuffer | null) => void;
  onBack: () => void;
}

const CLIP_DURATIONS = [15, 30, 60] as const;
type ClipDuration = (typeof CLIP_DURATIONS)[number];
const BAR_COUNT = 80;

function closestDuration(ms: number): ClipDuration {
  const sec = ms / 1000;
  return CLIP_DURATIONS.reduce((best, d) => Math.abs(d - sec) < Math.abs(best - sec) ? d : best);
}

export function TrackTrimmer({ track, initialStartMs, initialEndMs, initialBars, initialBuffer, onConfirm, onBack }: TrackTrimmerProps) {
  const totalMs = track.durationMs || 180000;
  const [clipDuration, setClipDuration] = useState<ClipDuration>(
    initialStartMs != null && initialEndMs != null
      ? closestDuration(initialEndMs - initialStartMs)
      : 30
  );
  const [startPercent, setStartPercent] = useState(
    initialStartMs != null ? initialStartMs / totalMs : 0
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);
  const [streamUrl, setStreamUrl] = useState<string | null>(track.previewUrl || null);
  const [loadingStream, setLoadingStream] = useState(false);
  const { tap, success } = useHaptics();

  const waveformRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const dragStartX = useRef(0);
  const dragStartPercent = useRef(0);
  const wasPlayingBeforeDrag = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const animFrameRef = useRef<number>(0);
  const confirmedRef = useRef(false);
  const clipStartSecRef = useRef(0);
  const clipDurationMsRef = useRef(30000);

  const totalDurationMs = track.durationMs || 180000;
  const clipMs = clipDuration * 1000;
  const maxStartPercent = Math.max(0, 1 - clipMs / totalDurationMs);
  const selectionWidth = Math.min(1, clipMs / totalDurationMs);

  const startMs = Math.round(startPercent * totalDurationMs);
  const endMs = Math.min(startMs + clipMs, totalDurationMs);

  const { bars, isAnalyzing, isReady, audioBuffer } = useWaveform(streamUrl, BAR_COUNT, initialBars);
  const [audioLoaded, setAudioLoaded] = useState(false);
  const bothReady = isReady && audioLoaded;

  // Keep refs in sync for the animation loop
  clipStartSecRef.current = startMs / 1000;
  clipDurationMsRef.current = clipMs;

  useEffect(() => {
    if (streamUrl) return;
    const apiUrl = `/api/music/stream-url?platform=${track.platform}&id=${track.externalId}`;

    (async () => {
      try {
        const res = await fetch(apiUrl);
        if (!res.ok) return;
        const data = await res.json();
        if (data?.url) setStreamUrl(data.url);
      } catch {}
    })();
  }, [track.platform, track.externalId, streamUrl]);

  // --- Audio preload: create element early so it buffers while waveform analyzes ---
  useEffect(() => {
    if (!streamUrl) return;
    const currentSrc = audioRef.current?.getAttribute("data-src");
    if (currentSrc === streamUrl) return;

    audioRef.current?.pause();
    cancelAnimationFrame(animFrameRef.current);
    setAudioLoaded(false);

    const a = new Audio();
    a.crossOrigin = "anonymous";
    a.preload = "auto";
    a.setAttribute("data-src", streamUrl);
    a.src = streamUrl;
    audioRef.current = a;

    a.addEventListener("canplay", () => setAudioLoaded(true), { once: true });
    a.load();
  }, [streamUrl]);

  // --- Audio lifecycle ---
  const startAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.muted = isMuted;
    audio.currentTime = clipStartSecRef.current;
    audio.play().catch(() => { });
    setIsPlaying(true);
    setPlayProgress(0);

    const tick = () => {
      if (!audioRef.current) return;
      const elapsed =
        (audioRef.current.currentTime - clipStartSecRef.current) * 1000;

      if (elapsed >= clipDurationMsRef.current || audioRef.current.ended) {
        audioRef.current.currentTime = clipStartSecRef.current;
        audioRef.current.play().catch(() => { });
        setPlayProgress(0);
      } else {
        setPlayProgress(elapsed / clipDurationMsRef.current);
      }
      animFrameRef.current = requestAnimationFrame(tick);
    };
    animFrameRef.current = requestAnimationFrame(tick);
  }, [isMuted]);

  const stopAudio = useCallback(() => {
    audioRef.current?.pause();
    cancelAnimationFrame(animFrameRef.current);
    setIsPlaying(false);
    setPlayProgress(0);
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      stopAudio();
    } else {
      startAudio();
    }
  }, [isPlaying, startAudio, stopAudio]);

  // Auto-play when both waveform + audio are ready (synced launch)
  const hasAutoPlayed = useRef(false);
  useEffect(() => {
    if (bothReady && !hasAutoPlayed.current && !isPlaying) {
      hasAutoPlayed.current = true;
      const totalAnimMs = BAR_COUNT * 8 + 500;
      const timer = setTimeout(() => startAudio(), totalAnimMs);
      return () => clearTimeout(timer);
    }
  }, [bothReady, startAudio, isPlaying]);

  // Seek audio when selection moves — skip during drag (audio is paused)
  useEffect(() => {
    if (isDragging.current) return;
    if (isPlaying && audioRef.current) {
      audioRef.current.currentTime = startMs / 1000;
      setPlayProgress(0);
    }
  }, [startMs, isPlaying]);

  // Update mute state on the audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // Cleanup on unmount — skip pause if user confirmed (audio handed off to parent)
  useEffect(() => {
    return () => {
      if (!confirmedRef.current) {
        audioRef.current?.pause();
      }
      audioRef.current = null;
      cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  // Reset position when duration changes + re-seek audio
  useEffect(() => {
    setStartPercent((prev) => Math.min(prev, maxStartPercent));
  }, [clipDuration, maxStartPercent]);

  // --- Drag handlers ---
  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!waveformRef.current) return;
      isDragging.current = true;
      wasPlayingBeforeDrag.current = isPlaying;
      dragStartX.current = e.clientX;
      dragStartPercent.current = startPercent;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      if (isPlaying) stopAudio();
      tap();
    },
    [startPercent, tap, isPlaying, stopAudio]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!isDragging.current || !waveformRef.current) return;
      const rect = waveformRef.current.getBoundingClientRect();
      const dx = e.clientX - dragStartX.current;
      const dPercent = dx / rect.width;
      const newPercent = Math.max(
        0,
        Math.min(maxStartPercent, dragStartPercent.current + dPercent)
      );
      setStartPercent(newPercent);
    },
    [maxStartPercent]
  );

  const handlePointerUp = useCallback(() => {
    isDragging.current = false;
    if (wasPlayingBeforeDrag.current) {
      wasPlayingBeforeDrag.current = false;
      startAudio();
    }
  }, [startAudio]);

  const handleWaveformClick = useCallback(
    (e: React.MouseEvent) => {
      if (!waveformRef.current) return;
      const rect = waveformRef.current.getBoundingClientRect();
      const clickPercent = (e.clientX - rect.left) / rect.width;
      const centered = clickPercent - selectionWidth / 2;
      setStartPercent(Math.max(0, Math.min(maxStartPercent, centered)));
      tap();
    },
    [maxStartPercent, selectionWidth, tap]
  );

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={() => {
            stopAudio();
            onBack();
          }}
          className="p-2 rounded-xl hover:bg-surface-hover transition-colors cursor-pointer"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={20} />
        </button>
        <h1 className="text-xl font-bold">Pick your clip</h1>
      </div>

      {/* Track info card */}
      <motion.div
        className="flex items-center gap-3 p-4 bg-surface border border-border rounded-2xl mb-6"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="relative w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 bg-surface-hover">
          {track.albumArtUrl ? (
            <img
              src={track.albumArtUrl}
              alt=""
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-accent/10" />
          )}
          {/* Spinning indicator when playing */}
          {isPlaying && (
            <motion.div
              className="absolute inset-0 border-2 border-accent/40 rounded-xl"
              animate={{ opacity: [0.4, 1, 0.4] }}
              transition={{ duration: 1.5, repeat: Infinity }}
            />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-sm truncate">{track.title}</p>
          <p className="text-xs text-muted truncate">{track.artist}</p>
          <div className="mt-1">
            <PlatformBadge platform={track.platform} />
          </div>
        </div>
        {/* Mute/unmute */}
        {(streamUrl || loadingStream) && (
          <button
            onClick={() => {
              tap();
              setIsMuted((m) => !m);
            }}
            className="p-2 rounded-xl hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <HugeiconsIcon
              icon={isMuted ? VolumeMute02Icon : VolumeHighIcon}
              size={18}
              className={isMuted ? "text-muted" : "text-accent"}
            />
          </button>
        )}
      </motion.div>

      {/* Duration selector */}
      <motion.div
        className="flex items-center justify-center gap-2 mb-6"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.1 }}
      >
        {CLIP_DURATIONS.map((d) => (
          <button
            key={d}
            onClick={() => {
              tap();
              setClipDuration(d);
            }}
            className={`relative w-12 h-12 rounded-full font-bold text-sm transition-all cursor-pointer ${clipDuration === d
              ? "text-white"
              : "text-muted bg-surface border border-border hover:border-accent/30"
              }`}
          >
            {clipDuration === d && (
              <motion.div
                className="absolute inset-0 rounded-full bg-accent"
                layoutId="clip-duration"
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
              />
            )}
            <span className="relative z-10">{d}</span>
          </button>
        ))}
        <span className="text-xs text-muted ml-1">sec</span>
      </motion.div>

      {/* Waveform */}
      <motion.div
        className="relative mb-4 select-none touch-none"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
      >
        <div
          ref={waveformRef}
          className="relative h-24 rounded-2xl bg-surface border border-border cursor-pointer"
          onClick={handleWaveformClick}
        >
          {/* Gentle breathing wave — visible while loading */}
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox="0 0 400 96"
            preserveAspectRatio="none"
            style={{
              opacity: bothReady ? 0 : 1,
              transition: "opacity 0.35s ease",
            }}
          >
            <path
              stroke="rgba(139,92,246,0.25)"
              strokeWidth="1.5"
              fill="none"
              strokeLinecap="round"
            >
              <animate
                attributeName="d"
                dur="3s"
                repeatCount="indefinite"
                calcMode="spline"
                keySplines="0.45 0 0.55 1; 0.45 0 0.55 1"
                values={[
                  "M0,48 C50,46 100,43 150,41 C200,39 230,46 280,49 C330,52 370,47 400,48",
                  "M0,48 C50,50 100,53 150,55 C200,57 230,50 280,47 C330,44 370,49 400,48",
                  "M0,48 C50,46 100,43 150,41 C200,39 230,46 280,49 C330,52 370,47 400,48",
                ].join(";")}
              />
            </path>
          </svg>

          {/* Waveform bars */}
          <div className="absolute inset-0 flex items-center justify-between gap-[1px]">
            {bars.map((height, i) => {
              const barLeft = i / BAR_COUNT;
              const barRight = (i + 1) / BAR_COUNT;
              const selEnd = startPercent + selectionWidth;
              const isInSelection =
                barLeft >= startPercent && barRight <= selEnd;
              const isPlayed =
                isPlaying &&
                isInSelection &&
                barLeft <= startPercent + selectionWidth * playProgress;

              return (
                <div
                  key={i}
                  className="flex-1 rounded-full"
                  style={{
                    height: bothReady ? `${height * 80}%` : "2px",
                    opacity: bothReady ? 1 : 0,
                    backgroundColor: isPlayed
                      ? "#a78bfa"
                      : isInSelection
                        ? "#8b5cf6"
                        : "rgba(136,136,136,0.2)",
                    transition: bothReady
                      ? `height 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) ${i * 8}ms, opacity 0.3s ease ${i * 6}ms, background-color 150ms ease`
                      : "none",
                  }}
                />
              );
            })}
          </div>

          {/* Selection overlay */}
          <div
            className="absolute top-0 bottom-0 pointer-events-none"
            style={{
              left: `${startPercent * 100}%`,
              width: `${selectionWidth * 100}%`,
            }}
          >
            <div className="absolute inset-0 bg-accent/5 border border-accent/30 rounded-lg" />
            {/* Corner brackets */}
            {[
              "top-0 left-0 border-t-[3px] border-l-[3px] rounded-tl-lg",
              "top-0 right-0 border-t-[3px] border-r-[3px] rounded-tr-lg",
              "bottom-0 left-0 border-b-[3px] border-l-[3px] rounded-bl-lg",
              "bottom-0 right-0 border-b-[3px] border-r-[3px] rounded-br-lg",
            ].map((pos, i) => (
              <div key={i} className={`absolute w-4 h-4 border-accent ${pos}`}>
                <div
                  className={`absolute w-2 h-2 border-white/80 ${i === 0 ? "top-[3px] left-[3px] border-t border-l rounded-tl-sm" :
                    i === 1 ? "top-[3px] right-[3px] border-t border-r rounded-tr-sm" :
                      i === 2 ? "bottom-[3px] left-[3px] border-b border-l rounded-bl-sm" :
                        "bottom-[3px] right-[3px] border-b border-r rounded-br-sm"
                    }`}
                />
              </div>
            ))}
          </div>

          {/* Playhead line */}
          {isPlaying && (
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white/80 z-20 pointer-events-none"
              style={{
                left: `${(startPercent + selectionWidth * playProgress) * 100}%`,
              }}
            />
          )}

          {/* Drag handle */}
          <div
            className="absolute top-0 bottom-0 z-10 cursor-grab active:cursor-grabbing"
            style={{
              left: `${startPercent * 100}%`,
              width: `${selectionWidth * 100}%`,
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
          </div>
        </div>

        {/* Time labels */}
        <div className="flex justify-between mt-2 px-1">
          <span className="text-[10px] text-muted font-mono">
            {formatDuration(startMs)}
          </span>
          <span className="text-[10px] text-accent font-mono font-semibold">
            {formatDuration(endMs - startMs)}
          </span>
          <span className="text-[10px] text-muted font-mono">
            {formatDuration(endMs)}
          </span>
        </div>
      </motion.div>

      {/* Play/Pause + Confirm */}
      <motion.div
        className="flex gap-3"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        {streamUrl && (
          <button
            onClick={() => {
              tap();
              togglePlay();
            }}
            className="flex items-center justify-center w-12 h-12 rounded-xl bg-surface border border-border
              hover:border-accent/30 transition-all cursor-pointer active:scale-95"
          >
            <HugeiconsIcon
              icon={isPlaying ? PauseIcon : PlayIcon}
              size={20}
              className={isPlaying ? "text-accent" : "text-foreground"}
            />
          </button>
        )}

        <button
          onClick={() => {
            confirmedRef.current = true;
            cancelAnimationFrame(animFrameRef.current);
            success();
            onConfirm(startMs, endMs, audioRef.current, bars, audioBuffer ?? initialBuffer ?? null);
          }}
          className="flex-1 flex items-center justify-center gap-2 bg-accent hover:bg-accent-hover
            text-white font-medium py-3 px-4 rounded-xl active:scale-[0.98] transition-all cursor-pointer"
        >
          <HugeiconsIcon icon={Tick02Icon} size={18} />
          Confirm clip
        </button>
      </motion.div>

      {streamUrl && !bothReady && (
        <p className="text-xs text-muted text-center mt-3 animate-pulse">
          Analyzing waveform...
        </p>
      )}
      {!streamUrl && !loadingStream && (
        <p className="text-xs text-muted text-center mt-3">
          No audio preview available — you can still set timestamps manually
        </p>
      )}
    </div>
  );
}
