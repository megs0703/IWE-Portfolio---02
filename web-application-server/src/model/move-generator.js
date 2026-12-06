import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";

const definition = protoLoader.loadSync(`${import.meta.dir}/../../../proto/move_generator.proto`, {
  enums: String,
  defaults: true,
  oneofs: true,
});
const { MoveGenerator } = grpc.loadPackageDefinition(definition).chess.movegen.v1;

const client = new MoveGenerator(process.env.MOVE_GENERATOR ?? "127.0.0.1:50051", grpc.credentials.createInsecure());

// INCIPIT TUT-03
import Board from "./board.js";

// ---- Errors of the model ----------------------------------------------
// The controller only sees these, never gRPC status codes, so it does not
// need to know how the move generator is reached.

// The move generator rejected the input (e.g. a position chess.js cannot load).
export class InvalidMoveInputError extends Error {
  name = "InvalidMoveInputError";
}

// The game is over, so the engine has no move to play.
export class GameOverError extends Error {
  name = "GameOverError";
}

// The move generator cannot be reached (stopped, or too slow to answer).
export class MoveGeneratorUnavailableError extends Error {
  name = "MoveGeneratorUnavailableError";
}

// Any other failure inside the move generator.
export class MoveGeneratorError extends Error {
  name = "MoveGeneratorError";
}

// gRPC status code -> error of the model.
function toModelError(error) {
  switch (error.code) {
    case grpc.status.INVALID_ARGUMENT:
      return new InvalidMoveInputError(error.details);
    case grpc.status.FAILED_PRECONDITION:
      return new GameOverError(error.details);
    case grpc.status.UNAVAILABLE:
    case grpc.status.DEADLINE_EXCEEDED:
      return new MoveGeneratorUnavailableError("The move generator is not reachable");
    default:
      return new MoveGeneratorError(`The move generator failed: ${error.details}`);
  }
}

// ---- Conversions between plain values and messages --------------------
const PROMOTION_TO_ENUM = {
  n: "PROMOTION_PIECE_KNIGHT",
  b: "PROMOTION_PIECE_BISHOP",
  r: "PROMOTION_PIECE_ROOK",
  q: "PROMOTION_PIECE_QUEEN",
};
const PROMOTION_FROM_ENUM = Object.fromEntries(
  Object.entries(PROMOTION_TO_ENUM).map(([letter, name]) => [name, letter]),
);

// Move message -> { from, to, promotion: "q" | null }
const fromMoveMessage = ({ from, to, promotion }) => ({
  from,
  to,
  promotion: PROMOTION_FROM_ENUM[promotion] ?? null,
});

// { from, to, promotion } -> Move message
const toMoveMessage = ({ from, to, promotion }) => ({
  from,
  to,
  promotion: promotion ? PROMOTION_TO_ENUM[promotion] : "PROMOTION_PIECE_UNSPECIFIED",
});

// Position message -> { board, inCheck, status: "checkmate" }
// The FEN from the move generator is read with our own Board.parse, so the
// controller gets a Board, just like everywhere else in the model.
const fromPositionMessage = ({ fen, inCheck, status }) => ({
  board: Board.parse(fen),
  inCheck,
  status: status.replace("GAME_STATUS_", "").toLowerCase(),
});

// Calls one procedure and turns the callback into a Promise.
// The deadline makes a hanging move generator fail instead of waiting forever.
function call(procedure, request, seconds = 10) {
  const deadline = new Date(Date.now() + seconds * 1000);
  return new Promise((resolve, reject) => {
    client[procedure](request, { deadline }, (error, response) => {
      if (error) reject(toModelError(error));
      else resolve(response);
    });
  });
}

// ---- One function per procedure ----------------------------------------
// Each one first reads the FEN with Board.parse, so an invalid FEN is
// rejected here with a FenError and never sent over the network.

// All legal moves, optionally only those of the piece on `from`.
export async function legalMoves(fen, from) {
  Board.parse(fen);
  const request = from === undefined ? { fen } : { fen, from };
  const response = await call("LegalMoves", request);
  return response.moves.map(fromMoveMessage);
}

// { legal: false } or { legal: true, board, inCheck, status } after the move.
export async function validateMove(fen, move) {
  Board.parse(fen);
  const response = await call("ValidateMove", { fen, move: toMoveMessage(move) });
  if (!response.legal) return { legal: false };
  return { legal: true, ...fromPositionMessage(response.position) };
}

// { move, board, inCheck, status } for the move the engine would play.
export async function engineMove(fen, depth) {
  Board.parse(fen);
  const request = depth === undefined ? { fen } : { fen, depth };
  const response = await call("EngineMove", request);
  return { move: fromMoveMessage(response.move), ...fromPositionMessage(response.position) };
}
// FINIS TUT-03