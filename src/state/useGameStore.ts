import { useEffect, useMemo, useRef, useState } from "react";
import { connectToRoom } from "../net/partyClient";
import type { ClientAction, GameState } from "@shared/engine/types";

function generateId(): string {
  // crypto.randomUUID() only exists in secure contexts (https, or http://localhost) —
  // joining over a plain http://<lan-ip> URL (e.g. a friend on the same WiFi) needs a fallback.
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    try {
      return crypto.randomUUID();
    } catch {
      // fall through to the manual id below
    }
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function getOrCreatePlayerId(roomCode: string): string {
  const key = `ff_playerId_${roomCode}`;
  let id = localStorage.getItem(key);
  if (!id) {
    id = generateId();
    localStorage.setItem(key, id);
  }
  return id;
}

export function useGameStore(roomCode: string) {
  const [state, setState] = useState<GameState | null>(null);
  const playerId = useMemo(() => getOrCreatePlayerId(roomCode), [roomCode]);
  const connRef = useRef<ReturnType<typeof connectToRoom> | null>(null);

  useEffect(() => {
    const conn = connectToRoom(roomCode, playerId, { onState: setState });
    connRef.current = conn;
    return () => conn.close();
  }, [roomCode, playerId]);

  function send(action: ClientAction) {
    connRef.current?.send(action);
  }

  return { state, playerId, send };
}
