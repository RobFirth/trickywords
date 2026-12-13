// Bonds: part-part-whole and number bonds to 10 (Reception). Two modes on one tile:
// - Part-whole: the three-circle model, one circle missing; tap the answer on the 0–10 tiles.
//   A ten frame in each circle (or numbers only), a star per round, confetti at ten stars.
// - Pairs: a memory game where the two parts of a bond pair up (3 and 7 make 10). Dealing and
//   flipping are Match's pure functions, imported unchanged.
// Nothing is saved except the grown-ups' settings. The round logic is pure; the DOM below renders it.
import { FLIP_MS, MISS_MS, deal, newGame, flip, hideMiss, isDone, pairsFound, formatTime } from './match.js';

export const HOLD_MS = 2000;
export const STARS = 10;
export const FILL_MS = 110;          // one counter popping into the answered circle
export const WHOLES = [5, 6, 7, 8, 9, 10];
export const MISSING = [
  { id: 'part', label: 'A part' },
  { id: 'whole', label: 'The whole' },
  { id: 'mixed', label: 'Mixed' }
];
export const COUNTERS = [
  { id: 'frame', label: 'Ten frame' },
  { id: 'numbers', label: 'Numbers only' }
];
// Pairs cards: the smaller part coral and the larger teal (a hint: coral only matches teal), or all one colour
export const CARDS = [
  { id: 'colours', label: 'Two colours' },
  { id: 'plain', label: 'One colour' }
];
export const DEFAULTS = Object.freeze({ wholes: Object.freeze([10]), missing: 'part', counters: 'frame', cards: 'colours' });

// ── Pure logic ──
// Settings from storage, made safe: unknown values fall back to the defaults; unknown wholes are dropped
export function readSettings(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  const wholes = Array.isArray(s.wholes) ? WHOLES.filter(w => s.wholes.includes(w)) : [];
  return {
    wholes: wholes.length ? wholes : [...DEFAULTS.wholes],
    missing: MISSING.some(o => o.id === s.missing) ? s.missing : DEFAULTS.missing,
    counters: COUNTERS.some(o => o.id === s.counters) ? s.counters : DEFAULTS.counters,
    cards: CARDS.some(o => o.id === s.cards) ? s.cards : DEFAULTS.cards
  };
}

// Which circles can be missing for a setting: 'a' (left part), 'b' (right part), 'whole'
export const missingKinds = missing => (missing === 'whole' ? ['whole'] : missing === 'mixed' ? ['a', 'b', 'whole'] : ['a', 'b']);
const sameRound = (r, q) => !!q && r.whole === q.whole && r.a === q.a && r.missing === q.missing;

// One round { whole, a, b, missing }: the whole is uniform over the chosen wholes, then the split and the
// missing circle are uniform over what's left once prev is taken out (never retried, two random numbers)
export function pickRound(settings, prev = null, rng = Math.random) {
  const s = readSettings(settings);
  const whole = s.wholes[Math.min(s.wholes.length - 1, Math.floor(rng() * s.wholes.length))];
  const options = [];
  for (let a = 0; a <= whole; a++) for (const missing of missingKinds(s.missing)) {
    const r = { whole, a, b: whole - a, missing };
    if (!sameRound(r, prev)) options.push(r);
  }
  return options[Math.min(options.length - 1, Math.floor(rng() * options.length))];
}

export const answerOf = r => (r.missing === 'whole' ? r.whole : r[r.missing]);
// Both orders, as on the class slide; a double (5 + 5) has only one
export const sentences = r => (r.a === r.b ? [`${r.a} + ${r.b} = ${r.whole}`] : [`${r.a} + ${r.b} = ${r.whole}`, `${r.b} + ${r.a} = ${r.whole}`]);
export const spoken = r => `${r.a} and ${r.b} make ${r.whole}`;

// Pairs: every bond of a whole once, smaller part first ('3+7'); 10 has 0+10 … 5+5
export const bondsOf = whole => Array.from({ length: Math.floor(whole / 2) + 1 }, (_, a) => `${a}+${whole - a}`);
// A dealt card's number: Match's 'picture' card is the smaller part, its 'word' card the larger
export function cardValue(card) {
  const [a, b] = String(card.word).split('+').map(Number);
  return card.kind === 'picture' ? a : b;
}
export const dealPairs = (whole, rand = Math.random) => { const bonds = bondsOf(whole); return deal(bonds, bonds.length, rand); };

// The board: the column count that gives the biggest cards (height 1.2 × width) in w × h,
// preferring full rows (an uneven last row counts as 10% smaller)
export function gridFor(count, w, h, gap = 10) {
  let best = null;
  for (let cols = 2; cols <= Math.min(6, count); cols++) {
    const rows = Math.ceil(count / cols);
    const cw = (w - gap * (cols - 1)) / cols, ch = (h - gap * (rows - 1)) / rows;
    const size = Math.max(0, Math.min(cw, ch / 1.2));
    const score = size * (count % cols ? 0.9 : 1);
    if (!best || score > best.score) best = { cols, rows, score, cw: Math.floor(size), ch: Math.floor(size * 1.2) };
  }
  return { cols: best.cols, rows: best.rows, cw: best.cw, ch: best.ch };
}

// ── Drawing helpers ──
const SVG_NS = 'http://www.w3.org/2000/svg';
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>';
const CONFETTI_COLOURS = ['#0E9AA7', '#FFC93C', '#FF6B6B', '#3DA35D', '#3D348B'];
const COG = `<svg class="cog-ring" viewBox="0 0 64 64" aria-hidden="true"><circle class="ring-track" cx="32" cy="32" r="29"/><circle class="ring-fill" cx="32" cy="32" r="29" pathLength="100"/></svg>
<svg class="cog-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.5 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>`;
// Start-screen pictures: a little part-whole model, and two number cards
const MODEL_PIC = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 20L17 42M32 20l15 22" stroke="#1F2A44" stroke-width="3"/><circle cx="32" cy="16" r="12" fill="#fff" stroke="#1F2A44" stroke-width="3"/><circle cx="16" cy="46" r="11" fill="#FDE2DC" stroke="#C73E3E" stroke-width="3"/><circle cx="48" cy="46" r="11" fill="#D6F0F2" stroke="#0A7680" stroke-width="3"/></svg>';
const PAIRS_PIC = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="5" y="12" width="25" height="34" rx="5" fill="#fff" stroke="#C73E3E" stroke-width="3" transform="rotate(-8 17 29)"/><rect x="34" y="16" width="25" height="34" rx="5" fill="#fff" stroke="#0A7680" stroke-width="3" transform="rotate(8 46 33)"/><text x="17" y="36" font-size="20" font-weight="700" text-anchor="middle" fill="#C73E3E" transform="rotate(-8 17 29)">3</text><text x="46" y="40" font-size="20" font-weight="700" text-anchor="middle" fill="#0A7680" transform="rotate(8 46 33)">7</text></svg>';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, String(v)));
  return e;
}
function button(cls, text) { const b = el('button', cls, text); b.type = 'button'; return b; }

// A ten frame of 26 px cells, top-left at (x, y); returns the frame group and its ten dot elements
function tenFrame(x, y) {
  const g = svgEl('g', { class: 'bonds-frame' });
  g.append(svgEl('rect', { class: 'bonds-frame-box', x, y, width: 130, height: 52, rx: 4 }));
  for (let i = 1; i < 5; i++) g.append(svgEl('line', { class: 'bonds-frame-line', x1: x + 26 * i, y1: y, x2: x + 26 * i, y2: y + 52 }));
  g.append(svgEl('line', { class: 'bonds-frame-line', x1: x, y1: y + 26, x2: x + 130, y2: y + 26 }));
  const dots = Array.from({ length: 10 }, (_, i) => {
    const d = svgEl('circle', { class: 'bonds-dot', cx: x + 13 + 26 * (i % 5), cy: y + 13 + 26 * Math.floor(i / 5), r: 10 });
    g.append(d);
    return d;
  });
  return { g, dots };
}
// A small ten frame for a pairs card, as markup: n dots in the card's colour
function miniFrame(n) {
  let s = '<svg class="bonds-card-frame" viewBox="-2 -2 134 56" aria-hidden="true"><rect class="bonds-frame-box" x="0" y="0" width="130" height="52" rx="4"/>';
  for (let i = 1; i < 5; i++) s += `<line class="bonds-frame-line" x1="${26 * i}" y1="0" x2="${26 * i}" y2="52"/>`;
  s += '<line class="bonds-frame-line" x1="0" y1="26" x2="130" y2="26"/>';
  for (let i = 0; i < n; i++) s += `<circle class="bonds-dot is-on" cx="${13 + 26 * (i % 5)}" cy="${13 + 26 * Math.floor(i / 5)}" r="10"/>`;
  return s + '</svg>';
}

// The model's geometry (viewBox 0 0 600 520)
const R = 112;
const SPOTS = { whole: { x: 300, y: 122 }, a: { x: 140, y: 392 }, b: { x: 460, y: 392 } };

function mount(container, ctx) {
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; };
  const undo = [];
  const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); undo.push(() => target.removeEventListener(type, fn, opts)); };
  let screenUndo = [];
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const speak = text => { if (!ctx.settings.sound) return; try { if (ctx.canSpeak()) ctx.say(text); } catch (e) { /* speech is a bonus */ } };

  let prefs = readSettings(ctx.settings.load());
  const store = () => ctx.settings.save({ ...prefs, wholes: [...prefs.wholes] });
  let screen = 'start';
  let stars = 0;
  let round = null;

  const root = el('div', 'bonds');
  container.replaceChildren(root);

  function clearScreen() {
    timers.forEach(clearTimeout); timers.clear();
    screenUndo.forEach(fn => { try { fn(); } catch (e) { /* already gone */ } });
    screenUndo = [];
  }
  function setScreen(name, ...children) {
    screen = name;
    root.dataset.screen = name;
    root.replaceChildren(...children);
  }

  function makeCog() {
    const cog = button('cog bonds-cog');
    cog.setAttribute('aria-label', 'Grown-ups: press and hold');
    cog.innerHTML = COG;
    holdToOpen(cog, () => openPanel(cog));
    return cog;
  }

  // ── Start screen: Part-whole or Pairs ──
  function showStart() {
    clearScreen();
    const wrap = el('div', 'bonds-start');
    const modes = el('div', 'bonds-modes');
    const tile = (mode, pic, label) => {
      const b = button('bonds-mode-tile');
      b.dataset.mode = mode;
      const p = el('span', 'bonds-mode-pic'); p.innerHTML = pic;
      b.append(p, el('span', 'bonds-mode-label', label));
      modes.append(b);
      return b;
    };
    tile('model', MODEL_PIC, 'Part-whole').addEventListener('click', () => { stars = 0; showModel(); });
    tile('pairs', PAIRS_PIC, 'Pairs').addEventListener('click', () => {
      if (prefs.wholes.length === 1) playPairs(prefs.wholes[0]); else showWholes();
    });
    wrap.append(el('h2', '', 'Bonds'), modes);
    setScreen('start', wrap, makeCog());
  }

  // Pairs with several wholes: choose which number the pairs make
  function showWholes() {
    clearScreen();
    const wrap = el('div', 'bonds-start');
    const row = el('div', 'bonds-wholes');
    prefs.wholes.forEach(w => {
      const b = button('bonds-whole-btn', String(w));
      b.dataset.whole = String(w);
      b.setAttribute('aria-label', `pairs that make ${w}`);
      b.addEventListener('click', () => playPairs(w));
      row.append(b);
    });
    const back = button('btn btn-plain bonds-back', 'Back');
    back.addEventListener('click', showStart);
    wrap.append(el('h2', '', 'Pairs that make…'), row, back);
    setScreen('wholes', wrap);
  }

  // ── Part-whole ──
  function showModel() {
    clearScreen();
    const top = el('div', 'bonds-top');
    const starRow = el('div', 'bonds-stars');
    starRow.setAttribute('role', 'img');
    const starEls = Array.from({ length: STARS }, () => { const s = el('span', 'bonds-star'); s.innerHTML = STAR; starRow.append(s); return s; });
    top.append(starRow);

    const stage = el('div', 'bonds-stage');
    const svg = svgEl('svg', { class: 'bonds-model', viewBox: '0 0 600 520', role: 'img' });
    stage.append(svg);

    const side = el('div', 'bonds-side');
    const prompt = el('p', 'bonds-prompt'); prompt.setAttribute('aria-live', 'polite');
    const said = el('div', 'bonds-sentences');
    const tiles = el('div', 'bonds-tiles');
    const numEls = Array.from({ length: 11 }, (_, n) => {
      const b = button('bonds-num', String(n));
      b.dataset.n = String(n);
      b.addEventListener('click', () => onAnswer(n));
      tiles.append(b);
      return b;
    });
    const next = button('btn btn-primary btn-huge bonds-next hidden', 'Next');
    next.addEventListener('click', newRound);
    side.append(prompt, tiles, said, next);
    const cog = makeCog();
    setScreen('model', top, stage, side, cog);

    let circles = {};   // whole | a | b → { g, num, dots }
    let solved = false;

    const renderStars = () => {
      starEls.forEach((s, i) => { s.classList.toggle('is-on', i < stars); if (i >= stars) s.classList.remove('is-new'); });
      starRow.setAttribute('aria-label', `${stars} of ${STARS} stars`);
    };

    function draw() {
      svg.replaceChildren();
      const frames = prefs.counters === 'frame';
      const r = round;
      ['a', 'b'].forEach(k => {
        const p = SPOTS[k], w = SPOTS.whole, d = Math.hypot(p.x - w.x, p.y - w.y);
        const ux = (p.x - w.x) / d, uy = (p.y - w.y) / d;
        svg.append(svgEl('line', { class: 'bonds-link', x1: w.x + ux * R, y1: w.y + uy * R, x2: p.x - ux * R, y2: p.y - uy * R }));
      });
      circles = {};
      ['whole', 'a', 'b'].forEach(k => {
        const p = SPOTS[k], missing = r.missing === k;
        const g = svgEl('g', { class: `bonds-circle bonds-circle-${k}${missing ? ' is-missing' : ''}`, 'data-circle': k });
        g.append(svgEl('circle', { class: 'bonds-ring', cx: p.x, cy: p.y, r: R }));
        const num = svgEl('text', { class: 'bonds-num-text', x: p.x, y: frames ? p.y - 40 : p.y + 4, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': frames ? 72 : 112 });
        num.textContent = missing ? '?' : String(k === 'whole' ? r.whole : r[k]);
        g.append(num);
        let dots = [];
        if (frames) { const f = tenFrame(p.x - 65, p.y + 4); g.append(f.g); dots = f.dots; }
        svg.append(g);
        circles[k] = { g, num, dots };
      });
      if (frames) paintDots(false);
      svg.setAttribute('aria-label', r.missing === 'whole'
        ? `parts ${r.a} and ${r.b}, the whole is missing`
        : `whole ${r.whole}, one part ${r.missing === 'a' ? r.b : r.a}, the other part is missing`);
    }

    // Colour the counters. Parts: their own count in their colour. The whole: part a's counters then part b's;
    // a missing part's counters are hollow until it's answered. A missing whole stays empty until answered.
    function paintDots(done) {
      const r = round;
      const set = (d, cls) => { d.setAttribute('class', `bonds-dot${cls ? ' ' + cls : ''}`); };
      ['a', 'b'].forEach(k => circles[k].dots.forEach((d, i) => set(d, i < r[k] && (done || r.missing !== k) ? `is-on is-${k}` : '')));
      circles.whole.dots.forEach((d, i) => {
        const k = i < r.a ? 'a' : 'b';
        if (i >= r.whole) set(d, '');
        else if (r.missing === 'whole' && !done) set(d, '');
        else if (r.missing === k && !done) set(d, `is-hollow is-${k}`);
        else set(d, `is-on is-${k}`);
      });
    }

    function newRound() {
      timers.forEach(clearTimeout); timers.clear();
      round = pickRound(prefs, round);
      solved = false;
      root.classList.remove('is-solved');
      root.dataset.answer = String(answerOf(round)); // for the harness; the screen shows only "?"
      numEls.forEach(b => { b.disabled = false; b.classList.remove('is-wrong', 'is-out', 'is-right'); });
      said.replaceChildren();
      next.classList.add('hidden');
      prompt.classList.remove('is-right');
      prompt.textContent = round.missing === 'whole' ? 'What is the whole?' : 'What is the missing part?';
      draw();
      renderStars();
    }

    function onAnswer(n) {
      if (solved || numEls[n].disabled) return;
      const want = answerOf(round);
      if (n !== want) {
        const b = numEls[n];
        b.classList.remove('is-wrong'); void b.offsetWidth; b.classList.add('is-wrong');
        b.disabled = true; b.classList.add('is-out');
        const hint = prefs.counters !== 'frame' ? '' : round.missing === 'whole' ? ' Count all the dots.' : ' Count the empty dots.';
        prompt.textContent = `Try again.${hint}`;
        return;
      }
      solved = true;
      root.classList.add('is-solved');
      numEls.forEach(b => { b.disabled = true; });
      numEls[n].classList.add('is-right');
      const c = circles[round.missing];
      c.g.classList.remove('is-missing'); c.g.classList.add('is-answered');
      c.num.textContent = String(want);
      prompt.classList.add('is-right');
      prompt.textContent = `Yes! ${spoken(round)}.`;
      speak(spoken(round));
      // Counters pop in one by one, then the sentences, the star and Next
      const frames = prefs.counters === 'frame';
      const steps = frames && !reduced() ? want : 0;
      if (frames) {
        paintDots(true);
        if (steps) {
          const target = round.missing === 'whole' ? circles.whole.dots.slice(0, round.whole) : c.dots.slice(0, want);
          target.forEach(d => d.classList.add('is-pending'));
          target.forEach((d, i) => later(() => { d.classList.remove('is-pending'); d.classList.add('is-pop'); }, i * FILL_MS));
        }
      }
      later(() => {
        sentences(round).forEach(t => {
          const [a, , b, , w] = t.split(' ');
          const line = el('p', 'bonds-sentence');
          const part = (v, k) => el('span', `bonds-s-${k}`, v);
          const firstIsA = +a === round.a;
          line.append(part(a, firstIsA ? 'a' : 'b'), ' + ', part(b, firstIsA ? 'b' : 'a'), ' = ', el('span', 'bonds-s-whole', w));
          said.append(line);
        });
        stars = Math.min(STARS, stars + 1);
        renderStars();
        if (!reduced()) starEls[stars - 1].classList.add('is-new');
        if (stars >= STARS) later(finish, reduced() ? 300 : 700);
        else { next.classList.remove('hidden'); next.focus({ preventScroll: true }); }
      }, steps * FILL_MS + 150);
    }

    function finish() {
      const showCard = () => {
        const overlay = el('div', 'match-finish bonds-finish');
        const card = el('div', 'finish-card');
        card.append(el('h2', '', `You got ${STARS} stars!`));
        const btns = el('div', 'finish-buttons');
        const again = button('btn btn-primary', 'Play again');
        const other = button('btn btn-teal', 'Choose another');
        again.addEventListener('click', () => { overlay.remove(); stars = 0; newRound(); });
        other.addEventListener('click', showStart);
        btns.append(again, other);
        card.append(btns);
        overlay.append(card);
        root.append(overlay);
        again.focus({ preventScroll: true });
      };
      if (reduced()) { showCard(); return; }
      root.append(confetti());
      later(showCard, 1500);
    }

    // Phones in portrait: tiles in two rows; the model takes what's left (CSS); nothing to measure here
    screenUndo.push(() => { delete root.dataset.answer; root.classList.remove('is-solved'); });
    modelApi = { newRound };
    newRound();
  }
  let modelApi = null;

  // ── Pairs ──
  function playPairs(whole) {
    clearScreen();
    const frames = prefs.counters === 'frame';
    let state = newGame(dealPairs(whole));
    const total = state.cards.length / 2;
    let startedAt = 0, tickTimer = null;
    screenUndo.push(() => { if (tickTimer) clearInterval(tickTimer); tickTimer = null; });

    const wrap = el('div', 'match bonds-pairs');
    wrap.dataset.whole = String(whole);
    const bar = el('div', 'match-bar');
    const progress = el('div', 'match-progress');
    const track = el('div', 'progress-track');
    const fill = el('div', 'progress-fill');
    const ptext = el('span', 'progress-text');
    track.append(fill);
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', 'pairs found');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(total));
    progress.append(track, ptext);
    bar.append(progress);
    let timerEl = null;
    if (ctx.settings.timer) { timerEl = el('div', 'match-timer', '0:00'); timerEl.setAttribute('aria-label', 'time'); bar.append(timerEl); }
    const line = el('p', 'bonds-pair-line', `Find two numbers that make ${whole}`);
    line.setAttribute('aria-live', 'polite');
    const boardWrap = el('div', 'match-board-wrap');
    const board = el('div', 'match-board');
    boardWrap.append(board);
    wrap.append(bar, line, boardWrap);
    setScreen('pairs', wrap);

    const updateProgress = () => {
      const n = pairsFound(state);
      fill.style.width = `${(n / total) * 100}%`;
      ptext.textContent = `${n} / ${total}`;
      track.setAttribute('aria-valuenow', String(n));
    };
    updateProgress();

    const cardEls = state.cards.map((card, i) => {
      const v = cardValue(card), part = prefs.cards === 'plain' ? 'plain' : card.kind === 'picture' ? 'a' : 'b';
      const b = button('card bonds-card');
      b.dataset.index = i; b.dataset.value = String(v); b.dataset.bond = card.word; b.dataset.kind = card.kind;
      b.setAttribute('aria-label', 'Card');
      const inner = el('span', 'card-inner');
      const back = el('span', 'card-face card-back');
      const backImg = el('img'); backImg.src = 'img/card-back.svg'; backImg.alt = '';
      back.append(backImg);
      const front = el('span', `card-face card-front bonds-card-front is-${part}`);
      front.append(el('span', 'bonds-card-num', String(v)));
      if (frames) { const f = el('span', 'bonds-card-pic'); f.innerHTML = miniFrame(v); front.append(f); }
      inner.append(back, front);
      const tick = el('span', 'tick'); tick.innerHTML = TICK;
      b.append(inner, tick);
      b.addEventListener('click', () => onTap(i));
      board.append(b);
      return b;
    });
    const show = (i, up) => {
      cardEls[i].classList.toggle('up', up);
      cardEls[i].setAttribute('aria-label', up ? String(cardValue(state.cards[i])) : 'Card');
    };

    function onTap(i) {
      const r = flip(state, i);
      if (r.result === 'ignored') return;
      if (!startedAt) {
        startedAt = Date.now();
        if (timerEl) tickTimer = setInterval(() => { timerEl.textContent = formatTime(Date.now() - startedAt); }, 250);
      }
      state = r.state;
      show(i, true);
      if (r.result === 'match') {
        state.matched.slice(-2).forEach(k => cardEls[k].classList.add('matched'));
        updateProgress();
        const [a, b] = state.cards[i].word.split('+').map(Number);
        line.textContent = `${a} + ${b} = ${whole}`;
        line.classList.add('is-right');
        speak(spoken({ a, b, whole }));
        if (isDone(state)) finish();
      } else if (r.result === 'miss') {
        const pair = state.up.slice();
        board.dataset.locked = 'true';
        later(() => {
          pair.forEach(k => show(k, false));
          later(() => { state = hideMiss(state); delete board.dataset.locked; }, FLIP_MS);
        }, MISS_MS);
      }
    }

    const layout = () => {
      const w = boardWrap.clientWidth, h = boardWrap.clientHeight - parseFloat(getComputedStyle(boardWrap).paddingTop || 0);
      if (!w || !h) return;
      const gap = Math.max(6, Math.min(14, Math.round(Math.min(w, h) / 60)));
      const g = gridFor(state.cards.length, w, h, gap);
      board.style.setProperty('--gap', `${gap}px`);
      board.style.gridTemplateColumns = `repeat(${g.cols}, ${g.cw}px)`;
      board.style.setProperty('--card-w', `${g.cw}px`);
      board.style.setProperty('--card-h', `${g.ch}px`);
      board.style.setProperty('--num', `${Math.floor(g.cw * (frames ? 0.42 : 0.6))}px`);
    };
    layout();
    if (typeof ResizeObserver === 'function') { const ro = new ResizeObserver(layout); ro.observe(boardWrap); screenUndo.push(() => ro.disconnect()); }
    listen(window, 'resize', layout);
    screenUndo.push(() => window.removeEventListener('resize', layout));

    function finish() {
      const elapsed = Date.now() - startedAt;
      if (tickTimer) clearInterval(tickTimer);
      tickTimer = null;
      if (timerEl) timerEl.textContent = formatTime(elapsed);
      const showCard = () => {
        const overlay = el('div', 'match-finish');
        const card = el('div', 'finish-card');
        card.append(el('h2', '', `You found all the pairs that make ${whole}!`));
        if (timerEl) card.append(el('p', 'finish-time', `Time ${formatTime(elapsed)}`));
        const btns = el('div', 'finish-buttons');
        const again = button('btn btn-primary', 'Play again');
        const other = button('btn btn-teal', 'Choose another');
        again.addEventListener('click', () => playPairs(whole));
        other.addEventListener('click', showStart);
        btns.append(again, other);
        card.append(btns);
        overlay.append(card);
        wrap.append(overlay);
        again.focus({ preventScroll: true });
      };
      if (reduced()) { later(showCard, FLIP_MS); return; }
      wrap.append(confetti());
      later(showCard, 1500);
    }
  }

  function confetti() {
    const box = el('div', 'confetti');
    box.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 48; i++) {
      const p = el('i', i % 3 === 0 ? 'round' : '');
      p.style.left = `${Math.random() * 100}%`;
      p.style.background = CONFETTI_COLOURS[i % CONFETTI_COLOURS.length];
      p.style.setProperty('--delay', `${(Math.random() * 0.4).toFixed(2)}s`);
      p.style.setProperty('--dur', `${(1 + Math.random() * 0.6).toFixed(2)}s`);
      p.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 160)}px`);
      p.style.setProperty('--rot', `${Math.round(360 + Math.random() * 540)}deg`);
      box.append(p);
    }
    later(() => box.remove(), 2200);
    return box;
  }

  // Press and hold (pointer or Enter/Space) for HOLD_MS; a tap does nothing. The same pattern as Groups.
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
    screenUndo.push(cancel);
  }

  // ── Grown-ups panel: wholes, missing, counters, pairs cards. Closing after a change deals a new round (stars kept). ──
  function openPanel(cog) {
    if (root.querySelector('.bonds-panel')) return;
    const before = JSON.stringify(prefs);
    const overlay = el('div', 'corner bonds-panel');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'bonds-panel-title');
    const panel = el('div', 'corner-panel bonds-panel-body');
    const title = el('h2', '', 'Grown-ups'); title.id = 'bonds-panel-title';
    const section = (heading, row) => { const wrap = el('div', 'bonds-choice'); wrap.append(el('h3', 'bonds-choice-title', heading), row); return wrap; };
    const wholesRow = el('div', 'bonds-choice-row bonds-wholes-row');
    WHOLES.forEach(w => {
      const b = button('btn mode-btn bonds-whole-opt', String(w));
      b.dataset.whole = String(w);
      b.addEventListener('click', () => {
        const on = prefs.wholes.includes(w);
        if (on && prefs.wholes.length === 1) return; // the last one can't be turned off
        const wholes = on ? prefs.wholes.filter(x => x !== w) : WHOLES.filter(x => x === w || prefs.wholes.includes(x));
        prefs = { ...prefs, wholes }; store(); render();
      });
      wholesRow.append(b);
    });
    const choiceRow = (key, list) => {
      const row = el('div', 'bonds-choice-row');
      list.forEach(o => {
        const b = button(`btn mode-btn bonds-${key}-opt`, o.label);
        b.dataset[key] = o.id;
        b.addEventListener('click', () => { prefs = { ...prefs, [key]: o.id }; store(); render(); });
        row.append(b);
      });
      return row;
    };
    const missing = choiceRow('missing', MISSING), counters = choiceRow('counters', COUNTERS), cards = choiceRow('cards', CARDS);
    const done = button('btn btn-primary bonds-done', 'Done');
    const render = () => {
      wholesRow.querySelectorAll('.bonds-whole-opt').forEach(b => b.setAttribute('aria-pressed', String(prefs.wholes.includes(+b.dataset.whole))));
      [[missing, 'missing'], [counters, 'counters'], [cards, 'cards']].forEach(([row, key]) =>
        row.querySelectorAll(`.bonds-${key}-opt`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset[key] === prefs[key]))));
    };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const close = () => {
      if (!overlay.isConnected) return;
      overlay.remove();
      document.removeEventListener('keydown', onKey);
      if (JSON.stringify(prefs) !== before && screen === 'model' && modelApi) modelApi.newRound();
      if (cog.isConnected) cog.focus({ preventScroll: true });
    };
    done.addEventListener('click', close);
    overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);
    screenUndo.push(() => document.removeEventListener('keydown', onKey));
    panel.append(title, section('Wholes', wholesRow), section('Missing', missing), section('Counters', counters), section('Pairs cards', cards), done);
    overlay.append(panel);
    render();
    root.append(overlay);
    done.focus({ preventScroll: true });
  }

  showStart();
  return () => { clearScreen(); undo.forEach(fn => { try { fn(); } catch (e) { /* already gone */ } }); container.replaceChildren(); };
}

export default {
  id: 'bonds',
  title: 'Bonds',
  icon: 'img/bonds.svg',
  mount
};
