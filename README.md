# Futoshiki Solver

Futoshiki is a Latin square with signs: on an n × n board, every row and every column holds 1 to n once each, and wherever there's a sign between two squares, the number on its open side is the bigger one.

1. Go here: https://bracketdash.github.io/futoshiki/
2. Pick the board size, from 4 × 4 to 9 × 9.
3. Tap a square, then the number it's given; × empties it. Tap the gap between two squares to set its sign: once for "smaller first" (< across, ∧ between rows), again for "bigger first" (> or ∨), and a third time to take it away. On a keyboard, the arrow keys move, digits fill in, Backspace empties, `<` and `>` set the sign to the right of the square, and `^` and `v` the one below it (typing the same sign again takes it away).
4. Tap Solve. The numbers it finds appear in a different color from the ones you gave. If the puzzle has more than one answer, it shows one and says so; if it has none, the bar turns red. Numbers that clash on sight (twice in a row, say, or a 5 that must be smaller than something on a 5 × 5) turn red as you enter them.
5. Or tap *Show one number* for just the next one: a number that can be worked out from what's on the board, and how. Numbers you type in between count too.
6. Or fill in a random puzzle, one with exactly one answer.
7. **Auto** keeps showing numbers until it's solved. With no puzzle in, it starts on a random one. Turn on *Auto goes on to another puzzle* to keep it going, and use the arrow at the top right to speed it up.

Undo goes back a step, whether that was Solve, one more number shown or a change to the puzzle, Clear empties the board, and the puzzle is saved in your browser. Changing size keeps the numbers and signs that still fit.

## How it works

Each square keeps the set of numbers it could still be. The rules narrow those sets over and over until nothing changes: a settled number leaves the rest of its row and column, a number with only one place left in a row or column goes there, and each sign keeps its smaller square below the bigger one's largest choice and the bigger square above the smaller one's smallest. Then the search tries each number in the square with the fewest choices, and narrows again. Looking for a second answer is how it knows whether there's more than one. Even a sparse 9 × 9 takes a few milliseconds; it stops after four seconds anyway rather than ever freeze the page.

The random puzzles (12 of each size, in `puzzles.js`) were made by filling a board at random, starting with every number and every sign, and taking clues away one at a time, in random order and numbers first, for as long as the answer stayed the only one.

Showing one step at a time uses plainer rules than the solver, the kind you'd use by hand, and picks the first step they settle. When they settle nothing, it takes the likeliest place to look from the full answer and says that one is harder to see.

## Built with

[Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the Auto button, the number pad, the status bar, the help window and the light / dark / system switch. Its utils plugin saves the board with its Undo steps, moves between squares with the arrow keys and picks a random puzzle different from the last. All of it loads from jsDelivr, and the switch for how fast Auto goes comes from [Hatchlings](https://github.com/bracketdash/hatchlings), so the folder is just the page, `app.js` (the page's code), `solver.js` (the rules and the solver), `puzzles.js` (the random puzzles) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/solver.test.js` checks the rules, the clashes shown on sight, the solver against a plain search through every 4 × 4 and 5 × 5 Latin square (every answer and only those, on 420 puzzles), that each puzzle in `puzzles.js` has exactly one answer, and that sparse boards up to 9 × 9 are quick. It also shows every puzzle a step at a time to the end, and checks that a step which gives a reason holds in every answer that fits what's shown, on puzzles with several answers. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
