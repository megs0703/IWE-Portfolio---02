import * as grpc from "@grpc/grpc-js";
import * as protoLoader from "@grpc/proto-loader";
import { GameOver, InvalidInput, engineMove, legalMoves, validateMove } from "./chess.js";

const definition = protoLoader.loadSync(`${import.meta.dir}/../../proto/move_generator.proto`, {
  enums: String,
  defaults: true,
  oneofs: true,
});
const { MoveGenerator } = grpc.loadPackageDefinition(definition).chess.movegen.v1;

// INCIPIT TUT-03

// chess.js writes a promotion as a letter ("q") or null; the contract uses the
// enum PromotionPiece. These two maps translate in both directions.
const PROMOTION_TO_ENUM = {
  n: "PROMOTION_PIECE_KNIGHT",
  b: "PROMOTION_PIECE_BISHOP",
  r: "PROMOTION_PIECE_ROOK",
  q: "PROMOTION_PIECE_QUEEN",
};
const PROMOTION_FROM_ENUM = Object.fromEntries(
  Object.entries(PROMOTION_TO_ENUM).map(([letter, name]) => [name, letter]),
);

// chess.js move { from, to, promotion: "q" | null } -> Move message
function toMoveMessage({ from, to, promotion }) {
  return { from, to, promotion: promotion ? PROMOTION_TO_ENUM[promotion] : "PROMOTION_PIECE_UNSPECIFIED" };
}

// Move message -> chess.js move. UNSPECIFIED (or a missing move) means no promotion.
function fromMoveMessage(move) {
  return {
    from: move?.from ?? "",
    to: move?.to ?? "",
    promotion: PROMOTION_FROM_ENUM[move?.promotion] ?? null,
  };
}

// chess.js position { fen, inCheck, status: "checkmate" } -> Position message
function toPositionMessage({ fen, inCheck, status }) {
  return { fen, inCheck, status: `GAME_STATUS_${status.toUpperCase()}` };
}

// Turns an error of chess.js into a gRPC status for the client:
//   InvalidInput -> INVALID_ARGUMENT     (the client sent something wrong)
//   GameOver     -> FAILED_PRECONDITION  (the request is fine, but the game state does not allow it)
//   anything else -> INTERNAL            (a bug in this service)
function toGrpcError(error) {
  if (error instanceof InvalidInput) return { code: grpc.status.INVALID_ARGUMENT, details: error.message };
  if (error instanceof GameOver) return { code: grpc.status.FAILED_PRECONDITION, details: error.message };
  console.error(error);
  return { code: grpc.status.INTERNAL, details: "internal error in the move generator" };
}

// Runs a handler and sends either its result or the matching gRPC error.
function handle(callback, work) {
  try {
    callback(null, work());
  } catch (error) {
    callback(toGrpcError(error));
  }
}

// FINIS TUT-03

const server = new grpc.Server();

server.addService(MoveGenerator.service, {
  LegalMoves: (call, callback) => {
    // INCIPIT TUT-03
    // `from` is optional in the contract: undefined when the client did not set it.
    const { fen, from } = call.request;
    handle(callback, () => ({ moves: legalMoves(fen, from).map(toMoveMessage) }));
    // FINIS TUT-03
  },

  ValidateMove: (call, callback) => {
    // INCIPIT TUT-03
    // An illegal move is a normal answer (legal: false), not an error.
    const { fen, move } = call.request;
    handle(callback, () => {
      const position = validateMove(fen, fromMoveMessage(move));
      return position === null ? { legal: false } : { legal: true, position: toPositionMessage(position) };
    });
    // FINIS TUT-03
  },

  EngineMove: (call, callback) => {
    // INCIPIT TUT-03
    // `depth` is optional: undefined lets chess.js use its default of 2.
    const { fen, depth } = call.request;
    handle(callback, () => {
      const { move, position } = engineMove(fen, depth);
      return { move: toMoveMessage(move), position: toPositionMessage(position) };
    });
    // FINIS TUT-03
  },
});

const address = process.env.ADDRESS ?? "127.0.0.1:50051";
server.bindAsync(address, grpc.ServerCredentials.createInsecure(), (error) => {
  if (error) throw error;
  console.log(`Move generator listening on ${address}`);
});