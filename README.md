# Chess Mill

A no-dependency, pass-and-play chess-piece variant of Nine Men's Morris. It is a static website and can be hosted on GitHub Pages.

## Run locally

Open `index.html` in a browser to play. Offline installation and service-worker caching require a secure origin, such as GitHub Pages over HTTPS, or `localhost`.

## Publish on GitHub Pages

1. Push these files to a GitHub repository.
2. In the repository, open **Settings → Pages**.
3. Choose **Deploy from a branch**, select the branch and `/ (root)`, then save.
4. Open the published HTTPS URL once while online. The service worker caches the app for subsequent offline play.

The app also saves the current game in the browser's local storage.

## Test the rules engine

Run `node --test tests/game.test.js` with Node.js 18 or newer.

## Rules

- Each player chooses 3–9 pieces, up to the normal chess-set limits: 1 king, 1 queen, 2 rooks, 2 bishops, 2 knights and 8 pawns.
- Players alternate placing their chosen pieces on the 24 points. They then move one piece per turn.
- A newly formed mill is three same-color pieces on one of the board's 16 marked lines. It lets the player remove an opponent's piece, preferring pieces outside mills.
- Rooks slide on ranks and files; bishops on diagonals, plus one step to the adjacent ring corners from an edge midpoint; queens in either direction. Kings step to the next marked point in any direction, and pawns step to the next point toward the opposite side.
- Knights jump in an L along the printed lines: two connections straight and one perpendicular, in either order. A connection is one step regardless of its length. They can jump over pieces but must land on an empty marked point.
- Sliding pieces cannot jump over an occupied point. Captures happen only by forming a mill.
- Once a player has three pieces on the board, they may fly to any empty point. A player loses with fewer than three pieces or no legal move.
- Player 1's pawns move down the board; Player 2's move up.
