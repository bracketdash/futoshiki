/* Futoshiki Solver: the page. The rules and the solver live in solver.js. */
(() => {
  "use strict";
  const S = window.FutoshikiSolver;
  const { NONE, LESS, MORE } = S;
  const STORAGE_KEY = "futoshiki";
  const HISTORY_LIMIT = 200;
  const MAX_MS = 4000; // past this, the solver gives up rather than freeze the page

  const $ = (id) => document.getElementById(id);
  const boardEl = $("board");
  const padEl = $("pad");
  const bar = $("bar");
  const said = $("said");
  const sizesEl = $("sizes");

  const signList = (s, length) =>
    Array.isArray(s) && s.length === length && s.every((v) => v === NONE || v === LESS || v === MORE) ? s.slice() : new Array(length).fill(NONE);

  /** The answer's numbers shown a step at a time so far (0 for the rest), or null when it's not being shown that way. */
  const numbers = (list, size) =>
    Array.isArray(list) && list.length === size * size && list.every((v) => Number.isInteger(v) && v >= 0 && v <= size) ? list.slice() : null;

  /** A saved puzzle, or a fresh 5 × 5 one: whatever comes in, a good state comes out. */
  function normalize(s) {
    const size = s && S.SIZES.includes(s.size) ? s.size : 5;
    const ok = s && Array.isArray(s.cells) && s.cells.length === size * size &&
      s.cells.every((v) => Number.isInteger(v) && v >= 0 && v <= size);
    return {
      size,
      cells: ok ? s.cells.slice() : new Array(size * size).fill(0),
      across: signList(s && s.across, size * (size - 1)),
      down: signList(s && s.down, size * (size - 1)),
      solved: !!(ok && s.solved),
      shown: numbers(s && s.shown, size),
    };
  }

  let state = normalize(null);
  let history = Playset.store.history(HISTORY_LIMIT);
  let again = false;   // Auto goes on to another puzzle
  let noteHeight = 0;   // the most the words have needed while Auto works
  let selected = 0;   // the square the number pad types into
  let answer = null;  // the filled grid, once solved
  let pending = 0;    // so an answer for a board since changed is never shown

  function load() {
    const saved = Playset.store.read(STORAGE_KEY);
    if (!saved || typeof saved !== "object") return;
    state = normalize(saved.state);
    again = saved.again === true;
    history = Playset.store.history(HISTORY_LIMIT, saved.history, normalize);
  }

  function save() {
    Playset.store.write(STORAGE_KEY, { state, again, history: history.list }, { shrink: () => history.halve() });
  }

  const blank = (s) => !s.cells.some(Boolean) && !s.across.some(Boolean) && !s.down.some(Boolean);

  /** Replace the puzzle, keeping the old one for Undo. Any answer goes. */
  function change(next) {
    auto.stop();
    replace(next);
  }

  /** The same, for Auto's own new puzzles. */
  function replace(next) {
    history.push(state);
    state = normalize({ ...next, solved: false });
    if (blank(state)) state.shown = null; // nothing left for them to be the answer to
    if (selected >= state.cells.length) selected = 0;
    forget();
    update();
  }

  function forget() {
    answer = null;
    latest = null;
    pending++;
    show("");
  }

  function put(i, v) {
    if (state.cells[i] === v) return;
    const cells = state.cells.slice();
    cells[i] = v;
    change({ ...state, cells });
  }

  /** Set a sign: which is "across" or "down", k its place in that list. */
  function sign(which, k, v) {
    if (state[which][k] === v) return;
    const list = state[which].slice();
    list[k] = v;
    change({ ...state, [which]: list });
  }

  /* ---------- the board ---------- */

  // The board is a grid of 2n - 1 tracks each way: squares on the even tracks,
  // the gaps that hold signs between them on the odd ones.
  let squares = [], acrossEls = [], downEls = [];
  let builtFor = 0;

  function build() {
    if (builtFor === state.size) return;
    builtFor = state.size;
    const n = state.size;
    boardEl.dataset.size = n;
    boardEl.style.setProperty("--n", n);
    boardEl.textContent = "";
    squares = []; acrossEls = []; downEls = [];
    const make = (cls, row, col) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "ps-plain " + cls;
      el.style.gridArea = `${row} / ${col}`;
      boardEl.appendChild(el);
      return el;
    };
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const sq = make("sq", 2 * r + 1, 2 * c + 1);
        sq.dataset.i = r * n + c;
        squares.push(sq);
        if (c < n - 1) {
          const g = make("gap across", 2 * r + 1, 2 * c + 2);
          g.dataset.k = r * (n - 1) + c;
          acrossEls.push(g);
        }
      }
      if (r < n - 1) for (let c = 0; c < n; c++) {
        const g = make("gap down", 2 * r + 2, 2 * c + 1);
        g.dataset.k = r * n + c;
        downEls.push(g);
      }
    }
    sizesEl.querySelectorAll("[data-size]").forEach((b) => b.setAttribute("aria-checked", String(+b.dataset.size === n)));
  }

  // A chevron pointing at the smaller side: left (<), right (>), up (∧) or down (∨).
  const CHEVRON = {
    left: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11 3L5 8l6 5" /></svg>',
    right: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l6 5-6 5" /></svg>',
    up: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 11l5-6 5 6" /></svg>',
    down: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5l5 6 5-6" /></svg>',
  };
  const DOT = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="1.4" /></svg>';

  function draw() {
    build();
    const { size: n, cells, across, down } = state;
    const bad = new Set(S.clashes(n, cells, across, down));
    const where = (i) => `row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`;
    squares.forEach((el, i) => {
      const given = cells[i], found = given ? 0 : state.shown ? state.shown[i] : answer ? answer[i] : 0;
      el.textContent = given || found || "";
      el.classList.toggle("is-found", !!found);
      el.classList.toggle("is-new", !!found && i === latest);
      el.classList.toggle("is-selected", i === selected);
      el.classList.toggle("is-error", bad.has(i));
      el.tabIndex = i === selected ? 0 : -1;
      const what = given ? `${given}` : found ? `${found}, from the answer` : "empty";
      el.setAttribute("aria-label", `${where(i)[0].toUpperCase()}${where(i).slice(1)}: ${what}`);
    });
    acrossEls.forEach((el, k) => {
      const v = across[k], r = Math.floor(k / (n - 1)), c = k % (n - 1), a = r * n + c;
      el.innerHTML = v === LESS ? CHEVRON.left : v === MORE ? CHEVRON.right : DOT;
      el.classList.toggle("is-set", !!v);
      el.setAttribute("aria-label", `Sign between ${where(a)} and the square to its right: ${["none", "smaller", "bigger"][v]}`);
    });
    downEls.forEach((el, k) => {
      const v = down[k];
      el.innerHTML = v === LESS ? CHEVRON.up : v === MORE ? CHEVRON.down : DOT;
      el.classList.toggle("is-set", !!v);
      el.setAttribute("aria-label", `Sign between ${where(k)} and the square below: ${["none", "smaller", "bigger"][v]}`);
    });
    // The pad only offers the numbers this size uses.
    padEl.querySelectorAll("[data-n]").forEach((k) => { k.hidden = +k.dataset.n > n; });
    padEl.style.setProperty("--ps-keys-cols", n + 1 <= 7 ? n + 1 : 5);
    $("undo").disabled = !history.canUndo();
    $("clear").disabled = blank(state);
    $("solve").disabled = blank(state);
    $("step").disabled = $("solve").disabled || (!!answer && !state.shown); // all of it is up already
  }

  function update() {
    draw();
    save();
  }

  /** The bar: "" (waiting), "is-busy", "is-done" or "is-error", and any words to go with it. */
  function show(how, words) {
    bar.className = "ps-status-bar" + (how ? " " + how : "");
    $("note").hidden = !words && !auto.on; // (it keeps its place while Auto works, so the buttons below stay put)
    $("note").textContent = words || "";
    $("note").style.minHeight = "";
    if (auto.on) $("note").style.minHeight = `${(noteHeight = Math.max(noteHeight, $("note").offsetHeight))}px`;
    else noteHeight = 0;
    said.textContent = auto.on && !how ? "" : how === "is-done" ? `Solved. ${words || ""}`.trim() : how === "is-error" ? words || "No answer fits these numbers and signs." : words || "";
  }

  let several = false; // whether the answer found is one of several
  let latest = null;   // what the last step showed, to point it out

  /** Show the next step of the answer and how it's known, or after a reload, just the steps shown before. */
  function takeStep(resume) {
    const n = state.size;
    state.shown = state.shown || new Array(state.size * state.size).fill(0);
    latest = null;
    let words = "";
    const s = resume ? null : S.next(n, state.across, state.down, state.cells.map((v, i) => v || state.shown[i]), answer);
    if (s) {
      state.shown[s.i] = s.v;
      latest = s.i;
      words = `Row ${Math.floor(s.i / n) + 1}, column ${(s.i % n) + 1} is ${s.v}. ${s.why || "This one is harder to see."}`;
      if (several) words += " (This puzzle has more than one answer. These steps lead to one of them.)";
    }
    if (state.shown.every((v, i) => v || state.cells[i])) {
      state.shown = null;
      state.solved = true;
      show("is-done", words);
    } else show("", words);
    update();
  }

  /**
   * Find the answer and show it all, or with `step`, only its next step ("resume" shows the steps
   * shown before). Undo goes back to what was shown, unless this only brings back what was up (`again`).
   */
  function solve(step = false, again = false) {
    if (blank(state)) return;
    if (step && answer && state.shown) {
      history.push(normalize(state));
      takeStep();
      return;
    }
    const mine = ++pending;
    show("is-busy");
    setTimeout(() => {
      if (mine !== pending) return;
      const before = answer && !state.shown ? null : normalize(state); // null: all of the answer is up already
      if (!step) state.shown = null;
      latest = null;
      const { size, cells, across, down } = state;
      // A step carries on from the numbers shown so far, unless one of the numbers typed in since rules them out.
      let found = [];
      if (step && state.shown) found = S.solveAll(size, cells.map((v, i) => v || state.shown[i]), across, down, 2, MAX_MS);
      if (!found.length) {
        state.shown = null;
        found = S.solveAll(size, cells, across, down, 2, MAX_MS);
      }
      answer = found[0] || null;
      state.solved = !!answer && !found.gaveUp;
      if (!answer && found.gaveUp) show("is-error", "This one was taking too long, so it stopped. Check the numbers and signs.");
      else if (!answer) show("is-error", "No answer fits these numbers and signs.");
      else if (found.length > 1) show("is-done", "This puzzle has more than one answer. Here's one.");
      else if (found.gaveUp) show("is-done", "Here's one answer. It ran out of time to check for a second.");
      else show("is-done");
      if (answer && before && !again) history.push(before);
      if (step && answer) {
        several = found.length > 1;
        state.solved = false;
        takeStep(step === "resume");
        return;
      }
      update();
    }, 30);
  }

  /* ---------- the number pad ---------- */

  for (let n = 1; n <= 9; n++) {
    padEl.insertAdjacentHTML("beforeend", `<button type="button" class="ps-key" data-n="${n}">${n}</button>`);
  }
  padEl.insertAdjacentHTML("beforeend",
    '<button type="button" class="ps-key" data-erase aria-label="Erase"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">' +
    '<path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg></button>');

  /* ---------- playing by itself ---------- */

  const auto = Playset.autoplay($("auto"), {
    rate: () => window.AnimationSpeed?.rate() ?? 1,
    step() {
      if (bar.classList.contains("is-busy")) return 60;
      if (bar.classList.contains("is-error")) return undefined; // the words say what's wrong
      if (answer && !state.shown) return undefined;
      solve(true);
      if (bar.classList.contains("is-busy")) return 60;
      return state.solved ? undefined : 420;
    },
    again: () => again && state.solved,
    restart: random,
    pause: 3000,
    onChange(on) {
      // With nothing to solve, or with it solved already, start on a new one.
      if (on && ($("solve").disabled || (answer && !state.shown))) random();
      if (!on) update();
    },
  });

  /** Change to another puzzle; Auto, if it's on, carries on with it. */
  function renew(change) {
    const on = auto.on;
    auto.stop();
    change();
    if (on) auto.start();
  }

  /* ---------- events ---------- */

  boardEl.addEventListener("click", (e) => {
    const sq = e.target.closest(".sq");
    if (sq) {
      selected = +sq.dataset.i;
      draw();
      return;
    }
    // A gap: none, then smaller, then bigger, then none again.
    const g = e.target.closest(".gap");
    if (!g) return;
    const which = g.classList.contains("across") ? "across" : "down", k = +g.dataset.k;
    sign(which, k, (state[which][k] + 1) % 3);
  });

  padEl.addEventListener("click", (e) => {
    const k = e.target.closest(".ps-key");
    if (!k) return;
    put(selected, k.hasAttribute("data-erase") ? 0 : +k.dataset.n);
  });

  $("solve").addEventListener("click", () => { auto.stop(); solve(); });
  $("step").addEventListener("click", () => { auto.stop(); solve(true); });

  sizesEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-size]");
    const n = b && +b.dataset.size;
    if (!n || n === state.size) return;
    const on = auto.on;
    // Numbers and signs that still fit on the new board stay where they were.
    const old = state.size;
    const cells = new Array(n * n).fill(0), across = new Array(n * (n - 1)).fill(0), down = new Array(n * (n - 1)).fill(0);
    for (let r = 0; r < Math.min(n, old); r++) for (let c = 0; c < Math.min(n, old); c++) {
      const v = state.cells[r * old + c];
      if (v <= n) cells[r * n + c] = v;
      if (c < Math.min(n, old) - 1) across[r * (n - 1) + c] = state.across[r * (old - 1) + c];
      if (r < Math.min(n, old) - 1) down[r * n + c] = state.down[r * old + c];
    }
    change({ size: n, cells, across, down });
    if (on) { random(); auto.start(); }
  });

  /** Is this the same puzzle, whatever is shown of its answer? */
  const samePuzzle = (a, b) => JSON.stringify({ ...a, solved: 0, shown: 0 }) === JSON.stringify({ ...b, solved: 0, shown: 0 });

  /** After a reload or an Undo: show as much of the answer as was up then. */
  function showAgain() {
    if (state.solved) solve(false, true);
    else if (state.shown) solve("resume", true);
  }

  /** Are the numbers shown part of the answer that's worked out? Another one may have been found since. */
  const fromAnswer = () => !!answer && state.shown.every((v, i) => !v || v === answer[i]);

  $("undo").addEventListener("click", () => {
    if (!history.canUndo()) return;
    auto.stop();
    const was = state;
    state = normalize(history.undo());
    if (selected >= state.cells.length) selected = 0;
    if (state.shown && samePuzzle(state, was) && fromAnswer()) { // a step or two back, or the steps from before Solve
      pending++;
      takeStep("resume");
      return;
    }
    forget();
    update();
    showAgain();
  });

  $("clear").addEventListener("click", () => change({ size: state.size }));

  let lastPuzzle = null;
  function random() {
    const text = Playset.random.another(FutoshikiPuzzles[state.size], lastPuzzle);
    lastPuzzle = text;
    replace(S.parse(text));
  }
  $("random").addEventListener("click", () => renew(random));
  $("again").addEventListener("change", (e) => { again = e.target.checked; save(); });

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const n = state.size;
    const to = Playset.grid.arrow(selected, e.key, n); // stops at the edge
    if (to >= 0) {
      e.preventDefault();
      selected = to;
      draw();
      if (boardEl.contains(document.activeElement)) squares[selected].focus();
      return;
    }
    const r = Math.floor(selected / n), c = selected % n;
    if (/^[1-9]$/.test(e.key) && +e.key <= n) put(selected, +e.key);
    else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") put(selected, 0);
    // Signs go to the right of the square (< >) or under it (^ v); typing the same one again takes it away.
    else if ((e.key === "<" || e.key === ">") && c < n - 1) {
      const k = r * (n - 1) + c, v = e.key === "<" ? LESS : MORE;
      sign("across", k, state.across[k] === v ? NONE : v);
    } else if ((e.key === "^" || e.key === "v" || e.key === "V") && r < n - 1) {
      const k = r * n + c, v = e.key === "^" ? LESS : MORE;
      sign("down", k, state.down[k] === v ? NONE : v);
    }
  });

  load();
  $("again").checked = again;
  draw();
  showAgain();
})();
