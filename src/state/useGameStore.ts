import { useEffect, useMemo, useRef, useState } from "react";
import { connectToRoom } from "../net/partyClient";
import type { ClientAction, GameState } from "@shared/engine/types";

function getOrCreatePlayerId(roomCode: string): string {
  const key = `ff_playerId_${roomCode}`;
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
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
