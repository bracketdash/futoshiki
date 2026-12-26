/* A puzzle to play that the page can also solve: the moves, hints, Auto, Undo and saving.
   The same file is in each of these apps (Criss-Cross, Futoshiki, Hashi, Hitori, Kakuro,
   Nonogram, Pathfinder, Skyscrapers and Slitherlink), so a change here belongs in all of them.

   PuzzlePage(app) returns the page: the puzzle, and the marks someone (or the solver) has
   made on it, a list of whole numbers with 0 for none. `app` says how the puzzle works:
     key                        what it's saved under
     read(saved)                a clean puzzle from saved data, or null
     random(size), clear(puzzle), resize(puzzle, size), blank(puzzle)
     count(puzzle), most        how many marks there are room for, and the biggest one
     solve(puzzle)              the answers found, two at most, each a list of marks
                                (`gaveUp` if it ran out of time, `why` if it knows what's wrong)
     right(mark, answer)        could this mark be part of the answer?
     next(puzzle, marks, answer)   the next step, { got: [[place, mark], …], words }, or null
     finished(puzzle, marks)    is it solved? full(puzzle, marks): has every place a mark?
     name(place, mark, puzzle)  such as "The 4 at row 1, column 2", and things: "numbers"
     how: { play, setup }       a line on what a tap does; none: what to say with no answer
     draw(page), focus(place), key(event, page), pace(puzzle) */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const HISTORY_LIMIT = 200;

  window.PuzzlePage = function PuzzlePage(app) {
    const bar = $("bar"), said = $("said"), note = $("note"), modesEl = $("modes"), sizesEl = $("sizes"), notesButton = $("notes");
    const right = app.right || ((mark, answer) => !mark || mark === answer);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    const fresh = (puzzle) => {
      const none = () => new Array(app.count(puzzle)).fill(0);
      return { puzzle, marks: none(), by: none(), notes: none() }; // by: 1 for the solver's marks
    };

    /** A saved game, or null: whatever comes in, only a good one comes out. */
    function clean(s) {
      const puzzle = s && typeof s === "object" ? app.read(s.puzzle || s) : null;
      if (!puzzle) return null;
      const out = fresh(puzzle);
      const list = (name, most) => {
        const x = s[name];
        if (Array.isArray(x) && x.length === out[name].length && x.every((v) => Number.isInteger(v) && v >= 0 && v <= most)) out[name] = x.slice();
      };
      list("marks", app.most);
      list("by", 1);
      list("notes", 1023);
      return out;
    }

    let last = null;                   // the last random puzzle, so the next is another
    const deal = (size) => fresh((last = app.random(size, last)));

    const saved = Playset.store.read(app.key) || {};
    let state = clean(saved.state);
    let history = Playset.store.history(HISTORY_LIMIT, state ? saved.history : [], (s) => clean(s) || fresh(app.clear(state.puzzle)));
    let hints = saved.hints !== false; // Solve, and the next step with its reason
    let again = saved.again === true;  // Auto goes on to another puzzle
    let setup = !!state && saved.setup === true; // changing the puzzle, rather than playing it
    if (!state || (app.blank(state.puzzle) && !setup)) state = deal(state ? state.puzzle.size : undefined); // there's always one to play
    let found = null;                  // the answers, once worked out
    let pending = 0;                   // so answers to a puzzle since changed are never used
    let busy = false, stuck = false;   // working them out; or there are none
    let words = "";                    // the line under the board
    let noteHeight = 0;                // the most the words have needed while Auto works
    let joining = null;                // moves that make one Undo step

    const page = {
      selected: 0,
      latest: new Set(),               // what the last step showed, to point it out
      noting: false,                   // the pad makes small notes
      get puzzle() { return state.puzzle; },
      get marks() { return state.marks; },
      get by() { return state.by; },
      get notes() { return state.notes; },
      get setup() { return setup; },
      get hints() { return hints; },
      get solved() { return !setup && !app.blank(state.puzzle) && app.finished(state.puzzle, state.marks); },
    };

    const save = () => Playset.store.write(app.key, { state, history: history.list, hints, again, setup }, { shrink: () => history.halve() });
    const remember = () => { history.push(state); joining = null; };

    /** Anything worked out is no longer about this puzzle. */
    function forget() {
      found = null;
      busy = stuck = false;
      pending++;
    }

    function update(say = "") {
      words = say;
      const done = page.solved, blank = app.blank(state.puzzle), marked = state.marks.some(Boolean) || state.notes.some(Boolean);
      if (page.selected >= Math.max(1, app.places ? app.places(state.puzzle) : state.marks.length)) page.selected = 0;
      if (!words && done) words = state.by.some(Boolean) ? "" : "You solved it!";
      if (!words && !setup && !stuck && app.full && app.full(state.puzzle, state.marks) && !done) words = "Every square is filled, but something isn't right yet.";
      bar.className = "ps-status-bar" + (busy ? " is-busy" : stuck ? " is-error" : done ? " is-done" : "");
      note.hidden = !words && !auto.on; // (it keeps its place while Auto works, so the buttons below stay put)
      note.textContent = words;
      note.style.minHeight = "";
      if (auto.on) note.style.minHeight = `${(noteHeight = Math.max(noteHeight, note.offsetHeight))}px`;
      else noteHeight = 0;
      said.textContent = auto.on && !done ? "" : done ? `Solved. ${words}`.trim() : words;
      document.querySelectorAll("[data-for]").forEach((el) => { el.hidden = el.dataset.for !== (setup ? "setup" : "play"); });
      modesEl.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-checked", String((b.dataset.mode === "setup") === setup)));
      if (sizesEl) sizesEl.querySelectorAll("[data-size]").forEach((b) => b.setAttribute("aria-checked", String(+b.dataset.size === state.puzzle.size)));
      if (notesButton) notesButton.setAttribute("aria-pressed", String(page.noting));
      $("mode-hint").textContent = setup ? app.how.setup : app.how.play;
      $("solve").hidden = !hints && !setup;
      $("step").hidden = !hints;
      $("solve").disabled = $("step").disabled = blank || done;
      $("hints").checked = hints;
      $("again").checked = again;
      $("undo").disabled = !history.canUndo();
      $("clear").textContent = setup ? "Clear" : "Start over";
      $("clear").disabled = setup ? blank : !marked;
      app.draw(page);
      if (!auto.on || done) save(); // (it saves when it stops, too)
    }
    page.update = update;

    /* ---------- moves ---------- */

    /** Make marks, [[place, mark], …]. Those with the same `join` as the last ones go in one Undo step with them. */
    page.mark = (list, join = null) => {
      auto.stop();
      const news = list.filter(([i, v]) => state.marks[i] !== v || (v && state.by[i]));
      if (!news.length) return;
      if (join === null || join !== joining) remember();
      joining = join;
      state = { ...state, marks: state.marks.slice(), by: state.by.slice(), notes: state.notes.slice() };
      for (const [i, v] of news) { state.marks[i] = v; state.by[i] = 0; state.notes[i] = 0; }
      page.latest = new Set();
      stuck = false;
      update();
    };

    /** Write a small note in a square, or take it out. */
    page.note = (i, v) => {
      auto.stop();
      if (state.marks[i]) return;
      remember();
      state = { ...state, notes: state.notes.slice() };
      state.notes[i] ^= 1 << v;
      update();
    };

    /** Change the puzzle itself. The marks go, since they were for another one. */
    page.change = (puzzle) => {
      if (same(puzzle, state.puzzle)) return;
      auto.stop();
      remember();
      state = fresh(app.read(puzzle));
      page.latest = new Set();
      forget();
      update();
    };

    /** Another random puzzle, ready to play. */
    function another(size = state.puzzle.size) {
      remember();
      state = deal(size);
      setup = false;
      page.selected = 0;
      page.latest = new Set();
      forget();
      update();
    }

    /* ---------- hints ---------- */

    /** Work out the answers, if they aren't known yet, then go on. */
    function work(then) {
      setup = false;
      if (found && found.length) return then();
      const mine = ++pending;
      busy = true;
      stuck = false;
      update();
      setTimeout(() => {
        if (mine !== pending) return;
        busy = false;
        found = app.solve(state.puzzle);
        if (found.length) return then();
        stuck = true;
        update(found.why || (found.gaveUp ? "This one was taking too long, so it stopped. Check the puzzle in Set up." : `${app.none} Check it in Set up.`));
        if (auto.on) auto.stop();
      }, 30);
      return undefined;
    }

    /** The answer the marks so far belong to, or the first one. */
    const answer = () => found.find((a) => state.marks.every((m, i) => right(m, a[i]))) || found[0];

    function solve() {
      work(() => {
        const a = answer();
        remember();
        const marks = a.map((v, i) => v || (right(state.marks[i], v) ? state.marks[i] : 0));
        state = { ...state, marks, by: marks.map((v, i) => (v && v === state.marks[i] ? state.by[i] : v ? 1 : 0)), notes: state.notes.map(() => 0) };
        page.latest = new Set();
        update(found.length > 1 ? "This puzzle has more than one answer. Here's one."
          : found.gaveUp ? "Here's one answer. It ran out of time to check for a second." : "");
      });
    }

    /** The next thing that can be worked out, and why; or first, take off anything that isn't right. */
    function step() {
      work(() => {
        const a = answer();
        const wrong = state.marks.map((m, i) => i).filter((i) => !right(state.marks[i], a[i]));
        const s = wrong.length ? null : app.next(state.puzzle, state.marks, a);
        if (!wrong.length && !s) { update(); return; }
        remember();
        const before = state;
        state = { ...state, marks: state.marks.slice(), by: state.by.slice(), notes: state.notes.slice() };
        if (wrong.length) {
          for (const i of wrong) state.marks[i] = state.by[i] = 0;
          page.latest = new Set(wrong);
          update(`${wrong.length === 1 ? `${app.name(wrong[0], before.marks[wrong[0]], state.puzzle)} isn't right, so it's gone.` : `${wrong.length} of your ${app.things} aren't right, so they're gone.`} Undo brings ${wrong.length === 1 ? "it" : "them"} back.`);
          return;
        }
        for (const [i, v] of s.got) if (state.marks[i] !== v) { state.marks[i] = v; state.by[i] = 1; state.notes[i] = 0; }
        page.latest = new Set(s.got.map(([i]) => i));
        if (s.select !== undefined) page.selected = s.select;
        update(s.words + (found.length > 1 ? " (This puzzle has more than one answer. These steps lead to one of them.)" : ""));
      });
    }

    const auto = page.auto = Playset.autoplay($("auto"), {
      rate: () => window.AnimationSpeed?.rate() ?? 1,
      step() {
        if (busy) return 60;
        if (stuck || page.solved) return undefined; // (the words say what's wrong)
        step();
        return busy ? 60 : page.solved ? undefined : app.pace ? app.pace(state.puzzle) : 420;
      },
      again: () => again && page.solved,
      restart: () => another(),
      pause: 3000,
      onChange(on) {
        // With nothing to solve, or with it solved already, start on a new one.
        if (on && (app.blank(state.puzzle) || page.solved || stuck)) another();
        else if (on) { setup = false; update(); }
        else update(words);
      },
    });

    /** Change to another puzzle; Auto, if it's on, carries on with it. */
    function renew(change) {
      const on = auto.on;
      auto.stop();
      change();
      if (on) auto.start();
    }

    /* ---------- the controls ---------- */

    $("solve").addEventListener("click", () => { auto.stop(); solve(); });
    $("step").addEventListener("click", () => { auto.stop(); step(); });
    $("random").addEventListener("click", () => renew(another));
    $("again").addEventListener("change", (e) => { again = e.target.checked; save(); });
    $("hints").addEventListener("change", (e) => { hints = e.target.checked; page.latest = new Set(); update(auto.on || stuck ? words : ""); });
    if (notesButton) notesButton.addEventListener("click", () => { page.noting = !page.noting; update(words); });

    modesEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mode]");
      if (!b || (b.dataset.mode === "setup") === setup) return;
      auto.stop();
      setup = !setup;
      page.latest = new Set();
      forget();
      update();
    });

    if (sizesEl) sizesEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-size]"), n = b && +b.dataset.size;
      if (!n || n === state.puzzle.size) return;
      if (setup) page.change(app.resize(state.puzzle, n)); // what still fits stays where it was
      else renew(() => another(n));
    });

    $("undo").addEventListener("click", () => {
      if (!history.canUndo()) return;
      auto.stop();
      const was = state.puzzle;
      state = history.undo();
      joining = null;
      page.latest = new Set();
      if (!same(was, state.puzzle)) forget();
      stuck = busy = false;
      update();
    });

    $("clear").addEventListener("click", () => {
      page.selected = 0;
      if (setup) { page.change(app.clear(state.puzzle)); return; }
      auto.stop();
      remember();
      state = fresh(state.puzzle);
      page.latest = new Set();
      update();
    });

    document.addEventListener("keydown", (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, dialog")) return;
      if (e.shiftKey && app.side && !setup && e.key.startsWith("Arrow")) { // that side of the square
        e.preventDefault();
        app.side(page, ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].indexOf(e.key));
        return;
      }
      const to = Playset.grid.arrow(page.selected, e.key, state.puzzle.size); // stops at the edge
      if (to >= 0) {
        e.preventDefault();
        page.selected = to;
        app.draw(page);
        app.focus(to);
      } else if ((e.key === "n" || e.key === "N") && notesButton && !setup) notesButton.click();
      else app.key?.(e, page);
    });

    addEventListener("pagehide", save);
    update();
    return page;
  };
})();
