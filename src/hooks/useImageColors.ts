"use client";

import { useState, useEffect } from "react";

interface ImageColors {
  primary: [number, number, number];
  secondary: [number, number, number];
}

function hashToColor(str: string): [number, number, number] {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const h = ((hash & 0xffff) % 360);
  const s = 50 + ((hash >> 16) & 0xff) % 30;
  const l = 45 + ((hash >> 8) & 0xff) % 20;
  return hslToRgb(h, s, l);
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

export function useImageColors(url: string | null, fallbackSeed: string): ImageColors | null {
  const [colors, setColors] = useState<ImageColors | null>(null);

  useEffect(() => {
    if (!url) {
      const c = hashToColor(fallbackSeed);
      const shift: [number, number, number] = [
        Math.min(255, c[0] + 40),
        Math.max(0, c[1] - 30),
        Math.min(255, c[2] + 20),
      ];
      setColors({ primary: c, secondary: shift });
      return;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      const canvas = document.createElement("canvas");
      const size = 8;
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(img, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;

      const pixels: [number, number, number][] = [];
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 128) continue;
        pixels.push([data[i], data[i + 1], data[i + 2]]);
      }

      if (pixels.length === 0) return;

      pixels.sort((a, b) => saturation(...b) - saturation(...a));

      const primary = pixels[0];
      const secondary = pixels[Math.min(Math.floor(pixels.length * 0.6), pixels.length - 1)];

      setColors({ primary, secondary });
    };

    img.src = url;
  }, [url, fallbackSeed]);

  return colors;
}
