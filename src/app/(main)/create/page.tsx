"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { SongSearch } from "@/components/clip/SongSearch";
import { TrackTrimmer } from "@/components/clip/TrackTrimmer";
import { ClipPublisher } from "@/components/clip/ClipPublisher";
import type { UnifiedSearchResult } from "@/server/music/types";

interface SelectedTrack extends UnifiedSearchResult {
  startMs: number;
  endMs: number;
  waveformBars?: number[];
}

const STEPS = ["search", "trim", "publish"] as const;
type Step = (typeof STEPS)[number];

interface MuffledAudio {
  audio: HTMLAudioElement;
  ctx: AudioContext;
  gain: GainNode;
  filter: BiquadFilterNode;
}

function muffleAudio(audio: HTMLAudioElement): MuffledAudio {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  const source = ctx.createMediaElementSource(audio);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 350;
  filter.Q.value = 0.5;
  const gain = ctx.createGain();
  gain.gain.value = 1.0;

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  // iOS starts AudioContext suspended — resume it and re-trigger playback
  // so audio routes through the Web Audio graph instead of going silent
  if (ctx.state === "suspended") {
    ctx.resume().then(() => {
      audio.play().catch(() => {});
    });
  }

  return { audio, ctx, gain, filter };
}

export default function CreatePage() {
  const [step, setStep] = useState<Step>("search");
  const [selectedTracks, setSelectedTracks] = useState<SelectedTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<UnifiedSearchResult | null>(
    null
  );
  const muffledRef = useRef<MuffledAudio | null>(null);

  const stopBackgroundAudio = useCallback(() => {
    const m = muffledRef.current;
    if (!m) return;
    const { gain, audio, ctx } = m;
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.3);
    setTimeout(() => {
      audio.pause();
      ctx.close();
      muffledRef.current = null;
    }, 350);
  }, []);

  useEffect(() => {
    return () => {
      if (muffledRef.current) {
        muffledRef.current.audio.pause();
        muffledRef.current.ctx.close();
        muffledRef.current = null;
      }
    };
  }, []);

  const handleSelectSong = (track: UnifiedSearchResult) => {
    setCurrentTrack(track);
    setStep("trim");
  };

  const handleTrimConfirm = (startMs: number, endMs: number, audio: HTMLAudioElement | null, bars: number[]) => {
    if (!currentTrack) return;

    if (audio) {
      muffledRef.current = muffleAudio(audio);
    }

    setSelectedTracks((prev) => [
      ...prev,
      { ...currentTrack, startMs, endMs, waveformBars: bars },
    ]);
    setCurrentTrack(null);
    setStep("publish");
  };

  const handleAddAnother = () => {
    stopBackgroundAudio();
    setCurrentTrack(null);
    setStep("search");
  };

  const handleRemoveTrack = (index: number) => {
    setSelectedTracks((prev) => prev.filter((_, i) => i !== index));
    if (selectedTracks.length <= 1) {
      stopBackgroundAudio();
      setStep("search");
    }
  };

  const handleBack = () => {
    if (step === "trim") {
      setCurrentTrack(null);
      setStep("search");
    } else if (step === "publish") {
      stopBackgroundAudio();
      if (selectedTracks.length === 0) {
        setStep("search");
      } else {
        const last = selectedTracks[selectedTracks.length - 1];
        setSelectedTracks((prev) => prev.slice(0, -1));
        setCurrentTrack(last);
        setStep("trim");
      }
    }
  };

  return (
    <div className="min-h-[80vh]">
      <AnimatePresence mode="wait">
        {step === "search" && (
          <motion.div
            key="search"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2 }}
          >
            <SongSearch
              onSelect={handleSelectSong}
              existingTracks={selectedTracks}
            />
          </motion.div>
        )}

        {step === "trim" && currentTrack && (
          <motion.div
            key="trim"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.2 }}
          >
            <TrackTrimmer
              track={currentTrack}
              initialStartMs={(currentTrack as SelectedTrack).startMs}
              initialEndMs={(currentTrack as SelectedTrack).endMs}
              initialBars={(currentTrack as SelectedTrack).waveformBars}
              onConfirm={handleTrimConfirm}
              onBack={handleBack}
            />
          </motion.div>
        )}

        {step === "publish" && (
          <motion.div
            key="publish"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.2 }}
          >
            <ClipPublisher
              tracks={selectedTracks}
              onAddAnother={handleAddAnother}
              onRemoveTrack={handleRemoveTrack}
              onBack={handleBack}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
