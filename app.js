/* Futoshiki: the page. The rules and the solver live in solver.js; Playset.puzzle has the moves, hints, Auto and saving. */
(() => {
  "use strict";
  const S = window.FutoshikiSolver;
  const { NONE, LESS, MORE } = S;
  const MAX_MS = 4000; // past this, the solver gives up rather than freeze the page

  const boardEl = document.getElementById("board");
  const padEl = document.getElementById("pad");

  /* ---------- the board ---------- */

  // The board is a grid of 2n - 1 tracks each way: squares on the even tracks,
  // the gaps that hold signs between them on the odd ones.
  let squares = [], acrossEls = [], downEls = [];
  let builtFor = 0;

  function build(n) {
    if (builtFor === n) return;
    builtFor = n;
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
  }

  // A chevron pointing at the smaller side: left (<), right (>), up (∧) or down (∨).
  const CHEVRON = {
    left: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M11 3L5 8l6 5" /></svg>',
    right: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3l6 5-6 5" /></svg>',
    up: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 11l5-6 5 6" /></svg>',
    down: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5l5 6 5-6" /></svg>',
  };
  const DOT = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="1.4" /></svg>';

  const both = (p, marks) => p.cells.map((v, i) => v || marks[i]);

  function draw(page) {
    const { size: n, cells, across, down } = page.puzzle;
    build(n);
    const board = page.setup ? cells : both(page.puzzle, page.marks);
    const bad = new Set(S.clashes(n, board, across, down));
    const where = (i) => `row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`;
    squares.forEach((el, i) => {
      const v = board[i], mine = !cells[i] && !!v, found = mine && !!page.by[i];
      const notes = !v && !page.setup ? page.notes[i] : 0;
      if (notes) {
        const some = [...Array(n)].map((_, k) => k + 1).filter((d) => notes & (1 << d));
        el.innerHTML = `<span class="notes">${some.map((d) => `<i>${d}</i>`).join("")}</span>`;
      } else el.textContent = v || "";
      el.classList.toggle("is-given", !!cells[i] && !page.setup);
      el.classList.toggle("is-found", found);
      el.classList.toggle("is-new", page.latest.has(i));
      el.classList.toggle("is-selected", i === page.selected);
      el.classList.toggle("is-error", bad.has(i));
      el.tabIndex = i === page.selected ? 0 : -1;
      const what = !v ? (notes ? "empty, with notes" : "empty") : cells[i] ? `${v}, given` : found ? `${v}, from the answer` : `${v}`;
      el.setAttribute("aria-label", `${where(i)[0].toUpperCase()}${where(i).slice(1)}: ${what}`);
    });
    const sign = (el, v, shapes, words) => {
      el.innerHTML = v ? shapes[v - 1] : page.setup ? DOT : "";
      el.classList.toggle("is-set", !!v);
      el.disabled = !page.setup;
      el.setAttribute("aria-label", `Sign between ${words}: ${["none", "smaller", "bigger"][v]}`);
    };
    acrossEls.forEach((el, k) => sign(el, across[k], [CHEVRON.left, CHEVRON.right], `${where(Math.floor(k / (n - 1)) * n + (k % (n - 1)))} and the square to its right`));
    downEls.forEach((el, k) => sign(el, down[k], [CHEVRON.up, CHEVRON.down], `${where(k)} and the square below`));
    // The pad only offers the numbers this size uses.
    padEl.querySelectorAll("[data-n]").forEach((k) => { k.hidden = +k.dataset.n > n; });
    padEl.style.setProperty("--ps-keys-cols", n + 1 <= 7 ? n + 1 : 5);
  }

  /** Put a number in square i (0 to empty it): a clue in Set up, and a move or a note while playing. */
  function put(page, i, v) {
    const { puzzle } = page;
    if (page.setup) {
      const cells = puzzle.cells.slice();
      cells[i] = v;
      page.change({ ...puzzle, cells });
    } else if (puzzle.cells[i]) return; // given
    else if (page.noting && v) page.note(i, v);
    else page.mark([[i, v]]);
  }

  /** Set a sign: `which` is "across" or "down", k its place in that list. */
  function sign(page, which, k, v) {
    const list = page.puzzle[which].slice();
    list[k] = v;
    page.change({ ...page.puzzle, [which]: list });
  }

  const empty = (size) => ({ size, cells: new Array(size * size).fill(0), across: new Array(size * (size - 1)).fill(NONE), down: new Array(size * (size - 1)).fill(NONE) });

  const page = Playset.puzzle({
    storageKey: "futoshiki",
    most: 9,
    things: "numbers",
    none: "No answer fits these numbers and signs.",
    how: {
      play: "Tap a square, then a number.",
      setup: "Fill in the numbers you're given, and tap between two squares for a sign.",
    },
    read(s) {
      if (!S.SIZES.includes(s.size)) return null;
      const out = empty(s.size), n = s.size;
      const list = (name, ok) => { if (Array.isArray(s[name]) && s[name].length === out[name].length && s[name].every(ok)) out[name] = s[name].slice(); };
      list("cells", (v) => Number.isInteger(v) && v >= 0 && v <= n);
      list("across", (v) => v === NONE || v === LESS || v === MORE);
      list("down", (v) => v === NONE || v === LESS || v === MORE);
      return out;
    },
    random: (size = 5, last) => {
      const text = last && last.size === size ? Playset.random.another(FutoshikiPuzzles[size], S.write(last)) : Playset.random.another(FutoshikiPuzzles[size], null);
      return S.parse(text);
    },
    clear: (p) => empty(p.size),
    blank: (p) => !p.cells.some(Boolean) && !p.across.some(Boolean) && !p.down.some(Boolean),
    resize(p, n) {
      const out = empty(n), old = p.size, k = Math.min(n, old);
      for (let r = 0; r < k; r++) for (let c = 0; c < k; c++) {
        if (p.cells[r * old + c] <= n) out.cells[r * n + c] = p.cells[r * old + c];
        if (c < k - 1) out.across[r * (n - 1) + c] = p.across[r * (old - 1) + c];
        if (r < k - 1) out.down[r * n + c] = p.down[r * old + c];
      }
      return out;
    },
    count: (p) => p.cells.length,
    solve: (p) => S.solveAll(p.size, p.cells, p.across, p.down, 2, MAX_MS),
    next(p, marks, answer) {
      const s = S.next(p.size, p.across, p.down, both(p, marks), answer);
      return s && { got: [[s.i, s.v]], words: `Row ${Math.floor(s.i / p.size) + 1}, column ${(s.i % p.size) + 1} is ${s.v}. ${s.why || "This one is harder to see."}` };
    },
    full: (p, marks) => both(p, marks).every(Boolean),
    finished: (p, marks) => both(p, marks).every(Boolean) && S.check(p.size, p.cells, p.across, p.down, both(p, marks)),
    name: (i, v, p) => `The ${v} at row ${Math.floor(i / p.size) + 1}, column ${(i % p.size) + 1}`,
    focus: (i) => { if (boardEl.contains(document.activeElement)) squares[i].focus(); },
    draw,
    key(e, page) {
      const n = page.puzzle.size, i = page.selected, r = Math.floor(i / n), c = i % n;
      if (/^[1-9]$/.test(e.key) && +e.key <= n) put(page, i, +e.key);
      else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") put(page, i, 0);
      else if (!page.setup) return;
      // Signs go to the right of the square (< >) or under it (^ v); typing the same one again takes it away.
      else if ((e.key === "<" || e.key === ">") && c < n - 1) {
        const k = r * (n - 1) + c, v = e.key === "<" ? LESS : MORE;
        sign(page, "across", k, page.puzzle.across[k] === v ? NONE : v);
      } else if ((e.key === "^" || e.key === "v" || e.key === "V") && r < n - 1) {
        const k = r * n + c, v = e.key === "^" ? LESS : MORE;
        sign(page, "down", k, page.puzzle.down[k] === v ? NONE : v);
      }
    },
  });

  boardEl.addEventListener("click", (e) => {
    const sq = e.target.closest(".sq"), g = e.target.closest(".gap");
    if (sq) {
      page.selected = +sq.dataset.i;
      draw(page);
    } else if (g && page.setup) { // a gap: none, then smaller, then bigger, then none again
      const which = g.classList.contains("across") ? "across" : "down", k = +g.dataset.k;
      sign(page, which, k, (page.puzzle[which][k] + 1) % 3);
    }
  });

  for (let n = 1; n <= 9; n++) padEl.insertAdjacentHTML("beforeend", `<button type="button" class="ps-key" data-n="${n}">${n}</button>`);
  padEl.insertAdjacentHTML("beforeend", '<button type="button" class="ps-key" data-erase aria-label="Erase"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg></button>');
  padEl.addEventListener("click", (e) => {
    const k = e.target.closest(".ps-key");
    if (k) put(page, page.selected, k.hasAttribute("data-erase") ? 0 : +k.dataset.n);
  });
  page.update();
  window.FutoshikiApp = page;
})();
