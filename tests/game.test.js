"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const mill = require("../game.js");

const { POINTS, MILLS, PIECES, createGame, validateLineup, placePiece,
  capturePiece, legalMovesForPiece } = mill;
const lineup = { king: 0, queen: 0, rook: 2, bishop: 1, knight: 1, pawn: 0 };
const pointId = (index) => POINTS[index].id;

function putPiece(game, index, player, type) {
  game.board[index] = { player, type };
  game.players[player].placed += 1;
}

test("uses the standard 24-point board and 16 mill lines", () => {
  assert.equal(POINTS.length, 24);
  assert.equal(MILLS.length, 16);
});

test("enforces lineup size and chess-set piece limits", () => {
  assert.equal(validateLineup({ king: 1, queen: 1, rook: 2, bishop: 2, knight: 2, pawn: 1 }), null);
  assert.match(validateLineup({ king: 2, queen: 0, rook: 1, bishop: 0, knight: 0, pawn: 0 }), /king/);
  assert.match(validateLineup({ king: 0, queen: 0, rook: 2, bishop: 0, knight: 0, pawn: 0 }), /3 and 9/);
  assert.equal(PIECES.find((piece) => piece.type === "pawn").limit, 8);
});

test("forming a mill requires an eligible opponent capture", () => {
  const game = createGame([lineup, lineup]);
  placePiece(game, pointId(0), "rook");
  placePiece(game, pointId(8), "rook");
  placePiece(game, pointId(1), "bishop");
  placePiece(game, pointId(12), "bishop");

  const result = placePiece(game, pointId(2), "knight");
  assert.deepEqual(result, { mill: true, captureRequired: true });
  assert.deepEqual(mill.availableCaptures(game), [8, 12]);
  capturePiece(game, pointId(8));
  assert.equal(game.currentPlayer, 1);
  assert.equal(game.players[1].captured, 1);
});

test("mill pieces are protected unless all opponent pieces are in mills", () => {
  const game = createGame([lineup, lineup]);
  putPiece(game, 0, 1, "rook");
  putPiece(game, 1, 1, "bishop");
  putPiece(game, 2, 1, "knight");
  putPiece(game, 8, 1, "rook");
  game.pendingCapture = true;

  assert.deepEqual(mill.availableCaptures(game), [8]);
  game.board[8] = null;
  game.players[1].placed -= 1;
  assert.deepEqual(mill.availableCaptures(game), [0, 1, 2]);
});

test("capturing below three pieces wins during the movement phase", () => {
  const game = createGame([lineup, lineup]);
  game.phase = "moving";
  putPiece(game, 12, 0, "rook");
  putPiece(game, 14, 0, "bishop");
  putPiece(game, 16, 0, "knight");
  putPiece(game, 0, 1, "rook");
  putPiece(game, 1, 1, "bishop");
  putPiece(game, 2, 1, "knight");
  game.pendingCapture = true;

  capturePiece(game, pointId(0));
  assert.equal(game.winner, 0);
  assert.equal(game.players[1].placed, 2);
});

test("rooks slide along marked ranks and files without passing blockers", () => {
  const game = createGame([lineup, lineup]);
  game.phase = "moving";
  putPiece(game, 1, 0, "rook");
  putPiece(game, 2, 0, "bishop");
  putPiece(game, 4, 0, "rook");
  putPiece(game, 6, 0, "knight");
  putPiece(game, 8, 1, "rook");
  putPiece(game, 10, 1, "bishop");
  putPiece(game, 12, 1, "knight");
  putPiece(game, 14, 1, "rook");

  const moves = legalMovesForPiece(game, 1);
  assert(moves.includes(0));
  assert(moves.includes(9) && moves.includes(17));
  assert(!moves.includes(2));
});

test("knights jump two connected steps and one perpendicular, in either order", () => {
  const game = createGame([lineup, lineup]);
  game.phase = "moving";
  putPiece(game, 21, 0, "knight");
  putPiece(game, 0, 0, "rook");
  putPiece(game, 5, 0, "rook");
  putPiece(game, 2, 0, "bishop");
  putPiece(game, 13, 1, "rook");

  const moves = new Set(legalMovesForPiece(game, 21));
  assert(moves.has(4) && moves.has(6), "both outer bottom corners are valid, even with pieces on both intermediate points");
  assert(moves.has(18), "one right, then two up reaches the inner upper-right corner");
  assert(!moves.has(10), "can't jump to the middle upper-right corner across the unconnected center");

  putPiece(game, 6, 1, "bishop");
  assert(!legalMovesForPiece(game, 21).includes(6), "can't land on an occupied corner");
  assert.throws(() => mill.movePiece(game, pointId(21), pointId(10)), /cannot move/);
  mill.movePiece(game, pointId(21), pointId(4));
  assert.deepEqual(game.board[4], { player: 0, type: "knight" });
});

test("pawns advance toward the opponent and three-piece players may fly", () => {
  const game = createGame([lineup, lineup]);
  game.phase = "moving";
  putPiece(game, 0, 0, "pawn");
  putPiece(game, 2, 0, "rook");
  putPiece(game, 4, 0, "bishop");
  putPiece(game, 6, 0, "knight");
  putPiece(game, 8, 1, "rook");
  putPiece(game, 10, 1, "bishop");
  putPiece(game, 12, 1, "knight");
  putPiece(game, 14, 1, "rook");
  assert.deepEqual(legalMovesForPiece(game, 0), [7]);

  game.board[7] = { player: 0, type: "knight" };
  game.players[0].placed += 1;
  assert.deepEqual(legalMovesForPiece(game, 0), []);
  game.board[7] = null;
  game.players[0].placed -= 1;
  game.board[2] = null;
  game.players[0].placed -= 1;
  assert.deepEqual(legalMovesForPiece(game, 0), POINTS.flatMap((_, index) =>
    game.board[index] ? [] : [index]
  ));
});

test("a bishop on an edge midpoint can also step to adjacent ring corners", () => {
  const game = createGame([lineup, lineup]);
  game.phase = "moving";
  putPiece(game, 1, 0, "bishop");
  putPiece(game, 0, 0, "rook");
  putPiece(game, 20, 0, "rook");
  putPiece(game, 23, 0, "rook");
  putPiece(game, 12, 1, "rook");
  putPiece(game, 13, 1, "rook");
  putPiece(game, 14, 1, "rook");

  assert.deepEqual(mill.legalMovesForPiece(game, 1).sort((a, b) => a - b), [2, 3, 7]);
});
