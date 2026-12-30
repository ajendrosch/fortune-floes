import type * as Party from "partykit/server";
import { applyAction, createInitialState } from "../shared/engine/reducer";
import { touchPlayerSeen } from "../shared/engine/reducer";
import type { ClientAction, GameState } from "../shared/engine/types";

const AUTO_ACT_AFTER_MS = 45_000;

type IncomingMessage = { type: "action"; action: ClientAction };
type ConnState = { playerId: string };

export default class FortuneFloesRoom implements Party.Server {
  state: GameState | null = null;

  constructor(readonly room: Party.Room) {}

  async ensureState(): Promise<GameState> {
    if (this.state) return this.state;
    const stored = await this.room.storage.get<GameState>("state");
    this.state = stored ?? createInitialState(Date.now() & 0xffffffff);
    return this.state;
  }

  async persist() {
    if (this.state) await this.room.storage.put("state", this.state);
  }

  broadcastState() {
    this.room.broadcast(JSON.stringify({ type: "state", state: this.state }));
  }

  async onConnect(conn: Party.Connection, ctx: Party.ConnectionContext) {
    const url = new URL(ctx.request.url);
    const playerId = url.searchParams.get("playerId") ?? conn.id;
    conn.setState({ playerId } satisfies ConnState);

    const state = await this.ensureState();
    const existingPlayer = state.players.find((p) => p.id === playerId);
    if (existingPlayer) {
      this.state = touchPlayerSeen(state, playerId, true);
      await this.persist();
    }
    conn.send(JSON.stringify({ type: "yourPlayerId", playerId }));
    conn.send(JSON.stringify({ type: "state", state: this.state }));
    this.broadcastState();
  }

  async onMessage(message: string, sender: Party.Connection) {
    let data: IncomingMessage;
    try {
      data = JSON.parse(message);
    } catch {
      return;
    }
    if (data.type !== "action") return;
    const connState = sender.state as ConnState | undefined;
    const playerId = connState?.playerId ?? sender.id;

    const state = await this.ensureState();
    this.state = applyAction(state, playerId, data.action);
    await this.scheduleAlarmIfNeeded();
    await this.persist();
    this.broadcastState();
  }

  async onClose(conn: Party.Connection) {
    const connState = conn.state as ConnState | undefined;
    if (!connState) return;
    const state = await this.ensureState();
    this.state = touchPlayerSeen(state, connState.playerId, false);
    await this.persist();
    this.broadcastState();
  }

  async scheduleAlarmIfNeeded() {
    if (!this.state || this.state.phase !== "playing") return;
    await this.room.storage.setAlarm(Date.now() + AUTO_ACT_AFTER_MS);
  }

  async onAlarm() {
    const state = await this.ensureState();
    if (state.phase !== "playing") return;
    const player = state.players[state.currentPlayerIndex];
    if (!player) return;
    const idleFor = Date.now() - player.lastActionAt;
    if (idleFor < AUTO_ACT_AFTER_MS - 1000) {
      await this.scheduleAlarmIfNeeded();
      return;
    }
    if (state.turnPhase === "awaiting-roll") {
      this.state = applyAction(state, player.id, { type: "ROLL_DICE" });
    } else if (state.turnPhase === "awaiting-shop-decision" && state.pendingDecision?.kind === "buy") {
      this.state = applyAction(state, player.id, { type: "BUY_SHOP", accept: false });
    } else if (state.turnPhase === "awaiting-shop-decision" && state.pendingDecision?.kind === "invest") {
      this.state = applyAction(state, player.id, {
        type: "INVEST_SHOP",
        accept: false,
        squareId: state.pendingDecision.squareId,
        amount: 0,
      });
    } else if (state.turnPhase === "awaiting-debt-settlement") {
      const cheapest = Object.values(state.shops)
        .filter((sh) => sh.ownerId === player.id)
        .sort((a, b) => a.value - b.value)[0];
      if (cheapest) {
        this.state = applyAction(state, player.id, { type: "SELL_SHOP", squareId: cheapest.squareId });
      }
    }
    await this.scheduleAlarmIfNeeded();
    await this.persist();
    this.broadcastState();
  }
}
