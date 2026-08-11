"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Track } from "@/lib/subsonic/types";
import { nextIndex, prevIndex, type QueueState } from "./queue";

type PlayerApi = {
  current: Track | null;
  playing: boolean;
  progressSec: number;
  state: QueueState;
  play(tracks: Track[], startAt?: number, origin?: string): void;
  toggle(): void;
  next(): void;
  prev(): void;
  seek(sec: number): void;
  setShuffle(value: boolean): void;
  cycleRepeat(): void;
};

const PlayerContext = createContext<PlayerApi | null>(null);

/**
 * O elemento `<audio>` vive aqui, não nas páginas: é o que faz a música
 * continuar tocando ao navegar entre telas.
 */
export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<QueueState>({ tracks: [], index: 0, shuffle: false, repeat: "off" });
  const [playing, setPlaying] = useState(false);
  const [progressSec, setProgressSec] = useState(0);
  const current = state.tracks[state.index] ?? null;

  if (typeof window !== "undefined" && !audioRef.current) {
    audioRef.current = new Audio();
  }

  const advance = useCallback(() => {
    setState((previous) => {
      const target = nextIndex(previous);
      if (target === null) {
        setPlaying(false);
        return previous;
      }
      return { ...previous, index: target };
    });
  }, []);

  useEffect(() => {
    const element = audioRef.current;
    if (!element) return;
    const onTime = () => setProgressSec(element.currentTime);
    element.addEventListener("timeupdate", onTime);
    element.addEventListener("ended", advance);
    return () => {
      element.removeEventListener("timeupdate", onTime);
      element.removeEventListener("ended", advance);
    };
  }, [advance]);

  useEffect(() => {
    const element = audioRef.current;
    if (!element || !current) return;
    element.src = current.streamUrl;
    setProgressSec(0);
    void element
      .play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false));

    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artist,
      });
    }
  }, [current]);

  const play = useCallback((tracks: Track[], startAt = 0, origin?: string) => {
    setState((previous) => ({ ...previous, tracks, index: startAt, origin }));
  }, []);

  const toggle = useCallback(() => {
    const element = audioRef.current;
    if (!element) return;
    if (element.paused) void element.play().then(() => setPlaying(true));
    else {
      element.pause();
      setPlaying(false);
    }
  }, []);

  const next = useCallback(() => advance(), [advance]);
  const prev = useCallback(() => setState((previous) => ({ ...previous, index: prevIndex(previous) })), []);
  const seek = useCallback((sec: number) => {
    const element = audioRef.current;
    if (element) element.currentTime = sec;
  }, []);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.setActionHandler("play", toggle);
    navigator.mediaSession.setActionHandler("pause", toggle);
    navigator.mediaSession.setActionHandler("nexttrack", next);
    navigator.mediaSession.setActionHandler("previoustrack", prev);
  }, [toggle, next, prev]);

  return (
    <PlayerContext.Provider
      value={{
        current,
        playing,
        progressSec,
        state,
        play,
        toggle,
        next,
        prev,
        seek,
        setShuffle: (value) => setState((previous) => ({ ...previous, shuffle: value })),
        cycleRepeat: () =>
          setState((previous) => ({
            ...previous,
            repeat: previous.repeat === "off" ? "all" : previous.repeat === "all" ? "one" : "off",
          })),
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerApi {
  const context = useContext(PlayerContext);
  if (!context) throw new Error("usePlayer precisa do PlayerProvider");
  return context;
}
