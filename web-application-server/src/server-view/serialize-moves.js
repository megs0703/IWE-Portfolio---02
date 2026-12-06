// Server view for the move rouetes Portfolio 2: turns moves and the
// positions after them into plain objects for Response.json()
import { serializeBoard } from "./serialize.js";

// A move as from: e7  to: e8 promotion: q   (promotion null if none).
export function serializeMove({ from, to, promotion }) {
  return { from, to, promotion };
}

// A list of  a moves
export function serializeMoves(moves) {
  return moves.map(serializeMove);
}

// The position after a move; the whole board as in Tutorial 2,
// plus whether the side to move is in check and the game status.
export function serializePosition({ board, inCheck, status }) {
  return { ...serializeBoard(board), inCheck, status };
}

// The answer of /api/move: whether the move is legael and, if so, the board after it.
export function serializeMoveResult(move, result) {
  if (!result.legal) return { legal: false, move: serializeMove(move) };
  return { legal: true, move: serializeMove(move), board: serializePosition(result) };
}

// The answer of /api/engine-move: the engine's move and the board after it.
export function serializeEngineMove(result) {
  return { move: serializeMove(result.move), board: serializePosition(result) };
}