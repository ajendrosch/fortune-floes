import { BOARD, BOARD_LENGTH } from "@shared/engine/board";
import type { StaticSquare } from "@shared/engine/types";
import PenguinGlyph from "./PenguinGlyph";
import { useHoppingPosition } from "../hooks/useHoppingPosition";

export default function BoardToken({
  position,
  color,
  isMe,
  bankrupt,
  offsetDx,
  offsetDy,
  tileCenter,
}: {
  position: number;
  color: string;
  isMe: boolean;
  bankrupt: boolean;
  offsetDx: number;
  offsetDy: number;
  tileCenter: (sq: StaticSquare) => { x: number; y: number };
}) {
  const { renderPosition, hopKey } = useHoppingPosition(position, BOARD_LENGTH);
  const sq = BOARD[((renderPosition % BOARD_LENGTH) + BOARD_LENGTH) % BOARD_LENGTH];
  const center = tileCenter(sq);

  return (
    <g
      className={`token${isMe ? " token-me" : ""}`}
      style={{
        transform: `translate(${center.x + offsetDx}px, ${center.y + offsetDy}px)`,
        transition: "transform 0.16s ease-out",
      }}
    >
      {isMe && <circle r={3.6} fill="none" stroke="#fde047" strokeWidth={0.8} />}
      <g key={hopKey} className="token-hop">
        <g transform="scale(0.45)">
          <PenguinGlyph color={color} faded={bankrupt} />
        </g>
      </g>
    </g>
  );
}
