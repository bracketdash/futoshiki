// Futoshiki Solver checks. Run with: npm test, or node tests/solver.test.js
// The solver is checked against a plain search written here from scratch: list
// every Latin square of the size, and keep the ones that fit the clues.
const { check, eq, section, done } = require("./check.js").suite();
const S = require("../solver.js");
const P = require("../puzzles.js");
const Random = require("playset/utils").random;

/** Every n × n grid with 1 to n once in each row and column (n up to 5). */
function latinSquares(n) {
  const out = [], g = new Array(n * n).fill(0);
  (function fill(i) {
    if (i === n * n) { out.push(g.slice()); return; }
    const r = Math.floor(i / n), c = i % n;
    for (let v = 1; v <= n; v++) {
      let ok = true;
      for (let j = 0; j < c && ok; j++) if (g[r * n + j] === v) ok = false;
      for (let j = 0; j < r && ok; j++) if (g[j * n + c] === v) ok = false;
      if (!ok) continue;
      g[i] = v;
      fill(i + 1);
    }
    g[i] = 0;
  })(0);
  return out;
}

/** Does grid g fit the clues? Written plainly, without the solver's own helpers. */
function fits(n, p, g) {
  for (let i = 0; i < n * n; i++) if (p.cells[i] && p.cells[i] !== g[i]) return false;
  for (let r = 0; r < n; r++) for (let c = 0; c < n - 1; c++) {
    const s = p.across[r * (n - 1) + c], a = g[r * n + c], b = g[r * n + c + 1];
    if ((s === 1 && !(a < b)) || (s === 2 && !(a > b))) return false;
  }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n; c++) {
    const s = p.down[r * n + c], a = g[r * n + c], b = g[(r + 1) * n + c];
    if ((s === 1 && !(a < b)) || (s === 2 && !(a > b))) return false;
  }
  return true;
}

/** Random clues: some numbers and signs from a real answer, and now and then a wrong one. */
function randomClues(n, rng, answer, wrong) {
  const cells = answer.map((v) => (rng() < 0.15 ? v : 0));
  const across = [], down = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n - 1; c++) {
    across.push(rng() < 0.35 ? (answer[r * n + c] < answer[r * n + c + 1] ? 1 : 2) : 0);
  }
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n; c++) {
    down.push(rng() < 0.35 ? (answer[r * n + c] < answer[(r + 1) * n + c] ? 1 : 2) : 0);
  }
  if (wrong) {
    if (rng() < 0.5) cells[Math.floor(rng() * n * n)] = 1 + Math.floor(rng() * n);
    else across[Math.floor(rng() * across.length)] = 1 + Math.floor(rng() * 2);
  }
  return { cells, across, down };
}

const key = (g) => g.join("");

section("The rules", () => {
  const p = S.parse("1..2|<.|v.");
  eq("reading a 2 × 2 puzzle", [p.size, p.cells, p.across, p.down], [2, [1, 0, 0, 2], [1, 0], [2, 0]]);
  const q = S.parse("2...........3...|<..>...<..>.|^...v.......");
  eq("puzzle text goes back and forth unchanged", S.write(q), "2...........3...|<..>...<..>.|^...v.......");
  eq("its size", q.size, 4);
  const grid = [1, 2, 3, 4, 2, 3, 4, 1, 3, 4, 1, 2, 4, 1, 2, 3];
  const none = { cells: new Array(16).fill(0), across: new Array(12).fill(0), down: new Array(12).fill(0) };
  check("a Latin square with no clues is fine", S.check(4, none.cells, none.across, none.down, grid));
  const twice = grid.slice(); twice[1] = 1;
  check("a number twice in a row is not", !S.check(4, none.cells, none.across, none.down, twice));
  const sign = { ...none, across: [2, ...new Array(11).fill(0)] };
  check("1 > 2 is not", !S.check(4, sign.cells, sign.across, sign.down, grid));
  const up = { ...none, down: [1, ...new Array(11).fill(0)] };
  check("^ means the top one is smaller", S.check(4, up.cells, up.across, up.down, grid));
  const given = { ...none, cells: [2, ...new Array(15).fill(0)] };
  check("a given number has to stay", !S.check(4, given.cells, given.across, given.down, grid));
});

section("Clashes you can see", () => {
  const n = 4, z = (k) => new Array(k).fill(0);
  eq("a repeat in a row", S.clashes(n, [3, 0, 3, 0, ...z(12)], z(12), z(12)).sort(), [0, 2]);
  eq("a repeat in a column", S.clashes(n, [2, ...z(3), 2, ...z(11)], z(12), z(12)).sort(), [0, 4]);
  eq("a sign the two numbers break", S.clashes(n, [3, 2, ...z(14)], [1, ...z(11)], z(12)).sort(), [0, 1]);
  eq("4 can't be smaller than anything", S.clashes(n, [4, ...z(15)], [1, ...z(11)], z(12)), [0]);
  eq("1 can't be bigger than anything", S.clashes(n, [0, 1, ...z(14)], [1, ...z(11)], z(12)), [1]);
  eq("a fine start has none", S.clashes(n, [1, 2, ...z(14)], [1, ...z(11)], z(12)), []);
});

section("Against a plain search", () => {
  for (const [n, trials] of [[4, 300], [5, 120]]) {
    const all = latinSquares(n);
    const rng = Random.seeded(n);
    let same = true, none = 0, one = 0, many = 0;
    for (let t = 0; t < trials && same; t++) {
      const p = randomClues(n, rng, all[Math.floor(rng() * all.length)], t % 4 === 0);
      const plain = all.filter((g) => fits(n, p, g)).map(key).sort();
      const mine = S.solveAll(n, p.cells, p.across, p.down, 1e9).map(key).sort();
      if (plain.join() !== mine.join()) {
        same = false;
        check(`${n} × ${n}: ${S.write(p)}`, false, `${plain.length} answers, solver found ${mine.length}`);
      }
      if (!plain.length) none++; else if (plain.length === 1) one++; else many++;
    }
    check(`${n} × ${n}: every answer, and only those, on ${trials} puzzles (${all.length} grids to pick from)`, same);
    check(`${n} × ${n}: some with no answer, one, and many (${none}, ${one}, ${many})`, none > 3 && one > 3 && many > 3);
  }
  eq("there are 576 grids of 4 × 4", latinSquares(4).length, 576);
});

section("The puzzles", () => {
  for (const n of S.SIZES) {
    const list = P[n];
    let ok = true;
    for (const text of list) {
      const p = S.parse(text);
      const answers = S.solveAll(n, p.cells, p.across, p.down, 2);
      if (p.size !== n || p.across.length !== n * (n - 1) || p.down.length !== n * (n - 1) || answers.length !== 1 ||
          !S.check(n, p.cells, p.across, p.down, answers[0])) {
        ok = false;
        check(`${n} × ${n}: ${text}`, false, `${answers.length} answers`);
      }
    }
    check(`${n} × ${n}: ${list.length} puzzles, each with exactly one answer`, ok && list.length >= 10);
    check(`${n} × ${n}: all different`, new Set(list).size === list.length);
  }
});

section("Hard cases", () => {
  // Big boards with few clues, often with no answer at all, must still be quick.
  const rng = Random.seeded(99);
  let slowest = 0;
  for (let t = 0; t < 200; t++) {
    const n = 7 + (t % 3);
    const cells = new Array(n * n).fill(0), across = new Array(n * (n - 1)).fill(0), down = new Array(n * (n - 1)).fill(0);
    for (let k = 0; k < n; k++) cells[Math.floor(rng() * n * n)] = 1 + Math.floor(rng() * n);
    for (let k = 0; k < 2 * n; k++) {
      across[Math.floor(rng() * across.length)] = 1 + Math.floor(rng() * 2);
      down[Math.floor(rng() * down.length)] = 1 + Math.floor(rng() * 2);
    }
    const t0 = Date.now();
    const answers = S.solveAll(n, cells, across, down, 2);
    slowest = Math.max(slowest, Date.now() - t0);
    if (answers.some((g) => !S.check(n, cells, across, down, g))) { check("every answer keeps the rules", false, S.write({ cells, across, down })); return; }
  }
  check("200 random 7 × 7 to 9 × 9 boards, each answered within 2 seconds", slowest < 2000, `${slowest} ms`);
  const empty = S.solveAll(9, new Array(81).fill(0), new Array(72).fill(0), new Array(72).fill(0), 2);
  eq("an empty 9 × 9 has many answers", empty.length, 2);
  check("and they keep the rules", empty.every((g) => S.check(9, new Array(81).fill(0), new Array(72).fill(0), new Array(72).fill(0), g)));
  check("it stops when its time is up, and says so", S.solveAll(9, new Array(81).fill(0), new Array(72).fill(0), new Array(72).fill(0), 2, -1).gaveUp === true);
  check("and doesn't say so when it finished", empty.gaveUp === false);
  // A chain of signs too long for the board: 1 < 2 < 3 < 4 across the top row makes its
  // last square 4, and a ^ under it asks for something bigger still.
  eq("signs that can't all hold", S.solveAll(4, new Array(16).fill(0), [1, 1, 1, ...new Array(9).fill(0)], [0, 0, 0, 1, ...new Array(8).fill(0)], 2).length, 0);
});

section("A step at a time", () => {
  // Every puzzle can be shown whole, one step at a time. Then with clues taken out, so there
  // are several answers: a step that says why must be right in every one that fits what's shown.
  const holds = (shown, a) => shown.every((v, i) => !v || v === a[i]);
  const fresh = (shown, s) => !shown[s.i];
  const agrees = (s, a) => a[s.i] === s.v;
  const add = (shown, s) => shown.map((v, i) => (i === s.i ? s.v : v));
  const complete = (shown, a) => shown.join() === a.join();
  const read = (n, text) => S.parse(text);
  const start = (p) => p.cells;
  const answers = (p, limit, ms) => S.solveAll(p.size, p.cells, p.across, p.down, limit, ms);
  const step = (p, shown, answer) => S.next(p.size, p.across, p.down, shown, answer);
  const thin = (p, rng) => {
    const drop = (list) => list.map((v) => (rng() < 0.12 ? 0 : v));
    return { size: p.size, cells: drop(p.cells), across: drop(p.across), down: drop(p.down) };
  };
  let steps = 0, reasoned = 0, ok = true;
  const walk = (p, all) => {
    const answer = all[0];
    let shown = start(p), left = 2000;
    for (let s; ok && (s = step(p, shown, answer)) && left--;) {
      steps++;
      if (s.why) reasoned++;
      const fits = all.filter((a) => holds(shown, a));
      const wrong = !fresh(shown, s) || !agrees(s, answer) || (s.why && !fits.every((a) => agrees(s, a)));
      if (wrong) { ok = false; check("a good step", false, `${S.write ? S.write(p) : p.cells} ${JSON.stringify(s)}`); }
      shown = add(shown, s);
    }
    if (ok && !complete(shown, answer)) { ok = false; check("it ends with the whole answer", false, S.write ? S.write(p) : p.cells); }
  };
  for (const n of S.SIZES) for (const text of P[n]) walk(read(n, text), answers(read(n, text), 1, Infinity));
  check(`every puzzle, to the end: ${steps} steps, ${reasoned} with a reason`, ok && reasoned / steps > 0.6, `${reasoned} of ${steps}`);
  const rng = Random.seeded(12);
  let several = 0;
  for (let t = 0; t < 80; t++) {
    const n = S.SIZES[t % 3], list = P[n];
    const p = thin(read(n, list[Math.floor(rng() * list.length)]), rng);
    const all = answers(p, 60, 1000);
    if (all.gaveUp || all.length < 2 || all.length >= 60) continue;
    several++;
    walk(p, all);
  }
  check(`and ${several} with several answers: no step claims too much`, ok && several >= 10, several);
});

done();
