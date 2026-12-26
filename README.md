# Futoshiki

Futoshiki is a Latin square with signs: on an n × n board, every row and every column holds 1 to n once each, and wherever there's a sign between two squares, the number on its open side is the bigger one.

Play it by hand, get the next step with its reason, or put in a puzzle from somewhere else and see the answer.

1. Go here: https://bracketdash.github.io/futoshiki/
2. Pick a size, from 4 × 4 to 9 × 9, and there's a puzzle waiting. Tap a square, then a number; × empties it. With **Notes** on, a number goes in small, for what a square could be. On a keyboard, the arrow keys move, digits fill in and N turns notes on and off. The page says so when you've solved it. Undo takes back a move, *Start over* clears yours, and *New puzzle* brings another, one with exactly one answer.
3. Stuck? *Show one number* gives the next number that can be worked out from what's on the board, and how. If something you put in isn't right, it takes that off first. **Solve** shows the whole answer.
4. **Auto** keeps showing numbers until it's solved. Turn on *Auto goes on to another puzzle* to keep it going, and use the arrow at the top right to speed it up.
5. Turn off *Show hints* to play without any of that. Auto is still there for watching.
6. To copy in a puzzle from a book or a newspaper, pick **Set up**. Tap a square, then the number it's given. Tap the gap between two squares to set its sign: once for "smaller first" (< across, ∧ between rows), again for "bigger first", and a third time to take it away. On a keyboard, `<` and `>` set the sign to the right of the square, and `^` and `v` the one below it. Then pick **Play** to work it out yourself, or tap **Solve**. If it has more than one answer, it shows one and says so; if it has none, the bar turns red.

What the puzzle gives can't be changed while you play, and what the solver shows is in a different color from what you put in. It's all saved in your browser.

## How it works

Each square keeps the set of numbers it could still be. The rules narrow those sets over and over until nothing changes: a settled number leaves the rest of its row and column, a number with only one place left in a row or column goes there, and each sign keeps its smaller square below the bigger one's largest choice and the bigger square above the smaller one's smallest. Then the search tries each number in the square with the fewest choices, and narrows again. Looking for a second answer is how it knows whether there's more than one. Even a sparse 9 × 9 takes a few milliseconds; it stops after four seconds anyway rather than ever freeze the page.

The puzzles (12 of each size, in `puzzles.js`) were made by filling a board at random, starting with every number and every sign, and taking clues away one at a time, in random order and numbers first, for as long as the answer stayed the only one.

Showing one step at a time uses plainer rules than the solver, the kind you'd use by hand, and picks the first step they settle. When they settle nothing, it takes the likeliest place to look from the full answer and says that one is harder to see.

## Built with

[Playset](https://bracketdash.github.io/playset/) draws the page: its stylesheet, the Auto button, the number pad, the status bar, the help window and the light / dark / system switch. Its utils plugin saves the board with its Undo steps, moves between squares with the arrow keys and picks a random puzzle different from the last. All of it loads from jsDelivr, and the switch for how fast Auto goes comes from [Hatchlings](https://github.com/bracketdash/hatchlings), so the folder is just the page, `app.js` (the page's code), `play.js` (the moves, hints, Undo and saving, the same in all nine of these puzzle pages), `solver.js` (the rules and the solver), `puzzles.js` (the puzzles) and `styles.css`. Open `index.html` straight from disk, or see it live.

Tests: `npm install`, then `npm test`. `tests/solver.test.js` checks the rules, the clashes shown on sight, the solver against a plain search through every 4 × 4 and 5 × 5 Latin square (every answer and only those, on 420 puzzles), that each puzzle in `puzzles.js` has exactly one answer, and that sparse boards up to 9 × 9 are quick. It also shows every puzzle a step at a time to the end, and checks that a step which gives a reason holds in every answer that fits what's shown, on puzzles with several answers. `tests/page.test.js` checks that `index.html` asks for the newest copy of each file. Run `npm run stamp` after changing one, so nobody's browser mixes the new page with an old file it had saved.
