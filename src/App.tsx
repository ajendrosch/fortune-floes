import { useEffect, useState } from "react";
import { useGameStore } from "./state/useGameStore";
import Lobby from "./components/Lobby";
import Board from "./components/Board";
import EndScreen from "./components/EndScreen";
import Landing from "./components/Landing";
import MapSelect from "./components/MapSelect";

function readRoomFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get("room");
}

function randomRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 5; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

export default function App() {
  const [roomCode, setRoomCode] = useState<string | null>(() => readRoomFromUrl());
  const [showMapSelect, setShowMapSelect] = useState(false);

  useEffect(() => {
    if (!roomCode) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("room") !== roomCode) {
      params.set("room", roomCode);
      window.history.replaceState(null, "", `?${params.toString()}`);
    }
  }, [roomCode]);

  if (!roomCode) {
    if (showMapSelect) {
      return <MapSelect onConfirm={() => setRoomCode(randomRoomCode())} onBack={() => setShowMapSelect(false)} />;
    }
    return (
      <Landing
        onHost={() => setShowMapSelect(true)}
        onJoin={(code) => setRoomCode(code.toUpperCase())}
      />
    );
  }

  return <GameShell roomCode={roomCode} />;
}

function GameShell({ roomCode }: { roomCode: string }) {
  const { state, playerId, send } = useGameStore(roomCode);

  if (!state) {
    return (
      <div className="centered">
        <p>Connecting to the harbour…</p>
      </div>
    );
  }

  if (state.phase === "lobby") {
    return <Lobby state={state} playerId={playerId} roomCode={roomCode} send={send} />;
  }

  if (state.phase === "ended") {
    return <EndScreen state={state} playerId={playerId} />;
  }

  return <Board state={state} playerId={playerId} send={send} />;
}
