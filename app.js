(function () {
  "use strict";

  const { PIECES, POINTS, createGame, pointAt, legalMovesForPiece,
    placePiece, movePiece, capturePiece, availableCaptures, validateSavedGame } = window.MillChess;
  const SAVE_KEY = "chess-mill-save-v1";
  const SETUP = [
    { king: 1, queen: 1, rook: 2, bishop: 2, knight: 2, pawn: 1 },
    { king: 1, queen: 1, rook: 2, bishop: 2, knight: 2, pawn: 1 }
  ];
  const setupScreen = document.getElementById("setup-screen");
  const gameScreen = document.getElementById("game-screen");
  const lineupChoices = document.getElementById("lineup-choices");
  const setupError = document.getElementById("setup-error");
  const pointLayer = document.getElementById("board-points");
  const phaseLabel = document.getElementById("phase-label");
  const turnTitle = document.getElementById("turn-title");
  const gameMessage = document.getElementById("game-message");
  const piecePicker = document.getElementById("piece-picker");
  const toast = document.getElementById("toast");
  let game = null;
  let selectedPiece = null;
  let selectedType = "pawn";
  let toastTimer = null;
  let storageWarning = "";

  function playerName(player) {
    return `Player ${player + 1}`;
  }

  function firstAvailableType(player) {
    return PIECES.find((piece) => game.players[player].reserve[piece.type] > 0)?.type || "pawn";
  }

  function totalLineup(lineup) {
    return Object.values(lineup).reduce((sum, count) => sum + count, 0);
  }

  function buildSetup() {
    lineupChoices.innerHTML = "";
    SETUP.forEach((lineup, player) => {
      const card = document.createElement("section");
      card.className = "lineup-card";
      card.setAttribute("aria-label", `${playerName(player)} lineup`);
      const heading = document.createElement("div");
      heading.className = "lineup-card-heading";
      const title = document.createElement("h3");
      title.textContent = playerName(player);
      const total = document.createElement("span");
      total.className = "lineup-total";
      total.id = `lineup-total-${player}`;
      heading.append(title, total);
      card.append(heading);

      PIECES.forEach((piece) => {
        const row = document.createElement("div");
        row.className = "piece-row";
        const symbol = document.createElement("span");
        symbol.className = "piece-symbol";
        symbol.setAttribute("aria-hidden", "true");
        symbol.textContent = piece.symbol[player];
        const name = document.createElement("span");
        name.className = "piece-name";
        name.textContent = `${piece.label} · max ${piece.limit}`;
        const controls = document.createElement("div");
        controls.className = "piece-controls";
        const minus = document.createElement("button");
        minus.className = "count-button";
        minus.type = "button";
        minus.textContent = "−";
        minus.setAttribute("aria-label", `Remove one ${piece.label.toLowerCase()} from ${playerName(player)}`);
        const count = document.createElement("span");
        count.className = "piece-count";
        count.id = `count-${player}-${piece.type}`;
        count.setAttribute("aria-live", "polite");
        const plus = document.createElement("button");
        plus.className = "count-button";
        plus.type = "button";
        plus.textContent = "+";
        plus.setAttribute("aria-label", `Add one ${piece.label.toLowerCase()} to ${playerName(player)}`);
        minus.addEventListener("click", () => changeLineup(player, piece.type, -1));
        plus.addEventListener("click", () => changeLineup(player, piece.type, 1));
        controls.append(minus, count, plus);
        row.append(symbol, name, controls);
        card.append(row);
      });
      lineupChoices.append(card);
    });
    updateSetupCounts();
  }

  function changeLineup(player, type, change) {
    const piece = PIECES.find((definition) => definition.type === type);
    const next = SETUP[player][type] + change;
    if (next < 0 || next > piece.limit || (change > 0 && totalLineup(SETUP[player]) >= 9)) return;
    SETUP[player][type] = next;
    updateSetupCounts();
    setupError.textContent = "";
  }

  function updateSetupCounts() {
    SETUP.forEach((lineup, player) => {
      document.getElementById(`lineup-total-${player}`).textContent = `${totalLineup(lineup)} / 9`;
      PIECES.forEach((piece) => {
        document.getElementById(`count-${player}-${piece.type}`).textContent = lineup[piece.type];
        const row = document.getElementById(`count-${player}-${piece.type}`).parentElement;
        const [minus, , plus] = row.children;
        minus.disabled = lineup[piece.type] === 0;
        plus.disabled = lineup[piece.type] === piece.limit || totalLineup(lineup) === 9;
      });
    });
  }

  function startGame() {
    const errors = SETUP.map((lineup) => window.MillChess.validateLineup(lineup)).filter(Boolean);
    if (errors.length) {
      setupError.textContent = errors[0];
      return;
    }
    game = createGame(SETUP.map((lineup) => ({ ...lineup })));
    selectedPiece = null;
    selectedType = firstAvailableType(0);
    setupError.textContent = "";
    setupScreen.hidden = true;
    gameScreen.hidden = false;
    saveGame();
    render();
  }

  function showSetup() {
    game = null;
    selectedPiece = null;
    gameScreen.hidden = true;
    setupScreen.hidden = false;
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (error) {
      showToast(`Could not clear the saved game: ${error.message}`);
    }
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 4500);
  }

  function saveGame() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(game));
      storageWarning = "";
    } catch (error) {
      storageWarning = `Progress could not be saved on this device: ${error.message}`;
      showToast(storageWarning);
    }
  }

  function loadGame() {
    let saved;
    try {
      saved = localStorage.getItem(SAVE_KEY);
    } catch (error) {
      showToast(`Saved games are unavailable in this browser: ${error.message}`);
      return;
    }
    if (!saved) return;

    try {
      const parsed = JSON.parse(saved);
      if (!validateSavedGame(parsed)) throw new Error("The saved game has an invalid format.");
      game = parsed;
      selectedType = firstAvailableType(game.currentPlayer);
      setupScreen.hidden = true;
      gameScreen.hidden = false;
      render();
      showToast("Your saved game is ready.");
    } catch (error) {
      showToast(`Could not load the saved game: ${error.message}`);
    }
  }

  function renderBoard() {
    pointLayer.replaceChildren();
    const legalTargets = selectedPiece === null || game.phase !== "moving"
      ? []
      : legalMovesForPiece(game, selectedPiece);
    const captures = game.pendingCapture ? availableCaptures(game) : [];

    POINTS.forEach((point, index) => {
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      const x = 60 + point.x * 100;
      const y = 60 + point.y * 100;
      const piece = game.board[index];
      const isSelected = selectedPiece === index;
      const isLegal = legalTargets.includes(index);
      const isCapture = captures.includes(index);
      group.setAttribute("class", [
        "mill-point",
        isSelected ? "is-selected" : "",
        isLegal ? "is-legal" : "",
        isCapture ? "is-capture" : ""
      ].filter(Boolean).join(" "));
      group.setAttribute("role", "button");
      group.setAttribute("tabindex", "0");
      group.dataset.point = point.id;
      const label = piece
        ? `${playerName(piece.player)} ${piece.type} at point ${index + 1}${isSelected ? ", selected" : ""}${isLegal ? ", legal destination" : ""}${isCapture ? ", eligible to capture" : ""}`
        : `Empty point ${index + 1}${isLegal ? ", legal destination" : ""}`;
      group.setAttribute("aria-label", label);

      const hitArea = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      hitArea.setAttribute("class", "point-hit-area");
      hitArea.setAttribute("cx", x);
      hitArea.setAttribute("cy", y);
      hitArea.setAttribute("r", 31);
      const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      dot.setAttribute("class", "point-dot");
      dot.setAttribute("cx", x);
      dot.setAttribute("cy", y);
      dot.setAttribute("r", 16);
      group.append(hitArea, dot);

      if (piece) {
        const glyph = document.createElementNS("http://www.w3.org/2000/svg", "text");
        glyph.setAttribute("class", `piece-glyph player-${piece.player}`);
        glyph.setAttribute("x", x);
        glyph.setAttribute("y", y + 1);
        glyph.textContent = PIECES.find((definition) => definition.type === piece.type).symbol[piece.player];
        group.append(glyph);
      }

      group.addEventListener("click", () => handlePoint(index));
      group.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          handlePoint(index);
        }
      });
      pointLayer.append(group);
    });
  }

  function renderPicker() {
    piecePicker.replaceChildren();
    const player = game.players[game.currentPlayer];
    if (game.phase !== "placing" || game.pendingCapture || game.winner !== null) return;

    const label = document.createElement("p");
    label.className = "picker-label";
    label.textContent = "Choose a piece to place";
    const pieces = document.createElement("div");
    pieces.className = "picker-pieces";
    PIECES.forEach((piece) => {
      const count = player.reserve[piece.type];
      const button = document.createElement("button");
      button.className = "picker-piece";
      button.type = "button";
      button.disabled = count === 0;
      button.setAttribute("aria-pressed", String(selectedType === piece.type));
      button.setAttribute("aria-label", `${piece.label}, ${count} remaining`);
      const symbol = document.createElement("span");
      symbol.className = "picker-piece-symbol";
      symbol.textContent = piece.symbol[game.currentPlayer];
      const amount = document.createElement("span");
      amount.className = "picker-piece-count";
      amount.textContent = count;
      button.append(symbol, amount);
      button.addEventListener("click", () => {
        selectedType = piece.type;
        render();
      });
      pieces.append(button);
    });
    piecePicker.append(label, pieces);
  }

  function renderSummaries() {
    game.players.forEach((player, index) => {
      const summary = document.getElementById(`player-summary-${index}`);
      summary.classList.toggle("is-active", game.winner === null && game.currentPlayer === index);
      const heading = document.createElement("div");
      heading.className = "summary-heading";
      const title = document.createElement("span");
      title.textContent = playerName(index);
      const count = document.createElement("span");
      count.className = "summary-count";
      count.textContent = `${player.placed} on board · ${player.captured} captured`;
      heading.append(title, count);
      const roster = document.createElement("div");
      roster.className = "summary-pieces";
      roster.textContent = PIECES.map((piece) => {
        const total = player.selected - player.captured;
        const current = player.reserve[piece.type];
        const placed = game.board.filter((item) => item && item.player === index && item.type === piece.type).length;
        return `${piece.symbol[index]} ${placed + current}/${total}`;
      }).join("  ");
      summary.replaceChildren(heading, roster);
    });
  }

  function render() {
    if (!game) return;
    const isOver = game.winner !== null;
    const active = playerName(game.currentPlayer);
    phaseLabel.textContent = isOver ? "GAME OVER" : game.pendingCapture ? "MILL FORMED" : game.phase === "placing" ? "PLACEMENT" : "MOVEMENT";
    turnTitle.textContent = isOver ? `${playerName(game.winner)} wins!` : `${active}'s turn`;
    document.getElementById("turn-indicator").className = `turn-indicator player-${game.currentPlayer}`;
    gameMessage.className = "game-message";

    if (isOver) {
      gameMessage.textContent = `${playerName(game.winner)} wins. Start a new game to play again.`;
      gameMessage.classList.add("is-winner");
    } else if (game.pendingCapture) {
      gameMessage.textContent = "Mill! Choose an eligible enemy piece to remove.";
      gameMessage.classList.add("is-capture-message");
    } else if (game.phase === "placing") {
      gameMessage.textContent = `${active}, choose a piece above, then an empty point.`;
    } else if (selectedPiece !== null) {
      gameMessage.textContent = "Choose a highlighted point, or tap another piece to select it.";
    } else {
      gameMessage.textContent = `${active}, select one of your pieces to see its legal moves.`;
    }

    renderBoard();
    renderPicker();
    renderSummaries();
    const boardHint = document.getElementById("board-hint");
    if (isOver) {
      boardHint.textContent = "Game over. Start a new game to play again.";
    } else if (game.pendingCapture) {
      boardHint.textContent = "Tap a highlighted enemy piece to remove it.";
    } else if (game.phase === "placing") {
      boardHint.textContent = "Choose a piece above, then tap any empty point to place it.";
    } else if (selectedPiece !== null) {
      boardHint.textContent = "Tap a highlighted point to move there.";
    } else {
      boardHint.textContent = "Tap one of your pieces to see its legal moves.";
    }
    if (storageWarning) {
      toast.textContent = storageWarning;
      toast.classList.add("is-visible");
    }
  }

  function handlePoint(index) {
    if (!game || game.winner !== null) return;
    const point = pointAt(index);

    try {
      if (game.pendingCapture) {
        capturePiece(game, point.id);
        selectedPiece = null;
        selectedType = firstAvailableType(game.currentPlayer);
        saveGame();
        render();
        return;
      }

      if (game.phase === "placing") {
        placePiece(game, point.id, selectedType);
        if (!game.pendingCapture) {
          const nextPlayer = game.currentPlayer;
          selectedType = firstAvailableType(nextPlayer);
        }
        saveGame();
        render();
        return;
      }

      const piece = game.board[index];
      if (selectedPiece !== null && legalMovesForPiece(game, selectedPiece).includes(index)) {
        movePiece(game, POINTS[selectedPiece].id, point.id);
        selectedPiece = null;
        saveGame();
        render();
        return;
      }
      if (piece && piece.player === game.currentPlayer) {
        selectedPiece = selectedPiece === index ? null : index;
      } else {
        selectedPiece = null;
      }
      render();
    } catch (error) {
      showToast(error.message);
    }
  }

  document.getElementById("start-game").addEventListener("click", startGame);
  document.getElementById("new-game").addEventListener("click", () => {
    if (window.confirm("Start a new game? The current game will be lost.")) showSetup();
  });

  buildSetup();
  loadGame();

  if ("serviceWorker" in navigator && window.location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch((error) => {
      showToast(`Offline caching could not be enabled: ${error.message}`);
    });
  }
})();
