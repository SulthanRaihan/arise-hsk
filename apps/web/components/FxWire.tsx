"use client";
/**
 * Loads the Sakuga VFX core and wires its effects to the app's controls by class name, so every page
 * gets the same reactions without each component calling them:
 * - typing in any text field → dust from the caret
 * - primary buttons (.big-pill.dark) → impact + ドン!
 * - picks (chips, segmented buttons, deck tiles, answer chips/options, ratings) → wedges + puff
 * Results (right/wrong, XP) call lib/fx.ts directly where they happen.
 */
import Script from "next/script";
import { useEffect } from "react";
import { caretPoint, dust, impact, pop, themeFx } from "@/lib/fx";

const PICKS = ".chip, .seg button, .deck-tabs button, .deck-tile, .rd-chip, .rd-option, .rd-gap, .rate, .lb-step, .pf-league";

export function FxWire() {
  useEffect(() => {
    let lastDust = 0;
    const onInput = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && ["text", "email", "search", "password"].includes(t.type)))) return;
      const now = performance.now();
      if (now - lastDust < 45) return;
      lastDust = now;
      const p = caretPoint(t);
      dust(p.x, p.y);
    };
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("button, a");
      if (!el || (el as HTMLButtonElement).disabled) return;
      if (el.matches(".big-pill.dark")) impact(el);
      else if (el.matches(PICKS)) pop(el, el.matches(".deck-tile, .rd-chip, .rd-option"));
    };
    document.addEventListener("input", onInput, true);
    document.addEventListener("click", onClick, true);
    return () => { document.removeEventListener("input", onInput, true); document.removeEventListener("click", onClick, true); };
  }, []);
  return <Script src="/sakuga-vfx/core.js" strategy="afterInteractive" onReady={themeFx} />;
}
