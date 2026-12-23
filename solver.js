/* Futoshiki: the rules and the solver. Works as a plain <script> (window.FutoshikiSolver) and in Node.

   A puzzle is an n × n grid. Every row and every column holds 1 to n once each,
   and the signs between neighboring squares must hold.

   cells: n * n numbers, row by row: 0 for empty, 1 to n for a given number.
   across: n rows of n - 1 signs, row by row; across[r * (n - 1) + c] is the sign
           between square (r, c) and the one to its right. 0 none, 1 "<", 2 ">".
   down:   n - 1 rows of n signs; down[r * n + c] is the sign between square (r, c)
           and the one below it. 0 none, 1 "the top one is smaller" (drawn ∧),
           2 "the top one is bigger" (drawn ∨). */
(function (root) {
  "use strict";

  const SIZES = [4, 5, 6, 7, 8, 9];
  const NONE = 0, LESS = 1, MORE = 2;

  const bitCount = (m) => { let k = 0; while (m) { m &= m - 1; k++; } return k; };
  const low = (m) => 31 - Math.clz32(m & -m);  // smallest number in the set
  const high = (m) => 31 - Math.clz32(m);      // largest

  /** Every sign as [smaller square, bigger square]. */
  function pairs(n, across, down) {
    const out = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n - 1; c++) {
      const s = across[r * (n - 1) + c], a = r * n + c, b = a + 1;
      if (s === LESS) out.push([a, b]); else if (s === MORE) out.push([b, a]);
    }
    for (let r = 0; r < n - 1; r++) for (let c = 0; c < n; c++) {
      const s = down[r * n + c], a = r * n + c, b = a + n;
      if (s === LESS) out.push([a, b]); else if (s === MORE) out.push([b, a]);
    }
    return out;
  }

  /** Does a filled grid keep every rule, and every given number? */
  function check(n, cells, across, down, grid) {
    if (!grid || grid.length !== n * n) return false;
    for (let i = 0; i < n * n; i++) {
      if (!(grid[i] >= 1 && grid[i] <= n)) return false;
      if (cells[i] && cells[i] !== grid[i]) return false;
    }
    for (let k = 0; k < n; k++) {
      const row = new Set(), col = new Set();
      for (let j = 0; j < n; j++) { row.add(grid[k * n + j]); col.add(grid[j * n + k]); }
      if (row.size !== n || col.size !== n) return false;
    }
    return pairs(n, across, down).every(([a, b]) => grid[a] < grid[b]);
  }

  /** Squares whose given numbers break a rule on sight: a repeat in a row or column, or a sign the two can't keep. */
  function clashes(n, cells, across, down) {
    const bad = new Set();
    for (let i = 0; i < n * n; i++) {
      if (!cells[i]) continue;
      const r = Math.floor(i / n), c = i % n;
      for (let j = 0; j < n; j++) {
        if (j !== c && cells[r * n + j] === cells[i]) bad.add(i);
        if (j !== r && cells[j * n + c] === cells[i]) bad.add(i);
      }
    }
    for (const [a, b] of pairs(n, across, down)) {
      if (cells[a] && cells[b] && cells[a] >= cells[b]) { bad.add(a); bad.add(b); }
      // A number that can't be smaller (n) or bigger (1) than its neighbor.
      if (cells[a] === n) bad.add(a);
      if (cells[b] === 1) bad.add(b);
    }
    return [...bad];
  }

  /**
   * Up to `limit` answers, each a filled grid. Each square keeps the set of
   * numbers it could still be; the sets are narrowed by the rules until
   * nothing changes, then the search tries each number in the square with the
   * fewest left. It stops after `maxMs` milliseconds without finishing, with
   * `gaveUp` set on the list, so the list may be short.
   */
  function solveAll(n, cells, across, down, limit = 2, maxMs = Infinity) {
    const N = n * n, full = ((1 << n) - 1) << 1;
    const answers = Object.assign([], { gaveUp: false });
    const units = [];
    for (let k = 0; k < n; k++) {
      units.push(Array.from({ length: n }, (_, j) => k * n + j));
      units.push(Array.from({ length: n }, (_, j) => j * n + k));
    }
    const signs = pairs(n, across, down);
    const signsOf = Array.from({ length: N }, () => []);
    signs.forEach((p, x) => { signsOf[p[0]].push(x); signsOf[p[1]].push(x); });

    const start = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const v = cells[i];
      if (v && (v < 1 || v > n)) return answers;
      start[i] = v ? 1 << v : full;
    }

    /** Narrow the sets as far as the rules allow. False if a square runs out. */
    function narrow(d) {
      for (let changed = true; changed;) {
        changed = false;
        // A settled square's number is gone from the rest of its row and column.
        for (const line of units) {
          let seen = 0;
          for (const i of line) {
            if (bitCount(d[i]) !== 1) continue;
            if (seen & d[i]) return false;
            seen |= d[i];
          }
          if (!seen) continue;
          for (const i of line) {
            if (bitCount(d[i]) === 1) continue;
            const m = d[i] & ~seen;
            if (m !== d[i]) { if (!m) return false; d[i] = m; changed = true; }
          }
        }
        // A number with only one place left in a row or column goes there.
        for (const line of units) {
          let any = 0;
          for (const i of line) any |= d[i];
          if (any !== full) return false;
          for (let v = 1; v <= n; v++) {
            const bit = 1 << v;
            let at = -1, count = 0;
            for (const i of line) if (d[i] & bit) { at = i; if (++count > 1) break; }
            if (count === 1 && d[at] !== bit) { d[at] = bit; changed = true; }
          }
        }
        // a < b: a is below b's largest, and b above a's smallest.
        for (const [a, b] of signs) {
          const hb = high(d[b]), la = low(d[a]);
          const ma = d[a] & ((1 << hb) - 1);
          const mb = d[b] & ~((2 << la) - 1);
          if (!ma || !mb) return false;
          if (ma !== d[a]) { d[a] = ma; changed = true; }
          if (mb !== d[b]) { d[b] = mb; changed = true; }
        }
      }
      return true;
    }

    const until = Date.now() + maxMs;
    let nodes = 0;
    (function go(d) {
      if (answers.gaveUp || answers.length >= limit) return;
      if ((++nodes & 15) === 0 && Date.now() > until) { answers.gaveUp = true; return; }
      if (!narrow(d)) return;
      let pick = -1, best = 99;
      for (let i = 0; i < N; i++) {
        const k = bitCount(d[i]);
        if (k > 1 && k < best) { best = k; pick = i; if (k === 2) break; }
      }
      if (pick < 0) { answers.push(Array.from(d, low)); return; }
      for (let m = d[pick]; m && answers.length < limit; m &= m - 1) {
        const next = d.slice();
        next[pick] = m & -m;
        go(next);
      }
    })(start);
    return answers;
  }

  /** One answer, or null if there's none. */
  function solve(n, cells, across, down) {
    return solveAll(n, cells, across, down, 1)[0] || null;
  }

  /**
   * A blank square that's settled, given the numbers each could still be (`d`):
   * one with a single number left, or the only place for a number in its row or
   * column. `known` has the numbers on the board, 0 where there's none yet.
   */
  function single(n, d, known) {
    for (let i = 0; i < n * n; i++) if (!known[i] && bitCount(d[i]) === 1) return { i, v: low(d[i]), why: "Nothing else fits there." };
    for (let k = 0; k < 2 * n; k++) {
      const line = Array.from({ length: n }, (_, j) => (k < n ? k * n + j : j * n + k - n));
      for (let v = 1; v <= n; v++) {
        if (line.some((i) => known[i] === v)) continue;
        const places = line.filter((i) => !known[i] && d[i] & (1 << v));
        if (places.length === 1) return { i: places[0], v, why: `It's the only place for ${v} in ${k < n ? `row ${k + 1}` : `column ${k - n + 1}`}.` };
      }
    }
    return null;
  }

  /** Take the numbers on the board away from the other squares in their rows and columns. True if anything changed. */
  function strike(n, d, known) {
    let changed = false;
    for (let i = 0; i < n * n; i++) {
      if (known[i]) continue;
      const r = Math.floor(i / n), c = i % n;
      let m = d[i];
      for (let j = 0; j < n; j++) m &= ~((known[r * n + j] ? 1 << known[r * n + j] : 0) | (known[j * n + c] ? 1 << known[j * n + c] : 0));
      if (m !== d[i]) { d[i] = m; changed = true; }
    }
    return changed;
  }

  /** The blank square with the fewest numbers left, for when none is settled by the plain rules. */
  function fewest(d, known, answer) {
    let best = -1;
    for (let i = 0; i < d.length; i++) if (!known[i] && (best < 0 || bitCount(d[i]) < bitCount(d[best]))) best = i;
    return best < 0 ? null : { i: best, v: answer[best], why: "" };
  }

  /**
   * The next number to show someone solving a step at a time: { i, v, why }, or
   * null if the board is full. `known` has the numbers on the board (0 for
   * blank) and `answer` the filled grid. It picks a square the plain rules
   * settle from there, the soonest found first, and `why` says how. If there's
   * none, it's the square with the fewest numbers left, and `why` is empty.
   */
  function next(n, across, down, known, answer) {
    const full = ((1 << n) - 1) << 1;
    const d = Array.from(known, (v) => (v ? 1 << v : full));
    const signs = pairs(n, across, down);
    for (let changed = true; changed;) {
      changed = strike(n, d, known);
      const found = single(n, d, known);
      if (found) return found;
      for (const [a, b] of signs) {
        const ma = d[a] & ((1 << high(d[b])) - 1), mb = d[b] & ~((2 << low(d[a])) - 1);
        if (ma !== d[a] || mb !== d[b]) { d[a] = ma; d[b] = mb; changed = true; }
      }
      const after = single(n, d, known);
      if (after) return after;
    }
    return fewest(d, known, answer);
  }

  /** Read a puzzle written as "cells|across|down": digits or ".", then "<", ">" or ".", then "^", "v" or ".". */
  function parse(text) {
    const [c, a, d] = text.split("|");
    const n = Math.round(Math.sqrt(c.length));
    return {
      size: n,
      cells: [...c].map((ch) => (ch === "." ? 0 : +ch)),
      across: [...a].map((ch) => (ch === "<" ? LESS : ch === ">" ? MORE : NONE)),
      down: [...d].map((ch) => (ch === "^" ? LESS : ch === "v" ? MORE : NONE)),
    };
  }

  /** The other way: a puzzle as text. */
  function write(p) {
    return [
      p.cells.map((v) => (v ? v : ".")).join(""),
      p.across.map((s) => ".<>"[s]).join(""),
      p.down.map((s) => ".^v"[s]).join(""),
    ].join("|");
  }

  const api = { SIZES, NONE, LESS, MORE, pairs, check, clashes, solveAll, solve, next, parse, write };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FutoshikiSolver = api;
})(typeof window !== "undefined" ? window : this);
