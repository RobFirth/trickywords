// Groups: a calm practice tool for equal groups and multiplication. Not a game: no score, no timer,
// no sound, nothing saved except the grown-ups' settings.
// Two wheels spin: the table wheel gives the size of each group, the groups wheel how many groups.
// The child works out the answer first (typed, or made from tens and ones pieces), then presses Check
// and the groups build as rings of dots with running totals. Grown-ups can add an array view, and in
// tens and ones mode the dots finally regroup into tens bars and loose ones.
// The spins and sums are pure functions; the DOM code below only renders them.

export const HOLD_MS = 2000;
export const SPIN_MS = 2500;        // one wheel's spin
export const STAGGER_MS = 300;      // the groups wheel starts this long after the table wheel
export const RING_MS = 400;         // one ring of dots
export const ARRAY_DELAY_MS = 800;  // the pause before the array, and before Make tens
export const MOVE_MS = 600;         // dots sliding into the array or the tens bars
export const EXCHANGE_MS = 500;     // ten ones sliding together into a ten
export const EXCHANGE_LINE_MS = 1500;
export const TABLES = [2, 3, 4, 5, 10];
export const GROUPS = Array.from({ length: 12 }, (_, i) => i + 1);
export const MAX_TENS = 12, MAX_ONES = 9;
export const ORDERS = [
  { id: 'fixed', label: 'Groups × size' },
  { id: 'mixed', label: 'Mixed' }
];
export const SHOWS = [
  { id: 'groups', label: 'Groups' },
  { id: 'array', label: 'Groups then array' }
];
export const ANSWERS = [
  { id: 'type', label: 'Typed number' },
  { id: 'pieces', label: 'Tens and ones' }
];
export const DEFAULTS = Object.freeze({ tables: Object.freeze([2, 5, 10]), order: 'fixed', show: 'groups', answer: 'type' });

// ── Pure logic ──
// Settings from storage, made safe: unknown values fall back to the defaults; unknown tables are dropped
export function readSettings(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const tables = Array.isArray(s.tables) ? TABLES.filter(t => s.tables.includes(t)) : [];
  return {
    tables: tables.length ? tables : [...DEFAULTS.tables],
    order: ORDERS.some(o => o.id === s.order) ? s.order : DEFAULTS.order,
    show: SHOWS.some(o => o.id === s.show) ? s.show : DEFAULTS.show,
    answer: ANSWERS.some(o => o.id === s.answer) ? s.answer : DEFAULTS.answer
  };
}

// One spin: a { size, groups } pair, uniform over every pair the tables allow minus prev (never retried),
// then the order: fixed never flips, mixed flips 50/50
export function pickSpin(settings, prev = null, rng = Math.random) {
  const s = readSettings(settings);
  const pairs = [];
  for (const size of s.tables) for (const groups of GROUPS) {
    if (prev && prev.size === size && prev.groups === groups) continue;
    pairs.push({ size, groups });
  }
  const pick = pairs[Math.min(pairs.length - 1, Math.floor(rng() * pairs.length))];
  return { ...pick, flipped: s.order === 'mixed' && rng() < 0.5 };
}

// 4 groups of 5: '4 × 5', or '5 × 4' when flipped. The picture is always 4 groups of 5.
export const sentence = spin => (spin.flipped ? `${spin.size} × ${spin.groups}` : `${spin.groups} × ${spin.size}`);
export const answer = spin => spin.size * spin.groups;
// The running totals: 5, 10, 15, 20
export const countOn = spin => Array.from({ length: spin.groups }, (_, i) => (i + 1) * spin.size);

// The rotation (degrees, clockwise) that puts value's segment centre under the pointer at the top, after
// `turns` full turns forward from `from`. Segment i is centred i × (360 / n) degrees clockwise from the top.
export function wheelAngle(segments, value, turns = 0, from = 0) {
  const n = segments.length, i = Math.max(0, segments.indexOf(value));
  const target = ((-i * 360 / n) % 360 + 360) % 360;
  const fromMod = ((from % 360) + 360) % 360;
  let step = (target - fromMod + 360) % 360;
  if (step > 359.999) step = 0;
  return from + step + 360 * turns;
}
// The segment under the pointer for a rotation (the inverse of wheelAngle)
export function valueAt(segments, angle) {
  const n = segments.length, seg = 360 / n;
  const a = ((-angle % 360) + 360) % 360;
  return segments[Math.round(a / seg) % n];
}

// Tens and ones pieces
export const piecesValue = p => p.tens * 10 + p.ones;
export const tensAndOnes = n => ({ tens: Math.floor(n / 10), ones: n % 10 });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// 35 → '3 tens and 5 ones = 35'
export function tensLine(n) {
  const { tens, ones } = tensAndOnes(n);
  return `${plural(tens, 'ten')} and ${plural(ones, 'one')} = ${n}`;
}
// Adding a piece: ten ones never stay loose. Returns the new pieces and whether a ten was made.
export function addPiece(p, kind) {
  if (kind === 'ten') return p.tens < MAX_TENS ? { pieces: { tens: p.tens + 1, ones: p.ones }, exchanged: false } : { pieces: { ...p }, exchanged: false };
  if (p.tens >= MAX_TENS && p.ones >= MAX_ONES) return { pieces: { ...p }, exchanged: false };
  if (p.ones + 1 === 10) return { pieces: { tens: p.tens + 1, ones: 0 }, exchanged: true };
  return { pieces: { tens: p.tens, ones: p.ones + 1 }, exchanged: false };
}

// Where the dots sit in a ring, as fractions of the ring's diameter from its centre: easy to subitise
const PATTERNS = {
  2: [[-0.19, 0], [0.19, 0]],
  3: [[0, -0.19], [-0.2, 0.14], [0.2, 0.14]],
  4: [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]],
  5: [[-0.2, -0.2], [0.2, -0.2], [0, 0], [-0.2, 0.2], [0.2, 0.2]],
  10: [-0.32, -0.16, 0, 0.16, 0.32].flatMap(x => [[x, -0.09]]).concat([-0.32, -0.16, 0, 0.16, 0.32].map(x => [x, 0.09]))
};
export function ringPattern(size) {
  if (PATTERNS[size]) return PATTERNS[size];
  return Array.from({ length: size }, (_, i) => [0.25 * Math.sin(2 * Math.PI * i / size), -0.25 * Math.cos(2 * Math.PI * i / size)]);
}

// ── DOM ──
const COG = `<svg class="cog-ring" viewBox="0 0 64 64" aria-hidden="true"><circle class="ring-track" cx="32" cy="32" r="29"/><circle class="ring-fill" cx="32" cy="32" r="29" pathLength="100"/></svg>
<svg class="cog-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.5 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>`;
const CONFETTI_COLOURS = ['#FFC93C', '#0E9AA7', '#FF6B6B', '#3D348B', '#3DA35D'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const WHEEL_R = 100;
const TINTS = { table: ['#FFFFFF', '#FDE2DC', '#F9C4B8'], groups: ['#FFFFFF', '#D5EEF0', '#A9DDE2'] };
// The pieces, drawn: a ten is a bar of ten dots, a one a single dot, both standing on the slot's floor
const TEN_SVG = '<svg viewBox="0 0 20 76" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><rect x="1.5" y="1.5" width="17" height="73" rx="8.5" class="groups-piece-box"/>'
  + Array.from({ length: 10 }, (_, i) => `<circle cx="10" cy="${9 + i * 6.45}" r="2.9"/>`).join('') + '</svg>';
const ONE_SVG = '<svg viewBox="0 0 20 76" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><rect x="1.5" y="57.5" width="17" height="17" rx="8.5" class="groups-piece-box"/><circle cx="10" cy="66" r="2.9"/></svg>';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function button(cls, text) { const b = el('button', cls, text); b.type = 'button'; return b; }
function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function mount(container, ctx) {
  // ctx.say is never called: this activity is silent, even with sound on
  let prefs = readSettings(ctx.settings.load());
  const store = () => ctx.settings.save({ tables: [...prefs.tables], order: prefs.order, show: prefs.show, answer: prefs.answer });
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const landscape = () => { try { return matchMedia('(orientation: landscape)').matches; } catch (e) { return innerWidth > innerHeight; } };
  // Tests can shorten every timing (window.__groupsTimeScale, set before the game opens); real use is 1
  const scale = (() => { try { const s = Number(window.__groupsTimeScale); return s > 0 && s <= 1 ? s : 1; } catch (e) { return 1; } })();
  const ms = t => Math.round(t * scale);

  const timers = new Set();
  const later = (fn, t) => { const id = setTimeout(() => { timers.delete(id); fn(); }, t); timers.add(id); return id; };
  const stopTimers = () => { timers.forEach(clearTimeout); timers.clear(); };
  const undo = [];
  const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); undo.push(() => target.removeEventListener(type, fn, opts)); };

  // State. phase: 'idle' | 'spinning' | 'answer' | 'building' | 'result'
  let phase = 'idle', spin = null, given = null, built = false, run = 0;
  let pieces = { tens: 0, ones: 0 }, exchanging = false;
  let undoStack = []; // the slot before each change, newest last; Undo steps back through it
  let stage = 'groups'; // the build's view: 'groups' | 'array' | 'tens'
  let exchangeRun = 0;  // the 'ten ones make a ten' line clears only if no newer exchange replaced it
  let rings = [], dots = [], bars = []; // the build's elements

  const root = el('div', 'groups');
  root.style.setProperty('--groups-move', `${ms(MOVE_MS)}ms`);
  root.style.setProperty('--groups-exchange', `${ms(EXCHANGE_MS)}ms`);
  const left = el('div', 'groups-left');
  const main = el('div', 'groups-main');

  // ── Wheels ──
  const wheelsBox = el('div', 'groups-wheels');
  function makeWheel(kind, label) {
    // The whole wheel is a button: a tap spins both wheels, like Spin
    const box = button(`groups-wheel groups-wheel-${kind}`);
    const svg = svgEl('svg', { viewBox: `${-WHEEL_R - 6} ${-WHEEL_R - 20} ${2 * WHEEL_R + 12} ${2 * WHEEL_R + 26}`, class: 'groups-wheel-svg', role: 'img' });
    const rotor = svgEl('g', { class: 'groups-rotor' });
    const pointer = svgEl('path', { class: 'groups-pointer', d: `M 0 ${-WHEEL_R + 10} L -13 ${-WHEEL_R - 16} L 13 ${-WHEEL_R - 16} Z` });
    svg.append(rotor, pointer);
    box.append(svg, el('span', 'groups-wheel-label', label));
    box.addEventListener('click', () => doSpin());
    return { kind, label, box, svg, rotor, segments: [], angle: 0 };
  }
  const tableWheel = makeWheel('table', 'Size of each group');
  const groupsWheel = makeWheel('groups', 'How many groups');
  wheelsBox.append(tableWheel.box, groupsWheel.box);

  function drawWheel(w, segments) {
    w.segments = segments.slice();
    const n = segments.length, seg = 360 / n, tints = TINTS[w.kind];
    const pt = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`; };
    w.rotor.replaceChildren();
    segments.forEach((v, i) => {
      const fill = n === 1 ? tints[1] : (n % 2 === 1 && i === n - 1 ? tints[2] : tints[i % 2]);
      const shape = n === 1 ? svgEl('circle', { cx: 0, cy: 0, r: WHEEL_R })
        : svgEl('path', { d: `M 0 0 L ${pt(i * seg - seg / 2, WHEEL_R)} A ${WHEEL_R} ${WHEEL_R} 0 0 1 ${pt(i * seg + seg / 2, WHEEL_R)} Z` });
      shape.setAttribute('class', 'groups-segment');
      shape.setAttribute('fill', fill);
      const r = n > 6 ? WHEEL_R * 0.74 : n === 1 ? WHEEL_R * 0.52 : WHEEL_R * 0.6;
      const text = svgEl('text', { class: 'groups-segment-num', x: 0, y: -r, 'font-size': n > 6 ? 27 : n === 1 ? 56 : 46, 'text-anchor': 'middle', 'dominant-baseline': 'central', transform: `rotate(${i * seg})` });
      text.textContent = String(v);
      w.rotor.append(shape, text);
    });
    w.rotor.append(svgEl('circle', { class: 'groups-hub', cx: 0, cy: 0, r: 9 }));
    setWheel(w, w.angle, false);
  }
  function setWheel(w, angle, animate) {
    w.angle = angle;
    w.rotor.style.transition = animate ? `transform ${ms(SPIN_MS)}ms cubic-bezier(.15, .7, .2, 1)` : 'none';
    w.rotor.style.transform = `rotate(${angle}deg)`;
    w.svg.dataset.angle = String(angle);
    w.svg.setAttribute('aria-label', phase === 'spinning' ? `${w.label}: spinning` : spin ? `${w.label}: ${valueAt(w.segments, angle)}` : w.label);
  }
  const turnsNow = () => 3 + Math.floor(Math.random() * 3);

  const spinRow = el('div', 'groups-spinrow');
  const spinBtn = button('btn btn-primary groups-spin', 'Spin');
  const replay = button('btn btn-teal groups-replay', '↺');
  replay.setAttribute('aria-label', 'Watch the groups again');
  spinRow.append(spinBtn, replay);

  // ── The question: sentence, answer box, Check, working line, prompt ──
  const question = el('div', 'groups-question');
  const askRow = el('div', 'groups-askrow');
  const sentenceEl = el('h2', 'groups-sentence');
  const sumEl = el('span', 'groups-sum');
  const input = el('input', 'groups-input');
  input.type = 'text';
  input.setAttribute('inputmode', 'numeric');
  input.setAttribute('enterkeyhint', 'done');
  input.setAttribute('pattern', '[0-9]*');
  input.setAttribute('maxlength', '3');
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('aria-label', 'Your answer');
  const box = el('span', 'groups-box', '?');
  box.setAttribute('aria-live', 'polite');
  const check = button('btn btn-primary groups-check', 'Check');
  askRow.append(sentenceEl, check);
  const workLine = el('p', 'groups-working');
  workLine.setAttribute('aria-live', 'polite');
  const prompt = el('p', 'groups-prompt');
  prompt.setAttribute('aria-live', 'polite');
  question.append(askRow, workLine, prompt);

  // ── Tens and ones pieces ──
  const piecesBox = el('div', 'groups-pieces');
  const slot = el('div', 'groups-slot');
  slot.setAttribute('role', 'group');
  slot.setAttribute('aria-label', 'Your answer in tens and ones');
  const exchangeLine = el('p', 'groups-exchange');
  exchangeLine.setAttribute('aria-live', 'polite');
  const pieceBtns = el('div', 'groups-piece-btns');
  const addTen = button('btn btn-plain groups-add groups-add-ten');
  addTen.innerHTML = `<span class="groups-add-pic">${TEN_SVG}</span><span>ten</span>`;
  addTen.setAttribute('aria-label', 'Add a ten');
  const addOne = button('btn btn-plain groups-add groups-add-one');
  addOne.innerHTML = `<span class="groups-add-pic">${ONE_SVG}</span><span>one</span>`;
  addOne.setAttribute('aria-label', 'Add a one');
  const undoBtn = button('btn btn-plain groups-undo');
  undoBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
  undoBtn.setAttribute('aria-label', 'Undo');
  pieceBtns.append(addTen, addOne, undoBtn);
  piecesBox.append(slot, exchangeLine, pieceBtns);

  // ── The build: rings of dots in one SVG, then the array and the tens ──
  const build = el('div', 'groups-build');
  const buildSvg = svgEl('svg', { class: 'groups-svg', 'aria-hidden': 'true' });
  const caption = el('p', 'groups-caption');
  caption.setAttribute('aria-live', 'polite');
  build.append(buildSvg, caption);

  const cog = button('cog groups-cog');
  cog.setAttribute('aria-label', 'Grown-ups: press and hold');
  cog.innerHTML = COG;
  holdToOpen(cog, openPanel);

  left.append(wheelsBox, spinRow, piecesBox);
  main.append(question, build);
  root.append(left, main, cog);
  container.replaceChildren(root);

  // ── Rendering ──
  function renderSentence() {
    sentenceEl.classList.toggle('is-idle', !spin || phase === 'spinning');
    if (phase === 'idle') { sentenceEl.replaceChildren('Spin to start'); sentenceEl.removeAttribute('aria-label'); return; }
    if (phase === 'spinning') { sentenceEl.replaceChildren('Spinning…'); sentenceEl.removeAttribute('aria-label'); return; }
    sumEl.textContent = `${sentence(spin)} =`;
    sentenceEl.replaceChildren(sumEl, prefs.answer === 'pieces' ? box : input);
    sentenceEl.setAttribute('aria-label', `${sentence(spin).replace('×', 'times')} makes what number`);
  }
  function renderPieces(fresh = false) {
    const list = [...Array(pieces.tens).fill('ten'), ...Array(pieces.ones).fill('one')];
    slot.replaceChildren(...list.map((kind, i) => {
      const b = button(`groups-piece is-${kind}`);
      b.dataset.kind = kind;
      b.innerHTML = kind === 'ten' ? TEN_SVG : ONE_SVG;
      b.setAttribute('aria-label', `Take away a ${kind}`);
      if (fresh && kind === 'ten' && i === pieces.tens - 1 && !reduced()) b.classList.add('is-new');
      b.addEventListener('click', () => removePiece(kind));
      return b;
    }));
    if (!list.length) slot.append(el('span', 'groups-slot-empty', 'Tap a ten or a one'));
    const v = piecesValue(pieces);
    box.textContent = v ? String(v) : '?';
  }
  function setLocked() {
    root.dataset.phase = phase;
    const answering = phase === 'answer';
    spinBtn.disabled = phase === 'spinning' || phase === 'building';
    tableWheel.box.disabled = groupsWheel.box.disabled = spinBtn.disabled;
    replay.classList.toggle('hidden', !built || phase === 'spinning' || phase === 'answer' || phase === 'idle');
    replay.disabled = phase !== 'result';
    check.classList.toggle('hidden', !answering);
    check.disabled = !answering || exchanging || (prefs.answer === 'pieces' ? piecesValue(pieces) === 0 : input.value === '');
    input.disabled = !answering;
    piecesBox.classList.toggle('hidden', prefs.answer !== 'pieces');
    const piecesOn = answering && !exchanging;
    addTen.disabled = !piecesOn || pieces.tens >= MAX_TENS;
    addOne.disabled = !piecesOn || (pieces.tens >= MAX_TENS && pieces.ones >= MAX_ONES);
    undoBtn.disabled = !piecesOn || undoStack.length === 0;
    slot.querySelectorAll('.groups-piece').forEach(b => { b.disabled = !piecesOn; });
    slot.classList.toggle('is-locked', !piecesOn);
    cog.classList.toggle('is-busy', phase === 'spinning');
  }
  const ask = () => (prefs.answer === 'pieces' ? 'Make the answer with tens and ones.' : "What's the answer?");
  function answerPrompt() {
    const has = prefs.answer === 'pieces' ? piecesValue(pieces) > 0 : input.value !== '';
    prompt.textContent = has ? 'Now press Check.' : ask();
  }

  function clearBuild() {
    buildSvg.replaceChildren();
    rings = []; dots = []; bars = [];
    caption.textContent = '';
    workLine.textContent = '';
    stage = 'groups';
    root.querySelectorAll('.confetti').forEach(x => x.remove());
  }
  function resetAnswer() {
    input.value = '';
    pieces = { tens: 0, ones: 0 }; exchanging = false; undoStack = [];
    exchangeLine.textContent = '';
    renderPieces();
  }

  // ── Spin ──
  function doSpin(force = false) {
    if (!force && (phase === 'spinning' || phase === 'building')) return;
    stopTimers(); run++;
    const myRun = run;
    spin = pickSpin(prefs, spin);
    given = null; built = false;
    clearBuild(); resetAnswer();
    prompt.textContent = ''; prompt.classList.remove('is-right');
    input.blur();
    const tableTo = wheelAngle(tableWheel.segments, spin.size, reduced() ? 0 : turnsNow(), tableWheel.angle);
    const groupsTo = wheelAngle(groupsWheel.segments, spin.groups, reduced() ? 0 : turnsNow(), groupsWheel.angle);
    if (reduced()) {
      phase = 'answer';
      setWheel(tableWheel, tableTo, false); setWheel(groupsWheel, groupsTo, false);
      showQuestion();
      return;
    }
    phase = 'spinning';
    renderSentence(); setLocked();
    setWheel(tableWheel, tableTo, true);
    later(() => { if (myRun === run) setWheel(groupsWheel, groupsTo, true); }, ms(STAGGER_MS));
    later(() => { if (myRun === run) { phase = 'answer'; setWheel(tableWheel, tableTo, false); setWheel(groupsWheel, groupsTo, false); showQuestion(); } }, ms(STAGGER_MS + SPIN_MS));
  }
  function showQuestion() {
    renderSentence();
    answerPrompt();
    setLocked();
    if (prefs.answer === 'type') { try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); } }
  }

  // ── Answering ──
  input.addEventListener('input', () => {
    const v = input.value.replace(/\D/g, '').slice(0, 3);
    if (v !== input.value) input.value = v;
    if (phase === 'answer') answerPrompt();
    setLocked();
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  check.addEventListener('click', submit);

  function addPieceOf(kind) {
    if (phase !== 'answer' || exchanging) return;
    const { pieces: next, exchanged } = addPiece(pieces, kind);
    if (!exchanged) {
      if (next.tens === pieces.tens && next.ones === pieces.ones) return;
      undoStack.push({ ...pieces });
      pieces = next; renderPieces(); answerPrompt(); setLocked();
      return;
    }
    // The tenth one: show ten loose ones, slide them together, then a ten bar pops in.
    // Undo afterwards goes back to the nine ones, never to ten loose ones.
    undoStack.push({ ...pieces });
    exchangeLine.textContent = '10 ones make 1 ten';
    const lineRun = ++exchangeRun;
    const clearLine = () => later(() => { if (lineRun === exchangeRun) exchangeLine.textContent = ''; }, ms(EXCHANGE_LINE_MS));
    if (reduced()) {
      pieces = next; renderPieces(); answerPrompt(); setLocked(); clearLine();
      return;
    }
    exchanging = true;
    pieces = { tens: pieces.tens, ones: 10 };
    renderPieces(); answerPrompt(); setLocked();
    const ones = [...slot.querySelectorAll('.groups-piece.is-one')];
    const first = ones[0].getBoundingClientRect();
    ones.forEach(o => o.style.setProperty('--dx', `${first.left - o.getBoundingClientRect().left}px`));
    void slot.offsetWidth;
    ones.forEach(o => o.classList.add('is-merging'));
    const myRun = run;
    later(() => {
      if (myRun !== run) return;
      exchanging = false;
      pieces = next; renderPieces(true); answerPrompt(); setLocked(); clearLine();
    }, ms(EXCHANGE_MS));
  }
  function removePiece(kind) {
    if (phase !== 'answer' || exchanging) return;
    const before = { ...pieces };
    if (kind === 'ten' && pieces.tens > 0) pieces = { ...pieces, tens: pieces.tens - 1 };
    else if (kind === 'one' && pieces.ones > 0) pieces = { ...pieces, ones: pieces.ones - 1 };
    else return;
    undoStack.push(before);
    renderPieces(); answerPrompt(); setLocked();
  }
  // Undo: the slot as it was before the last change (an added or removed piece, or an exchange)
  function undoPiece() {
    if (phase !== 'answer' || exchanging || !undoStack.length) return;
    pieces = undoStack.pop();
    exchangeRun++; exchangeLine.textContent = '';
    renderPieces(); answerPrompt(); setLocked();
  }
  undoBtn.addEventListener('click', undoPiece);
  addTen.addEventListener('click', () => addPieceOf('ten'));
  addOne.addEventListener('click', () => addPieceOf('one'));

  function submit() {
    if (phase !== 'answer' || exchanging) return;
    if (prefs.answer === 'pieces') { if (!piecesValue(pieces)) return; given = piecesValue(pieces); }
    else { if (input.value === '') return; given = Number(input.value); }
    input.blur(); // closes the keyboard so the groups can be seen
    play();
  }

  // ── The build ──
  function makeBuild() {
    clearBuild();
    const ringLayer = svgEl('g', { class: 'groups-rings' }), barLayer = svgEl('g', { class: 'groups-bars' }), dotLayer = svgEl('g', { class: 'groups-dots' });
    const totals = countOn(spin);
    for (let k = 0; k < spin.groups; k++) {
      const g = svgEl('g', { class: 'groups-ring' });
      g.dataset.k = String(k);
      const c = svgEl('circle', { class: 'groups-ring-circle', cx: 0, cy: 0 });
      const t = svgEl('text', { class: 'groups-total', x: 0, 'text-anchor': 'middle' });
      t.textContent = String(totals[k]);
      g.append(c, t);
      ringLayer.append(g);
      rings.push({ g, c, t });
      for (let i = 0; i < spin.size; i++) {
        const d = svgEl('circle', { class: 'groups-dot', cx: 0, cy: 0 });
        d.dataset.k = String(k); d.dataset.i = String(i);
        dotLayer.append(d);
        dots.push({ d, k, i });
      }
    }
    const { tens } = tensAndOnes(answer(spin));
    for (let j = 0; j < tens; j++) { const r = svgEl('rect', { class: 'groups-bar' }); barLayer.append(r); bars.push(r); }
    buildSvg.append(ringLayer, barLayer, dotLayer);
    layout();
  }

  // Positions for the current stage, in the SVG's own pixels
  function layout() {
    if (!spin || !rings.length) return;
    const W = Math.max(1, buildSvg.clientWidth), H = Math.max(1, buildSvg.clientHeight);
    buildSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const n = answer(spin);
    // Rings: up to 4 across in landscape, 3 in portrait, as big as fit
    const cols = Math.min(spin.groups, landscape() ? 4 : 3), rows = Math.ceil(spin.groups / cols);
    const label = Math.max(16, Math.min(28, (H / rows) * 0.17));
    const gapX = Math.max(8, Math.min(20, W * 0.02)), gapY = 6;
    const D = Math.max(20, Math.min(210, (W - gapX * (cols - 1) - 4) / cols, (H - rows * (label + 4) - gapY * (rows - 1) - 4) / rows));
    const gridW = cols * D + (cols - 1) * gapX;
    const x0 = (W - gridW) / 2 + D / 2, y0 = D / 2 + 2;
    const centre = k => ({ x: x0 + (k % cols) * (D + gapX), y: y0 + Math.floor(k / cols) * (D + label + 4 + gapY) });
    rings.forEach((r, k) => {
      const c = centre(k);
      r.g.setAttribute('transform', `translate(${c.x.toFixed(1)} ${c.y.toFixed(1)})`);
      r.c.setAttribute('r', (D / 2 - 2).toFixed(1));
      r.t.setAttribute('y', (D / 2 + label * 0.85).toFixed(1));
      r.t.setAttribute('font-size', (label * 0.9).toFixed(1));
    });
    const pattern = ringPattern(spin.size), ringDot = D * (spin.size === 10 ? 0.06 : 0.085);
    // Array: one row per group
    const s = Math.max(6, Math.min(44, (W - 8) / spin.size, (H - 8) / spin.groups));
    const ax0 = (W - (spin.size - 1) * s) / 2, ay0 = Math.max(s / 2 + 4, (H - (spin.groups - 1) * s) / 2); // centred, so the caption stays close
    // Tens: bars standing side by side, then the loose ones along the floor
    const { tens, ones } = tensAndOnes(n);
    const unitsW = tens * 1.5 + (ones ? (tens ? 0.6 : 0) + ones * 1.3 : 0);
    const t = Math.max(5, Math.min(34, (W - 8) / Math.max(1, unitsW), (H - 8) / 10.4));
    const tw = unitsW * t, tx0 = (W - tw) / 2, ty0 = Math.max(t * 0.7 + 2, (H - 9 * t) / 2);
    const barX = j => tx0 + j * 1.5 * t + 0.75 * t;
    const oneX = q => tx0 + tens * 1.5 * t + (tens ? 0.6 * t : 0) + q * 1.3 * t + 0.65 * t;
    bars.forEach((r, j) => {
      r.setAttribute('x', (barX(j) - 0.6 * t).toFixed(1)); r.setAttribute('y', (ty0 - 0.6 * t).toFixed(1));
      r.setAttribute('width', (1.2 * t).toFixed(1)); r.setAttribute('height', (10.2 * t).toFixed(1));
      r.setAttribute('rx', (0.6 * t).toFixed(1));
      r.classList.toggle('is-in', stage === 'tens');
    });
    dots.forEach((o, idx) => {
      let x, y, r;
      if (stage === 'groups') { const c = centre(o.k), p = pattern[o.i]; x = c.x + p[0] * D; y = c.y + p[1] * D; r = ringDot; o.d.dataset.place = 'ring'; }
      else if (stage === 'array') { x = ax0 + o.i * s; y = ay0 + o.k * s; r = s * 0.3; o.d.dataset.place = 'array'; }
      else if (idx < tens * 10) { x = barX(Math.floor(idx / 10)); y = ty0 + (idx % 10) * t; r = t * 0.3; o.d.dataset.place = 'bar'; }
      else { x = oneX(idx - tens * 10); y = ty0 + 9 * t; r = t * 0.3; o.d.dataset.place = 'one'; }
      o.d.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      o.d.style.r = `${r.toFixed(2)}px`;
      o.d.setAttribute('r', r.toFixed(2));
    });
    buildSvg.classList.toggle('is-moved', stage !== 'groups');
    buildSvg.dataset.stage = stage;
  }

  function showRing(k) {
    rings[k].g.classList.add('is-in');
    dots.forEach(o => { if (o.k === k) o.d.classList.add('is-in'); });
    workLine.textContent = countOn(spin).slice(0, k + 1).join(', ');
  }
  function setStage(next) {
    stage = next;
    layout();
    caption.textContent = next === 'array' ? `${sentence(spin)} = ${answer(spin)}` : next === 'tens' ? tensLine(answer(spin)) : '';
  }
  function showResult() {
    const right = given === answer(spin);
    prompt.classList.toggle('is-right', right);
    if (right) {
      prompt.textContent = `You worked it out! ${sentence(spin)} = ${answer(spin)}`;
      if (!reduced()) root.append(confetti());
    } else {
      prompt.textContent = `You thought ${given}. It's ${answer(spin)}.`;
    }
  }

  function play() {
    if (!spin || given === null) return;
    stopTimers();
    const myRun = ++run;
    phase = 'building'; built = true;
    exchangeLine.textContent = '';
    makeBuild();
    prompt.textContent = 'Watch…';
    prompt.classList.remove('is-right');
    setLocked();
    const extra = [];
    if (prefs.show === 'array') extra.push('array');
    if (prefs.answer === 'pieces') extra.push('tens');
    if (reduced()) {
      for (let k = 0; k < spin.groups; k++) showRing(k);
      extra.forEach(setStage);
      showResult();
      phase = 'result'; setLocked();
      return;
    }
    for (let k = 0; k < spin.groups; k++) later(() => { if (myRun === run) showRing(k); }, ms(k * RING_MS));
    let t = spin.groups * RING_MS;
    later(() => { if (myRun === run) showResult(); }, ms(t));
    extra.forEach(view => {
      t += ARRAY_DELAY_MS;
      later(() => { if (myRun === run) setStage(view); }, ms(t));
      t += MOVE_MS;
    });
    later(() => { if (myRun === run) { phase = 'result'; setLocked(); } }, ms(t));
  }

  function confetti() {
    const c = el('div', 'confetti');
    c.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 28; i++) {
      const p = el('i', i % 3 === 0 ? 'round' : '');
      p.style.left = `${Math.random() * 100}%`;
      p.style.background = CONFETTI_COLOURS[i % CONFETTI_COLOURS.length];
      p.style.setProperty('--delay', `${(Math.random() * 0.3).toFixed(2)}s`);
      p.style.setProperty('--dur', `${(1 + Math.random() * 0.5).toFixed(2)}s`);
      p.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 120)}px`);
      c.append(p);
    }
    later(() => c.remove(), 2000);
    return c;
  }

  spinBtn.addEventListener('click', () => doSpin());
  replay.addEventListener('click', () => { if (phase === 'result') play(); });

  // ── Size: wheels as large as the screen allows, the build fills the rest ──
  const fit = () => {
    const W = root.clientWidth, H = root.clientHeight;
    if (W <= 0 || H <= 0) return;
    let wheel;
    if (landscape()) {
      const reserved = 72 + 12 + 30 + 84 + (prefs.answer === 'pieces' ? 214 : 0) + 8;
      wheel = Math.min(300, H - reserved, (W * 0.46 - 16) / 2);
    } else {
      const avail = W < 600 ? W - 16 : W - (72 + 8) - (64 + 8) - 16;
      wheel = Math.min(300, avail / 2, H * 0.22);
    }
    root.style.setProperty('--wheel', `${Math.max(80, Math.floor(wheel))}px`);
    layout();
  };
  listen(window, 'resize', fit);
  let ro = null;
  if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => layout()); ro.observe(buildSvg); }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (root.isConnected) fit(); });

  // Press and hold (pointer or Enter/Space) for HOLD_MS; a tap does nothing. The same pattern as Hundred square.
  // While the wheels spin it doesn't respond.
  function holdToOpen(btn, open) {
    let timer = null;
    const cancel = () => { if (timer) clearTimeout(timer); timer = null; btn.classList.remove('holding'); };
    const start = e => {
      if (e.type === 'keydown') { if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return; e.preventDefault(); e.stopPropagation(); }
      if (e.type === 'pointerdown' && e.button !== 0) return;
      cancel();
      if (phase === 'spinning') return;
      btn.classList.add('holding');
      timer = setTimeout(() => { timer = null; btn.classList.remove('holding'); if (phase !== 'spinning') open(); }, HOLD_MS);
    };
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('keydown', start);
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(t => btn.addEventListener(t, cancel));
    btn.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') cancel(); });
    btn.addEventListener('contextmenu', e => e.preventDefault());
    btn.addEventListener('click', e => e.preventDefault());
    undo.push(cancel);
  }

  // ── Grown-ups panel: tables, order, show and answer. Closing after a change spins a new question. ──
  function openPanel() {
    if (root.querySelector('.groups-panel')) return;
    const before = JSON.stringify(prefs);
    const overlay = el('div', 'corner groups-panel');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'groups-panel-title');
    const panel = el('div', 'corner-panel groups-panel-body');
    const title = el('h2', '', 'Grown-ups'); title.id = 'groups-panel-title';
    const section = (heading, row) => { const wrap = el('div', 'groups-choice'); wrap.append(el('h3', 'groups-choice-title', heading), row); return wrap; };
    const tablesRow = el('div', 'groups-choice-row groups-tables');
    TABLES.forEach(tb => {
      const b = button('btn mode-btn groups-table-opt', `${tb}s`);
      b.dataset.table = String(tb);
      b.addEventListener('click', () => {
        const on = prefs.tables.includes(tb);
        if (on && prefs.tables.length === 1) return; // the last one can't be turned off
        const tables = on ? prefs.tables.filter(x => x !== tb) : TABLES.filter(x => x === tb || prefs.tables.includes(x));
        prefs = { ...prefs, tables }; store(); render();
      });
      tablesRow.append(b);
    });
    const choiceRow = (key, list) => {
      const row = el('div', 'groups-choice-row');
      list.forEach(o => {
        const b = button(`btn mode-btn groups-${key}-opt`, o.label);
        b.dataset[key] = o.id;
        b.addEventListener('click', () => { prefs = { ...prefs, [key]: o.id }; store(); render(); });
        row.append(b);
      });
      return row;
    };
    const orders = choiceRow('order', ORDERS), shows = choiceRow('show', SHOWS), answers = choiceRow('answer', ANSWERS);
    const done = button('btn btn-primary groups-done', 'Done');
    const render = () => {
      tablesRow.querySelectorAll('.groups-table-opt').forEach(b => b.setAttribute('aria-pressed', String(prefs.tables.includes(+b.dataset.table))));
      [[orders, 'order'], [shows, 'show'], [answers, 'answer']].forEach(([row, key]) =>
        row.querySelectorAll(`.groups-${key}-opt`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[key] === prefs[key]))));
    };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const close = () => {
      if (!overlay.isConnected) return;
      overlay.remove();
      document.removeEventListener('keydown', onKey);
      if (JSON.stringify(prefs) !== before) {
        if (prefs.tables.join() !== tableWheel.segments.join()) drawWheel(tableWheel, prefs.tables);
        fit();
        doSpin(true);
      }
      cog.focus({ preventScroll: true });
    };
    done.addEventListener('click', close);
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);
    undo.push(() => document.removeEventListener('keydown', onKey));
    panel.append(title, section('Tables', tablesRow), section('Order', orders), section('Show', shows), section('Answer', answers), done);
    overlay.append(panel);
    render();
    root.append(overlay);
    done.focus({ preventScroll: true });
  }

  drawWheel(tableWheel, prefs.tables);
  drawWheel(groupsWheel, GROUPS);
  resetAnswer();
  renderSentence();
  setLocked();
  fit();
  return () => { stopTimers(); run++; if (ro) ro.disconnect(); undo.forEach(fn => { try { fn(); } catch (e) { /* already gone */ } }); container.replaceChildren(); };
}

export default {
  id: 'groups',
  title: 'Groups',
  icon: 'img/groups.svg',
  mount
};
