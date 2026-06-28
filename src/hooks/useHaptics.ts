"use client";

import { useWebHaptics } from "web-haptics/react";
import { useCallback } from "react";

export function useHaptics() {
  const { trigger } = useWebHaptics({ debug: process.env.NODE_ENV === "development" });

  const tap = useCallback(() => trigger("nudge"), [trigger]);
  const success = useCallback(() => trigger("success"), [trigger]);
  const error = useCallback(() => trigger("error"), [trigger]);
  const buzz = useCallback(() => trigger("buzz"), [trigger]);

  return { tap, success, error, buzz, trigger };
}
