// Hundred square: a calm practice tool for adding and taking away tens and then ones. Not a game:
// no score, no timer, no sound, nothing saved except the grown-ups' settings.
// The child sees a sum, taps where they think they'll land, then presses Hop and the grid hops there:
// tens first (down or up a row), then ones (right or left, wrapping at the row ends).
// Stretch settings: the grid can be blank (only the given squares numbered) or hidden until Check, and the
// question can hide the amount or the start (34 + ☐ = 57). Typed answers use the device's number keyboard.
// The sums and the hops are pure functions; the DOM code below only renders them.

export const HOLD_MS = 2000;
export const HOP_MS = 350;
export const PAUSE_MS = 500;
export const MIN = 1, MAX = 100;
export const LEVELS = [
  { id: 1, label: 'Add tens' },
  { id: 2, label: 'Add and take away tens' },
  { id: 3, label: 'Tens and ones' }
];
export const GRIDS = [
  { id: 'numbers', label: 'Numbers' },
  { id: 'blank', label: 'Blank' },
  { id: 'none', label: 'No grid' }
];
export const ASKS = [
  { id: 'answer', label: 'Answer' },
  { id: 'missing', label: 'Missing number' }
];
export const BOX = '☐';
export const DEFAULTS = Object.freeze({ level: 1, crossing: false, grid: 'numbers', ask: 'answer' });

// ── Pure logic ──
// Row and column of a square, both from 0: 1–10 is row 0, 91–100 is row 9
export const cellOf = n => ({ row: Math.ceil(n / 10) - 1, col: (n - 1) % 10 });

// The squares visited in order: the tens hops, then the ones hops
export function hopPath({ start, op, amount }) {
  const step = op === '-' ? -1 : 1;
  const tens = [], ones = [];
  let p = start;
  for (let i = 0; i < Math.floor(amount / 10); i++) { p += 10 * step; tens.push(p); }
  for (let i = 0; i < amount % 10; i++) { p += step; ones.push(p); }
  return { tens, ones, answer: p };
}

const tensAmounts = () => Array.from({ length: 9 }, (_, i) => (i + 1) * 10);
const mixedAmounts = () => Array.from({ length: 89 }, (_, i) => i + 11).filter(a => a % 10 !== 0);

// Every allowed sum for a level. Start and answer stay on the grid (1–100).
// Crossing off (level 3 only): the ones hops stay on one row.
export function validSums(level, { crossing = false } = {}) {
  const ops = level === 1 ? ['+'] : ['+', '-'];
  const amounts = level === 3 ? mixedAmounts() : tensAmounts();
  const out = [];
  for (const op of ops) for (let start = MIN; start <= MAX; start++) for (const amount of amounts) {
    const answer = op === '+' ? start + amount : start - amount;
    if (answer < MIN || answer > MAX) continue;
    if (level === 3 && !crossing) {
      const afterTens = op === '+' ? start + amount - amount % 10 : start - amount + amount % 10;
      if (cellOf(afterTens).row !== cellOf(answer).row) continue;
    }
    out.push({ start, op, amount });
  }
  return out;
}

const same = (a, b) => !!a && !!b && a.start === b.start && a.op === b.op && a.amount === b.amount;
const cache = new Map();
const sumsFor = (level, crossing) => {
  const key = `${level}:${level === 3 && !!crossing}`;
  if (!cache.has(key)) cache.set(key, validSums(level, { crossing: !!crossing }));
  return cache.get(key);
};

// One sum: + or − 50/50 (levels 2 and 3), then uniform from that op's list without prev. No retry loop.
export function pickSum(level, opts = {}, prev = null, rng = Math.random) {
  const all = sumsFor(level, opts && opts.crossing);
  const ops = level === 1 ? ['+'] : rng() < 0.5 ? ['+', '-'] : ['-', '+'];
  for (const op of ops) {
    const list = all.filter(s => s.op === op && !same(s, prev));
    if (list.length) return { ...list[Math.min(list.length - 1, Math.floor(rng() * list.length))] };
  }
  return null;
}

// Settings from storage, made safe: unknown values fall back to the defaults
export function readSettings(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  return {
    level: LEVELS.some(l => l.id === s.level) ? s.level : DEFAULTS.level,
    crossing: typeof s.crossing === 'boolean' ? s.crossing : DEFAULTS.crossing,
    grid: GRIDS.some(g => g.id === s.grid) ? s.grid : DEFAULTS.grid,
    ask: ASKS.some(a => a.id === s.ask) ? s.ask : DEFAULTS.ask
  };
}

// One question: a sum, and (Ask: Missing number) which part is hidden, amount or start, 50/50.
// No repeat means the same sum with the same part missing; the missing part is chosen first, so it's still one pick.
export function pickQuestion(level, opts = {}, prev = null, rng = Math.random) {
  const missing = opts && opts.ask === 'missing' ? (rng() < 0.5 ? 'amount' : 'start') : null;
  const prevSum = prev && (prev.missing || null) === missing ? prev : null;
  const sum = pickSum(level, opts, prevSum, rng);
  return sum && { ...sum, missing };
}
// The number that answers a question
export const solution = q => (q.missing === 'amount' ? q.amount : q.missing === 'start' ? q.start : hopPath(q).answer);
// The question line: 34 + 23, 34 + ☐ = 57, ☐ + 23 = 57
export function questionText(q) {
  if (!q) return '';
  const s = SIGN[q.op], answer = hopPath(q).answer;
  if (q.missing === 'amount') return `${q.start} ${s} ${BOX} = ${answer}`;
  if (q.missing === 'start') return `${BOX} ${s} ${q.amount} = ${answer}`;
  return `${q.start} ${s} ${q.amount}`;
}
// The question with the box filled in, for the result
export const filledText = q => `${q.start} ${SIGN[q.op]} ${q.amount} = ${hopPath(q).answer}`;

// The working line, step by step: 0 none, 1 the tens, 2 the tens and ones, 3 with the answer
const SIGN = { '+': '+', '-': '−' };
export function working(sum, stage) {
  if (!sum || stage <= 0) return '';
  const s = SIGN[sum.op], t = sum.amount - sum.amount % 10, o = sum.amount % 10;
  const answer = hopPath(sum).answer;
  if (!o || !t) return stage >= 3 ? `${sum.start} ${s} ${sum.amount} = ${answer}` : `${sum.start} ${s} ${sum.amount}`;
  const parts = [`${sum.start} ${s} ${t}`];
  if (stage >= 2) parts.push(`${s} ${o}`);
  if (stage >= 3) parts.push(`= ${answer}`);
  return parts.join(' ');
}
export const sumText = sum => (sum ? `${sum.start} ${SIGN[sum.op]} ${sum.amount}` : '');

// ── DOM ──
const COG = `<svg class="cog-ring" viewBox="0 0 64 64" aria-hidden="true"><circle class="ring-track" cx="32" cy="32" r="29"/><circle class="ring-fill" cx="32" cy="32" r="29" pathLength="100"/></svg>
<svg class="cog-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.5 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>`;
const CONFETTI_COLOURS = ['#FFC93C', '#0E9AA7', '#FF6B6B', '#3D348B', '#3DA35D'];
const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(cls, text) { const b = el('button', cls, text); b.type = 'button'; return b; }

function mount(container, ctx) {
  // ctx.say is never called: this activity is silent, even with sound on
  let prefs = readSettings(ctx.settings.load());
  const store = () => ctx.settings.save({ level: prefs.level, crossing: prefs.crossing, grid: prefs.grid, ask: prefs.ask });
  // Typed answers: Ask Missing number, or no grid to tap
  const typing = () => prefs.ask === 'missing' || prefs.grid === 'none';
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
  const stopTimers = () => { timers.forEach(clearTimeout); timers.clear(); };
  const undo = [];
  const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); undo.push(() => target.removeEventListener(type, fn, opts)); };

  // State: phase 'guess' | 'hopping' | 'result'. sum is the question (a sum plus .missing).
  // guess is the square tapped or typed; typed is the typed number (Missing number: the amount or the start).
  let sum = null, guess = null, typed = null, phase = 'guess', hopped = false, run = 0;

  const root = el('div', 'hundred');
  const side = el('div', 'hundred-side');
  const sumLine = el('h2', 'hundred-sum');
  const workLine = el('p', 'hundred-working');
  workLine.setAttribute('aria-live', 'polite');
  const prompt = el('p', 'hundred-prompt');
  prompt.setAttribute('aria-live', 'polite');
  const buttons = el('div', 'hundred-buttons');
  const dice = button('btn btn-plain hundred-new', '🎲');
  dice.setAttribute('aria-label', 'New sum');
  const hop = button('btn btn-primary hundred-hop', 'Hop');
  const replay = button('btn btn-teal hundred-replay', '↺');
  replay.setAttribute('aria-label', 'Watch the hops again');
  const check = button('btn btn-primary hundred-check', 'Check');
  buttons.append(dice, hop, check, replay);
  // The answer box: the device's own number keyboard; Done/Enter checks
  const answerRow = el('div', 'hundred-answer');
  const input = el('input', 'hundred-input');
  input.type = 'text';
  input.setAttribute('inputmode', 'numeric');
  input.setAttribute('enterkeyhint', 'done');
  input.setAttribute('pattern', '[0-9]*');
  input.setAttribute('maxlength', '3');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('aria-label', 'Your answer');
  answerRow.append(input);
  const note = el('p', 'hundred-note', 'Best on a tablet');
  side.append(sumLine, answerRow, workLine, prompt, buttons, note);

  const board = el('div', 'hundred-board');
  const frame = el('div', 'hundred-frame');
  const grid = el('div', 'hundred-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Hundred square');
  const cells = [null];
  for (let n = MIN; n <= MAX; n++) {
    const c = button('hundred-cell');
    c.dataset.n = String(n);
    c.setAttribute('aria-label', String(n));
    c.append(el('span', 'hundred-num', String(n)));
    c.addEventListener('click', () => place(n));
    cells.push(c);
    grid.append(c);
  }
  const arrows = document.createElementNS(SVG_NS, 'svg');
  arrows.setAttribute('class', 'hundred-arrows');
  arrows.setAttribute('aria-hidden', 'true');
  // Axes from 0 at the top-left corner: 1s to the right (red), 10s down (teal, the tens colour)
  const axes = document.createElementNS(SVG_NS, 'svg');
  axes.setAttribute('class', 'hundred-axes');
  axes.setAttribute('aria-hidden', 'true');
  frame.append(axes, grid, arrows);
  board.append(frame);

  const cog = button('cog hundred-cog');
  cog.setAttribute('aria-label', 'Grown-ups: press and hold');
  cog.innerHTML = COG;
  holdToOpen(cog, openPanel);

  root.append(side, board, cog);
  container.replaceChildren(root);

  // ── Rendering ──
  const MARKS = ['is-start', 'is-guess', 'is-ten', 'is-one', 'is-here', 'is-answer', 'is-right', 'wrap-out', 'wrap-in', 'is-shown'];
  // Blank grid: these squares show their numbers before the hops (the ones the question gives)
  const given = () => {
    const answer = hopPath(sum).answer;
    return sum.missing === 'amount' ? [sum.start, answer] : sum.missing === 'start' ? [answer] : [sum.start];
  };
  function setShown() {
    const g = given();
    cells.forEach(c => c && c.classList.toggle('is-shown', g.includes(+c.dataset.n)));
  }
  function clearMarks() {
    cells.forEach(c => c && c.classList.remove(...MARKS.filter(m => m !== 'is-start' && m !== 'is-guess' && m !== 'is-target')));
    if (sum) setShown();
    grid.classList.toggle('is-blank', prefs.grid === 'blank');
    clearArrows();
    root.querySelectorAll('.confetti').forEach(x => x.remove());
  }
  function setGuessMark() { cells.forEach(c => c && c.classList.toggle('is-guess', +c.dataset.n === guess)); }
  function setLocked() {
    const locked = phase !== 'guess' || typing();
    cells.forEach(c => { if (c) c.disabled = locked; });
    grid.classList.toggle('is-locked', locked);
    dice.disabled = phase === 'hopping';
    hop.disabled = phase !== 'guess' || guess === null;
    hop.classList.toggle('hidden', phase === 'result' || typing());
    check.classList.toggle('hidden', phase === 'result' || !typing());
    check.disabled = phase !== 'guess' || input.value === '';
    answerRow.classList.toggle('hidden', !typing());
    input.disabled = phase !== 'guess';
    // No grid: nothing to see until Check
    board.classList.toggle('is-waiting', prefs.grid === 'none' && !hopped);
    replay.classList.toggle('hidden', !hopped);
    replay.disabled = phase !== 'result';
  }

  const spoken = t => t.replace('−', 'take away').replace('+', 'add').replace('=', 'makes').replace(BOX, 'what number');
  const ask = () => (prefs.ask === 'missing' ? "What's the missing number?" : typing() ? "What's the answer?" : 'Where will you land?');
  // The squares marked from the start: the start (unless it's the missing part) and, for a missing amount, the answer
  function setGivenMarks() {
    const answer = hopPath(sum).answer;
    cells.forEach(c => { if (!c) return; const n = +c.dataset.n;
      c.classList.toggle('is-start', n === sum.start && sum.missing !== 'start');
      c.classList.toggle('is-target', sum.missing !== null && n === answer); });
  }
  function newSum() {
    stopTimers(); run++;
    sum = pickQuestion(prefs.level, prefs, sum);
    guess = null; typed = null; phase = 'guess'; hopped = false;
    input.value = '';
    clearMarks();
    setGivenMarks();
    setGuessMark();
    // The box is drawn (a bordered span the height of the digits); its text stays ☐ for copy and tests
    const parts = questionText(sum).split(BOX);
    sumLine.replaceChildren(...parts.flatMap((t, i) => (i ? [el('span', 'hundred-box', BOX), t] : [t])));
    sumLine.setAttribute('aria-label', spoken(questionText(sum)));
    workLine.textContent = '';
    prompt.textContent = ask();
    prompt.classList.remove('is-right');
    setLocked();
  }

  function place(n) {
    if (phase !== 'guess' || typing()) return;
    guess = n;
    setGuessMark();
    prompt.textContent = 'Now press Hop.';
    setLocked();
  }

  // Typing: digits only, up to 3
  input.addEventListener('input', () => {
    const v = input.value.replace(/\D/g, '').slice(0, 3);
    if (v !== input.value) input.value = v;
    prompt.textContent = v ? 'Now press Check.' : ask();
    setLocked();
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  // Check: the star goes where the typed answer puts you on the grid, then the hops play
  function submit() {
    if (phase !== 'guess' || !typing() || input.value === '') return;
    typed = Number(input.value);
    const at = sum.missing === 'amount' ? (sum.op === '-' ? sum.start - typed : sum.start + typed) : typed;
    guess = at >= MIN && at <= MAX ? at : null;
    input.blur(); // closes the keyboard so the hops can be seen
    setGuessMark();
    play();
  }

  // Wrap arrows: a short hook out of the end of one row and into the start of the next, in the margins
  let edge = 22;
  function clearArrows() {
    arrows.innerHTML = '<defs><marker id="hundred-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">'
      + '<path d="M0 0 10 5 0 10z" class="hundred-head"/></marker></defs>';
  }
  function drawWrap(from, to) {
    const W = grid.clientWidth, size = W / 10, a = cellOf(from), b = cellOf(to);
    const path = (d, cls) => { const p = document.createElementNS(SVG_NS, 'path'); p.setAttribute('d', d); p.setAttribute('class', cls); p.setAttribute('marker-end', 'url(#hundred-head)'); arrows.append(p); };
    const y1 = (a.row + 0.5) * size, y2 = (b.row + 0.5) * size, mid = (y1 + y2) / 2, m = edge * 0.85;
    if (to > from) { // + : off the right of the row end, in from the left of the next row
      path(`M ${W - 2} ${y1} C ${W + m} ${y1}, ${W + m} ${mid}, ${W + m * 0.4} ${mid + size * 0.12}`, 'hundred-wrap');
      path(`M ${-m * 0.4} ${mid - size * 0.12} C ${-m} ${mid}, ${-m} ${y2}, ${2} ${y2}`, 'hundred-wrap hundred-wrap-in');
    } else {          // − : off the left of the row start, in from the right of the row above
      path(`M 2 ${y1} C ${-m} ${y1}, ${-m} ${mid}, ${-m * 0.4} ${mid - size * 0.12}`, 'hundred-wrap');
      path(`M ${W + m * 0.4} ${mid + size * 0.12} C ${W + m} ${mid}, ${W + m} ${y2}, ${W - 2} ${y2}`, 'hundred-wrap hundred-wrap-in');
    }
    cells[from].classList.add('wrap-out'); cells[to].classList.add('wrap-in');
  }
  function redrawWraps() {
    if (!sum || phase === 'guess') return;
    clearArrows();
    root.querySelectorAll('.wrap-out').forEach(c => {
      const from = +c.dataset.n, path = hopPath(sum), seq = [sum.start, ...path.tens, ...path.ones];
      const i = seq.indexOf(from);
      if (i >= 0 && i < seq.length - 1) drawWrap(from, seq[i + 1]);
    });
  }

  function showResult(myRun) {
    if (myRun !== run) return;
    const { answer } = hopPath(sum);
    phase = 'result';
    workLine.textContent = working(sum, 3);
    if (sum.missing) sumLine.textContent = filledText(sum);
    grid.classList.remove('is-blank'); // the whole grid fills in
    cells.forEach(c => c && c.classList.remove('is-here'));
    cells[answer].classList.add('is-answer');
    const right = typing() ? typed === solution(sum) : guess === answer;
    prompt.classList.toggle('is-right', right);
    if (right) {
      cells[answer].classList.add('is-right');
      prompt.textContent = 'You worked it out!';
      if (!reduced()) frame.append(confetti());
    } else {
      prompt.textContent = `You thought ${typing() ? typed : guess}. It's ${typing() ? solution(sum) : answer}.`;
    }
    setLocked();
  }

  function play() {
    if (!sum || (guess === null && typed === null)) return;
    stopTimers();
    const myRun = ++run;
    phase = 'hopping'; hopped = true;
    clearMarks();
    cells[sum.start].classList.add('is-start', 'is-shown'); // the start shows once the hops begin
    prompt.textContent = 'Watch…';
    prompt.classList.remove('is-right');
    setLocked();
    const path = hopPath(sum);
    const steps = [...path.tens.map(n => ['ten', n]), ...path.ones.map(n => ['one', n])];
    let prev = sum.start;
    const mark = ([kind, n]) => {
      cells.forEach(c => c && c.classList.remove('is-here'));
      cells[n].classList.add(kind === 'ten' ? 'is-ten' : 'is-one', 'is-here', 'is-shown');
      if (kind === 'one' && cellOf(prev).row !== cellOf(n).row) drawWrap(prev, n);
      prev = n;
    };
    if (reduced()) { steps.forEach(mark); showResult(myRun); return; }
    const hasTens = path.tens.length > 0, hasOnes = path.ones.length > 0;
    workLine.textContent = working(sum, 1);
    let t = 0;
    steps.forEach((s, i) => {
      if (s[0] === 'one' && i === path.tens.length) {
        if (hasTens) t += PAUSE_MS;
        later(() => { if (myRun === run && hasTens) workLine.textContent = working(sum, 2); }, t);
      }
      t += HOP_MS;
      later(() => { if (myRun === run) mark(s); }, t);
    });
    later(() => showResult(myRun), t + (hasOnes || hasTens ? HOP_MS : 0));
  }

  function confetti() {
    const box = el('div', 'confetti');
    box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 28; i++) {
      const p = el('i', i % 3 === 0 ? 'round' : '');
      p.style.left = `${Math.random() * 100}%`;
      p.style.background = CONFETTI_COLOURS[i % CONFETTI_COLOURS.length];
      p.style.setProperty('--delay', `${(Math.random() * 0.3).toFixed(2)}s`);
      p.style.setProperty('--dur', `${(1 + Math.random() * 0.5).toFixed(2)}s`);
      p.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 120)}px`);
      box.append(p);
    }
    later(() => box.remove(), 2000);
    return box;
  }

  dice.addEventListener('click', () => { if (phase !== 'hopping') newSum(); });
  hop.addEventListener('click', () => { if (phase === 'guess' && guess !== null && !typing()) play(); });
  check.addEventListener('click', submit);
  replay.addEventListener('click', () => { if (phase === 'result') play(); });

  function drawAxes({ size, top, bottom, left, right, font }) {
    const W = left + size + right, H = top + size + bottom;
    axes.setAttribute('viewBox', `0 0 ${W} ${H}`);
    axes.style.width = `${W}px`; axes.style.height = `${H}px`;
    const ox = left - edge - 6, oy = top - 7;    // the 0 corner, just outside the wrap margins
    const sw = font * 0.16, head = font * 0.5;
    axes.innerHTML =
      `<path class="hundred-axis hundred-axis-x" d="M ${ox} ${oy} H ${left + size + right - head - 1}" stroke-width="${sw}"/>`
      + `<path class="hundred-axis-head hundred-axis-x" d="M ${W - 1} ${oy} l ${-head} ${-head * 0.55} v ${head * 1.1} z"/>`
      + `<path class="hundred-axis hundred-axis-y" d="M ${ox} ${oy} V ${top + size + 4 - head}" stroke-width="${sw}"/>`
      + `<path class="hundred-axis-head hundred-axis-y" d="M ${ox} ${top + size + 4} l ${-head * 0.55} ${-head} h ${head * 1.1} z"/>`
      + `<text class="hundred-axis-label hundred-axis-0" x="${ox}" y="${oy - 6}" text-anchor="middle" font-size="${font}">0</text>`
      + `<text class="hundred-axis-label hundred-axis-x" x="${W - 2}" y="${oy - 6}" text-anchor="end" font-size="${font}">1s</text>`
      + `<text class="hundred-axis-label hundred-axis-y" x="${ox - 4}" y="${top + size + 4 + font}" text-anchor="start" font-size="${font}">10s</text>`;
  }

  // ── Size: squares as large as fit the board ──
  const fit = () => {
    const w = board.clientWidth, h = board.clientHeight;
    if (w <= 0 || h <= 0) return;
    const gap = Math.min(w, h) < 500 ? 2 : 4;
    const small = Math.min(w, h) < 500;
    edge = small ? 12 : 22;                      // room either side for the wrap hooks
    const font = small ? 15 : 20;                // axis labels
    const top = Math.round(font * 1.6), bottom = Math.round(font * 1.4), left = edge + 14, right = edge;
    const cell = Math.max(16, Math.floor((Math.min(w - left - right, h - top - bottom) - 9 * gap) / 10));
    root.style.setProperty('--cell', `${cell}px`);
    root.style.setProperty('--cell-gap', `${gap}px`);
    const size = 10 * cell + 9 * gap;
    frame.style.padding = `${top}px ${right}px ${bottom}px ${left}px`;
    arrows.setAttribute('viewBox', `${-edge} 0 ${size + 2 * edge} ${size}`);
    arrows.style.top = `${top}px`;
    arrows.style.left = `${left - edge}px`;
    arrows.style.width = `${size + 2 * edge}px`;
    arrows.style.height = `${size}px`;
    drawAxes({ size, top, bottom, left, right, font });
    redrawWraps();
  };
  listen(window, 'resize', fit);
  let ro = null;
  if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(fit); ro.observe(board); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (root.isConnected) fit(); });

  // Press and hold (pointer or Enter/Space) for HOLD_MS; a tap does nothing. The same pattern as Flashcards.
  function holdToOpen(btn, open) {
    let timer = null;
    const cancel = () => { if (timer) clearTimeout(timer); timer = null; btn.classList.remove('holding'); };
    const start = e => {
      if (e.type === 'keydown') { if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); e.stopPropagation(); }
      if (e.type === 'pointerdown' && e.button !== 0) return;
      cancel();
      btn.classList.add('holding');
      timer = setTimeout(() => { timer = null; btn.classList.remove('holding'); open(); }, HOLD_MS);
    };
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('keydown', start);
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(t => btn.addEventListener(t, cancel));
    btn.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') cancel(); });
    btn.addEventListener('contextmenu', e => e.preventDefault());
    btn.addEventListener('click', e => e.preventDefault());
    undo.push(cancel);
  }

  // ── Grown-ups panel: level, crossing, grid and ask. Closing after a change deals a new question. ──
  function openPanel() {
    if (root.querySelector('.hundred-panel')) return;
    const before = { ...prefs };
    const overlay = el('div', 'corner hundred-panel');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'hundred-panel-title');
    const panel = el('div', 'corner-panel hundred-panel-body');
    const title = el('h2', '', 'Grown-ups'); title.id = 'hundred-panel-title';
    const levels = el('div', 'hundred-levels');
    LEVELS.forEach(l => {
      const b = button('btn mode-btn hundred-level', l.label);
      b.dataset.level = String(l.id);
      b.addEventListener('click', () => { prefs = { ...prefs, level: l.id }; store(); render(); });
      levels.append(b);
    });
    const cross = button('btn btn-toggle hundred-crossing');
    cross.append(el('span', '', 'Ones can cross a row'), el('span', 'state'));
    cross.addEventListener('click', () => { prefs = { ...prefs, crossing: !prefs.crossing }; store(); render(); });
    const choiceRow = (heading, key, list, cls) => {
      const wrap = el('div', 'hundred-choice');
      const h = el('h3', 'hundred-choice-title', heading);
      const row = el('div', 'hundred-choice-row');
      list.forEach(o => {
        const b = button(`btn mode-btn ${cls}`, o.label);
        b.dataset[key] = o.id;
        b.addEventListener('click', () => { prefs = { ...prefs, [key]: o.id }; store(); render(); });
        row.append(b);
      });
      wrap.append(h, row);
      return wrap;
    };
    const grids = choiceRow('Grid', 'grid', GRIDS, 'hundred-grid-opt');
    const asks = choiceRow('Ask', 'ask', ASKS, 'hundred-ask-opt');
    const done = button('btn btn-primary hundred-done', 'Done');
    const render = () => {
      levels.querySelectorAll('.hundred-level').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.level === prefs.level)));
      cross.setAttribute('aria-pressed', String(prefs.crossing));
      cross.classList.toggle('hidden', prefs.level !== 3);
      grids.querySelectorAll('.hundred-grid-opt').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.grid === prefs.grid)));
      asks.querySelectorAll('.hundred-ask-opt').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ask === prefs.ask)));
    };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const close = () => {
      if (!overlay.isConnected) return;
      overlay.remove();
      document.removeEventListener('keydown', onKey);
      if (['level', 'crossing', 'grid', 'ask'].some(k => before[k] !== prefs[k])) newSum();
      cog.focus({ preventScroll: true });
    };
    done.addEventListener('click', close);
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);
    undo.push(() => document.removeEventListener('keydown', onKey));
    panel.append(title, levels, cross, grids, asks, done);
    overlay.append(panel);
    render();
    root.append(overlay);
    done.focus({ preventScroll: true });
  }

  newSum();
  fit();
  return () => { stopTimers(); run++; if (ro) ro.disconnect(); undo.forEach(fn => { try { fn(); } catch (e) { /* already gone */ } }); container.replaceChildren(); };
}

export default {
  id: 'hundred',
  title: 'Hundred square',
  icon: 'img/hundred.svg',
  mount
};
