(function (root) {
  "use strict";

  const RING_COORDINATES = [
    [[0, 0], [3, 0], [6, 0], [6, 3], [6, 6], [3, 6], [0, 6], [0, 3]],
    [[1, 1], [3, 1], [5, 1], [5, 3], [5, 5], [3, 5], [1, 5], [1, 3]],
    [[2, 2], [3, 2], [4, 2], [4, 3], [4, 4], [3, 4], [2, 4], [2, 3]]
  ];
  const PIECES = [
    { type: "king", label: "King", symbol: ["♔", "♚"], limit: 1 },
    { type: "queen", label: "Queen", symbol: ["♕", "♛"], limit: 1 },
    { type: "rook", label: "Rook", symbol: ["♖", "♜"], limit: 2 },
    { type: "bishop", label: "Bishop", symbol: ["♗", "♝"], limit: 2 },
    { type: "knight", label: "Knight", symbol: ["♘", "♞"], limit: 2 },
    { type: "pawn", label: "Pawn", symbol: ["♙", "♟"], limit: 8 }
  ];
  const DIRECTIONS = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [-1, 1], [1, -1], [-1, -1]
  ];
  const ORTHOGONAL_DIRECTIONS = DIRECTIONS.slice(0, 4);
  const POINTS = RING_COORDINATES.flatMap((ring, ringIndex) =>
    ring.map(([x, y], position) => ({
      id: `r${ringIndex}-p${position}`,
      x,
      y,
      ring: ringIndex,
      position
    }))
  );
  const POINT_INDEX = new Map(POINTS.map((point, index) => [point.id, index]));
  const MILLS = [];

  for (let ring = 0; ring < 3; ring += 1) {
    const start = ring * 8;
    MILLS.push(
      [start, start + 1, start + 2],
      [start + 2, start + 3, start + 4],
      [start + 4, start + 5, start + 6],
      [start + 6, start + 7, start]
    );
  }
  for (const midpoint of [1, 3, 5, 7]) {
    MILLS.push([midpoint, 8 + midpoint, 16 + midpoint]);
  }

  const CONNECTED_POINTS = POINTS.map(() => []);
  for (const [first, middle, last] of MILLS) {
    CONNECTED_POINTS[first].push(middle);
    CONNECTED_POINTS[middle].push(first, last);
    CONNECTED_POINTS[last].push(middle);
  }

  function getPieceDefinition(type) {
    return PIECES.find((piece) => piece.type === type);
  }

  function validateLineup(lineup) {
    if (!lineup || typeof lineup !== "object") {
      return "Choose at least 3 pieces for each player.";
    }

    const types = PIECES.map((piece) => piece.type);
    if (Object.keys(lineup).some((type) => !types.includes(type))) {
      return "The lineup includes an unknown piece.";
    }

    let total = 0;
    for (const definition of PIECES) {
      const count = lineup[definition.type];
      if (!Number.isInteger(count) || count < 0 || count > definition.limit) {
        return `Choose between 0 and ${definition.limit} ${definition.label.toLowerCase()}${definition.limit === 1 ? "" : "s"}.`;
      }
      total += count;
    }

    if (total < 3 || total > 9) {
      return "Each player must choose between 3 and 9 pieces.";
    }
    return null;
  }

  function createGame(lineups) {
    if (!Array.isArray(lineups) || lineups.length !== 2) {
      throw new Error("Choose a lineup for both players.");
    }

    for (const lineup of lineups) {
      const error = validateLineup(lineup);
      if (error) {
        throw new Error(error);
      }
    }

    return {
      version: 1,
      phase: "placing",
      currentPlayer: 0,
      board: POINTS.map(() => null),
      players: lineups.map((lineup) => ({
        reserve: Object.fromEntries(PIECES.map(({ type }) => [type, lineup[type]])),
        selected: Object.values(lineup).reduce((sum, count) => sum + count, 0),
        captured: 0,
        placed: 0
      })),
      pendingCapture: false,
      winner: null
    };
  }

  function indexOf(pointId) {
    return POINT_INDEX.get(pointId);
  }

  function pointAt(index) {
    return POINTS[index];
  }

  function stepAlongLine(fromIndex, dx, dy) {
    if (fromIndex === undefined) return undefined;
    const start = pointAt(fromIndex);
    return CONNECTED_POINTS[fromIndex].find((index) => {
      const { x, y } = pointAt(index);
      return Math.sign(x - start.x) === dx && Math.sign(y - start.y) === dy;
    });
  }

  function knightDestinations(fromIndex) {
    const destinations = new Set();
    for (const [dx, dy] of ORTHOGONAL_DIRECTIONS) {
      const straight = stepAlongLine(fromIndex, dx, dy);
      const twice = stepAlongLine(straight, dx, dy);
      for (const [turnX, turnY] of [[-dy, dx], [dy, -dx]]) {
        const longThenShort = stepAlongLine(twice, turnX, turnY);
        const short = stepAlongLine(fromIndex, turnX, turnY);
        const shortThenLong = stepAlongLine(stepAlongLine(short, dx, dy), dx, dy);
        if (longThenShort !== undefined) destinations.add(longThenShort);
        if (shortThenLong !== undefined) destinations.add(shortThenLong);
      }
    }
    return [...destinations];
  }

  function pointsOnRay(startIndex, dx, dy) {
    const start = pointAt(startIndex);
    return POINTS
      .map((point, index) => {
        const deltaX = point.x - start.x;
        const deltaY = point.y - start.y;
        if (deltaX === 0 && deltaY === 0) return null;

        const isCardinal = dx === 0
          ? deltaX === 0 && Math.sign(deltaY) === dy
          : dy === 0
            ? deltaY === 0 && Math.sign(deltaX) === dx
            : Math.abs(deltaX) === Math.abs(deltaY)
              && Math.sign(deltaX) === dx
              && Math.sign(deltaY) === dy;

        return isCardinal ? { index, distance: Math.abs(deltaX) + Math.abs(deltaY) } : null;
      })
      .filter(Boolean)
      .sort((a, b) => a.distance - b.distance);
  }

  function isMillAt(board, pointIndex, player) {
    return MILLS.some((line) =>
      line.includes(pointIndex) && line.every((index) => board[index] && board[index].player === player)
    );
  }

  function newlyFormedMill(boardBefore, boardAfter, pointIndex, player) {
    return MILLS.some((line) =>
      line.includes(pointIndex)
      && line.every((index) => boardAfter[index] && boardAfter[index].player === player)
      && !line.every((index) => boardBefore[index] && boardBefore[index].player === player)
    );
  }

  function piecesInMills(state, player) {
    const protectedPieces = new Set();
    for (const line of MILLS) {
      if (line.every((index) => state.board[index] && state.board[index].player === player)) {
        for (const index of line) protectedPieces.add(index);
      }
    }
    return protectedPieces;
  }

  function eligibleCaptures(state, player) {
    const protectedPieces = piecesInMills(state, player);
    const unprotected = [];
    const allPieces = [];
    state.board.forEach((piece, index) => {
      if (piece && piece.player === player) {
        allPieces.push(index);
        if (!protectedPieces.has(index)) unprotected.push(index);
      }
    });
    return unprotected.length ? unprotected : allPieces;
  }

  function legalMovesForPiece(state, fromIndex) {
    const piece = state.board[fromIndex];
    if (!piece || piece.player !== state.currentPlayer || state.phase !== "moving") return [];
    const onBoard = state.board.reduce((count, item) => count + Number(item && item.player === piece.player), 0);

    if (onBoard === 3) {
      return state.board.flatMap((item, index) => item ? [] : [index]);
    }

    const type = piece.type;
    if (type === "knight") {
      return knightDestinations(fromIndex).filter((index) => !state.board[index]);
    }

    const directions = type === "bishop"
      ? DIRECTIONS.slice(4)
      : type === "rook" || type === "pawn"
        ? ORTHOGONAL_DIRECTIONS
        : DIRECTIONS;
    const destinations = new Set();

    // From an edge midpoint, a bishop may also step to the adjacent corners of its ring.
    if (type === "bishop" && pointAt(fromIndex).position % 2 === 1) {
      const { ring, position } = pointAt(fromIndex);
      for (const offset of [1, 7]) {
        const corner = ring * 8 + (position + offset) % 8;
        if (!state.board[corner]) destinations.add(corner);
      }
    }

    for (const [dx, dy] of directions) {
      if (type === "pawn" && dy !== (piece.player === 0 ? 1 : -1)) continue;
      const ray = pointsOnRay(fromIndex, dx, dy);
      if (type === "king" || type === "pawn") {
        const first = ray[0];
        if (first && !state.board[first.index]) destinations.add(first.index);
        continue;
      }

      for (const { index } of ray) {
        if (state.board[index]) break;
        destinations.add(index);
      }
    }

    return [...destinations];
  }

  function hasAnyLegalMove(state, player) {
    const previousPlayer = state.currentPlayer;
    state.currentPlayer = player;
    const hasMove = state.board.some((piece, index) =>
      piece && piece.player === player && legalMovesForPiece(state, index).length > 0
    );
    state.currentPlayer = previousPlayer;
    return hasMove;
  }

  function checkForWinner(state) {
    if (state.phase !== "moving") return;
    const player = state.currentPlayer;
    const piecesOnBoard = state.board.reduce((count, piece) => count + Number(piece && piece.player === player), 0);
    if (piecesOnBoard < 3 || !hasAnyLegalMove(state, player)) {
      state.winner = 1 - player;
    }
  }

  function finishTurn(state) {
    state.pendingCapture = false;
    state.currentPlayer = 1 - state.currentPlayer;
    if (state.phase === "placing" && state.players.every((player) =>
      Object.values(player.reserve).every((count) => count === 0)
    )) {
      state.phase = "moving";
    }
    checkForWinner(state);
  }

  function availableCaptures(state) {
    if (!state.pendingCapture) return [];
    return eligibleCaptures(state, 1 - state.currentPlayer);
  }

  function placePiece(state, pointId, type) {
    if (state.phase !== "placing" || state.pendingCapture || state.winner !== null) {
      throw new Error("A piece cannot be placed right now.");
    }
    const index = indexOf(pointId);
    const playerState = state.players[state.currentPlayer];
    if (index === undefined || state.board[index]) throw new Error("Choose an empty point.");
    if (!getPieceDefinition(type) || playerState.reserve[type] < 1) {
      throw new Error("That piece is not available in your lineup.");
    }

    const before = state.board.slice();
    state.board[index] = { player: state.currentPlayer, type };
    playerState.reserve[type] -= 1;
    playerState.placed += 1;

    if (newlyFormedMill(before, state.board, index, state.currentPlayer) && availableCapturesAfterMill(state)) {
      state.pendingCapture = true;
      return { mill: true, captureRequired: true };
    }
    finishTurn(state);
    return { mill: isMillAt(state.board, index, 1 - state.currentPlayer), captureRequired: false };
  }

  function availableCapturesAfterMill(state) {
    return eligibleCaptures(state, 1 - state.currentPlayer).length > 0;
  }

  function movePiece(state, fromId, toId) {
    if (state.phase !== "moving" || state.pendingCapture || state.winner !== null) {
      throw new Error("A piece cannot be moved right now.");
    }
    const from = indexOf(fromId);
    const to = indexOf(toId);
    if (from === undefined || to === undefined || !state.board[from]) {
      throw new Error("Choose one of your pieces.");
    }
    if (!legalMovesForPiece(state, from).includes(to)) {
      throw new Error("That piece cannot move to this point.");
    }

    const before = state.board.slice();
    state.board[to] = state.board[from];
    state.board[from] = null;
    const mill = newlyFormedMill(before, state.board, to, state.currentPlayer);
    if (mill && availableCapturesAfterMill(state)) {
      state.pendingCapture = true;
      return { mill: true, captureRequired: true };
    }
    finishTurn(state);
    return { mill, captureRequired: false };
  }

  function capturePiece(state, pointId) {
    if (!state.pendingCapture || state.winner !== null) {
      throw new Error("No piece can be captured right now.");
    }
    const index = indexOf(pointId);
    const opponent = 1 - state.currentPlayer;
    if (index === undefined || !availableCaptures(state).includes(index)) {
      throw new Error("Choose an eligible opponent piece.");
    }

    state.board[index] = null;
    state.players[opponent].placed -= 1;
    state.players[opponent].captured += 1;

    if (state.phase === "moving" && state.players[opponent].placed < 3) {
      state.winner = state.currentPlayer;
      state.pendingCapture = false;
      return;
    }
    finishTurn(state);
  }

  function validateSavedGame(state) {
    if (!state || state.version !== 1 || !["placing", "moving"].includes(state.phase)
      || !Array.isArray(state.board) || state.board.length !== POINTS.length
      || !Array.isArray(state.players) || state.players.length !== 2
      || ![0, 1].includes(state.currentPlayer)
      || typeof state.pendingCapture !== "boolean"
      || !(state.winner === null || state.winner === 0 || state.winner === 1)) {
      return false;
    }

    if (!state.players.every((player) => player && player.reserve
      && PIECES.every(({ type }) => Number.isInteger(player.reserve[type]) && player.reserve[type] >= 0)
      && Number.isInteger(player.selected) && player.selected >= 3 && player.selected <= 9
      && Number.isInteger(player.captured) && player.captured >= 0
      && Number.isInteger(player.placed) && player.placed >= 0)) {
      return false;
    }

    const boardCounts = [0, 0];
    for (const piece of state.board) {
      if (!piece) continue;
      if (![0, 1].includes(piece.player) || !getPieceDefinition(piece.type)) return false;
      boardCounts[piece.player] += 1;
    }
    if (state.players.some((player, index) => player.placed !== boardCounts[index])) return false;
    if (state.pendingCapture && state.winner !== null) return false;
    return true;
  }

  const api = {
    POINTS,
    MILLS,
    PIECES,
    createGame,
    validateLineup,
    validateSavedGame,
    indexOf,
    pointAt,
    isMillAt,
    piecesInMills,
    eligibleCaptures,
    legalMovesForPiece,
    placePiece,
    movePiece,
    capturePiece,
    availableCaptures
  };

  root.MillChess = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(globalThis);
