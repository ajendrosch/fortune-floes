import PartySocket from "partysocket";
import type { ClientAction, GameState } from "@shared/engine/types";

// Falls back to whatever host the page itself was loaded from (so it works the same
// over localhost, a LAN IP, or a deployed domain) unless an explicit host is configured.
const PARTYKIT_HOST = import.meta.env.VITE_PARTYKIT_HOST ?? `${window.location.hostname}:1999`;

export type ServerMessage =
  | { type: "state"; state: GameState }
  | { type: "yourPlayerId"; playerId: string };

export interface ConnectionHandlers {
  onState: (state: GameState) => void;
}

export function connectToRoom(roomCode: string, playerId: string, handlers: ConnectionHandlers) {
  const socket = new PartySocket({
    host: PARTYKIT_HOST,
    room: roomCode,
    query: { playerId },
  });

  socket.addEventListener("message", (event) => {
    const data = JSON.parse(event.data) as ServerMessage;
    if (data.type === "state") handlers.onState(data.state);
  });

  return {
    send(action: ClientAction) {
      socket.send(JSON.stringify({ type: "action", action }));
    },
    close() {
      socket.close();
    },
  };
}
