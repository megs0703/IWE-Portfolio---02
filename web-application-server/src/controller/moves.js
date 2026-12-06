// Controller for the move routes (Portfolio 02). api.js mounts this router,
// so the routes are reached at /api/moves, /api/move and /api/engine-move.
//
// Errors of the model are not caught here: app.js turns them into status codes
// (FenError / InvalidMoveInputError -> 400, GameOverError -> 409,
// MoveGeneratorUnavailableError -> 503).
import { Hono } from "hono";
import { engineMove, legalMoves, validateMove } from "../model/move-generator.js";
import { serializeError } from "../server-view/serialize.js";
import { serializeEngineMove, serializeMoveResult, serializeMoves } from "../server-view/serialize-moves.js";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const SQUARE = /^[a-h][1-8]$/;
const PROMOTIONS = ["n", "b", "r", "q"];

const moves = new Hono();

const fenFrom = (c) => c.req.query("fen") ?? START_FEN;

function badRequest(message) {
  return Response.json(serializeError(new Error(message)), { status: 400 });
}

// Checks a square parameter Returns an error message or nulll if it is fine
function checkSquare(name, value, required) {
  if (value === undefined) return required ? `Missing query parameter "${name}", e.g. ${name}=e4` : null;
  if (!SQUARE.test(value)) return `Invalid ${name} "${value}": expected a file a-h and a rank 1-8, e.g. "e2"`;
  return null;
}

// GET /api/moves?fen=…&from=g1
// All legal moves, or only those of the piece on `from`.
moves.get("/moves", async (c) => {
  const from = c.req.query("from");
  const problem = checkSquare("from", from, false);
  if (problem) return badRequest(problem);

  return Response.json(serializeMoves(await legalMoves(fenFrom(c), from)));
});

// GET /api/move?fen=…&from=e2&to=e4&promotion=q
// Whether the move is legal and, if so, the board after it.
// An illegal move is a valid question with the answer "no", so it gets 200.
moves.get("/move", async (c) => {
  const { from, to, promotion } = c.req.query();
  const problem = checkSquare("from", from, true) ?? checkSquare("to", to, true);
  if (problem) return badRequest(problem);
  if (promotion !== undefined && !PROMOTIONS.includes(promotion)) {
    return badRequest(`Invalid promotion "${promotion}": expected one of n, b, r, q`);
  }

  const move = { from, to, promotion: promotion ?? null };
  return Response.json(serializeMoveResult(move, await validateMove(fenFrom(c), move)));
});

// GET /api/engine-move?fen=…&depth=2
// The move teh engine would play and the board atfer it.
moves.get("/engine-move", async (c) => {
  const depthText = c.req.query("depth");
  let depth;
  if (depthText !== undefined) {
    if (!/^[1-3]$/.test(depthText)) return badRequest(`Invalid depth "${depthText}": expected 1, 2 or 3`);
    depth = Number(depthText);
  }

  return Response.json(serializeEngineMove(await engineMove(fenFrom(c), depth)));
});

export default moves;