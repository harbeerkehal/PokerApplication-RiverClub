// Only a seat's own cards and public observations enter this module.
import { defaultLevel } from './bot-options.mjs'
const clamp = (x, low, high) => Math.max(low, Math.min(high, x))
export const encode = (c) => 'schd'.indexOf(c[1]) * 13 + '23456789TJQKA'.indexOf(c[0])
const high = (m) => 31 - Math.clz32(m)
function top(m, n) {
  let best = 0
  while (n-- && m) {
    const bit = 1 << high(m)
    best |= bit
    m ^= bit
  }
  return best
}
function straight(m) {
  const runs = m & (m >> 1) & (m >> 2) & (m >> 3) & (m >> 4)
  return runs ? high(runs) + 4 : (m & 4111) === 4111 ? 3 : 0
}
function five(m) {
  for (let i = 0; i < 4 && m; i++) m &= m - 1
  return m
}
// Rank directly from 5–7 cards without allocating 21 separate five-card hands.
// Category, primary rank, secondary rank, then the mask of remaining kickers.
export function rank(board, a, b) {
  let s = 0,
    c = 0,
    h = 0,
    d = 0,
    m = 0,
    p = 0,
    t = 0,
    q = 0
  for (let i = -2; i < board.length; i++) {
    const card = i === -2 ? a : i === -1 ? b : board[i],
      bit = 1 << card % 13
    q |= t & bit
    t |= p & bit
    p |= m & bit
    m |= bit
    if (card < 13) s |= bit
    else if (card < 26) c |= bit
    else if (card < 39) h |= bit
    else d |= bit
  }
  const f = five(s) ? s : five(c) ? c : five(h) ? h : five(d) ? d : 0
  if (f && straight(f)) return (8 << 24) | straight(f)
  if (q) return (7 << 24) | (high(q) << 20) | top(m ^ q, 1)
  if (t) {
    const x = high(t),
      y = p ^ (1 << x)
    if (y) return (6 << 24) | (x << 20) | (high(y) << 16)
  }
  if (f) return (5 << 24) | top(f, 5)
  const run = straight(m)
  if (run) return (4 << 24) | run
  if (t) return (3 << 24) | (high(t) << 20) | top(m ^ t, 2)
  if (p) {
    const x = high(p),
      y = p ^ (1 << x)
    if (y) return (2 << 24) | (x << 20) | (high(y) << 16) | top(m ^ (1 << x) ^ (1 << high(y)), 1)
    return (1 << 24) | (x << 20) | top(m ^ p, 3)
  }
  return top(m, 5)
}
function starting(a, b) {
  const x = Math.max(a % 13, b % 13),
    y = Math.min(a % 13, b % 13)
  if (x === y) return 0.53 + x * 0.038
  return (
    0.035 * x +
    0.028 * y +
    0.075 * (Math.floor(a / 13) === Math.floor(b / 13)) +
    (x - y <= 2 ? 0.055 : 0) +
    (x === 12 ? 0.08 : 0)
  )
}
function drawing(board, a, b) {
  if (board.length < 3 || board.length === 5) return false
  const suits = [0, 0, 0, 0]
  let m = 0
  for (const x of [...board, a, b]) {
    suits[Math.floor(x / 13)]++
    m |= 1 << x % 13
  }
  if (suits[Math.floor(a / 13)] === 4 || suits[Math.floor(b / 13)] === 4) return true
  if (straight(m)) return false
  let outs = 0
  for (let i = 0; i < 13; i++) if (straight(m | (1 << i))) outs++
  return outs >= 2
}
// Public tendencies gradually forget older hands. Use priors until there is evidence.
export function observe(p, move, call, paid, pot, pre) {
  const stats = (p.reads ??= { actions: 0, raises: 0, faced: 0, folds: 0 })
  for (const k in stats) stats[k] *= 0.97
  stats.actions++
  if (move === 'raise') stats.raises++
  if (call) {
    stats.faced++
    if (move === 'fold') stats.folds++
  }
  const line = (p.line ??= { pre: 0, post: 0 })
  const key = pre ? 'pre' : 'post'
  const strength =
    move === 'raise'
      ? 0.46 + (0.52 * paid) / Math.max(1, pot)
      : call
        ? 0.1 + (0.33 * call) / Math.max(1, pot)
        : 0
  line[key] = clamp(line[key] * 0.74 + strength, 0, 2)
}
const foldRate = (x) => ((x.reads?.folds || 0) + 2) / ((x.reads?.faced || 0) + 5)
function range(x) {
  const aggression = ((x.reads?.raises || 0) + 2) / ((x.reads?.actions || 0) + 10)
  const factor = clamp(1.32 - 1.6 * aggression, 0.42, 1.25)
  return { pre: (x.line?.pre || 0) * factor, post: (x.line?.post || 0) * factor }
}
function likelihood(board, a, b, { pre, post }) {
  let weight = pre * starting(a, b)
  if (post && board.length) {
    const hand = rank(board, a, b)
    weight += post * ((hand >>> 24) + ((hand >> 20) & 15) / 20 + starting(a, b) * 0.4)
  }
  return weight
}
// Sample without replacement from a fresh pool of unknown cards. Expert compares
// candidate holdings against opponents' prior betting before sampling the runout.
export function equity(board, a, b, opponents, expert, rng = Math.random) {
  const pool = Array.from({ length: 52 }, (_, i) => i).filter(
    (x) => x !== a && x !== b && !board.includes(x),
  )
  const n = opponents.length,
    ranges = opponents.map(range)
  const runout = board.slice(),
    holes = new Uint8Array(2 * n)
  const trials = Math.floor((expert ? 840 : 300) / (n + 2))
  let wins = 0
  function draw(i) {
    const j = i + Math.floor(rng() * (pool.length - i)),
      value = pool[j]
    pool[j] = pool[i]
    pool[i] = value
    return value
  }
  for (let trial = 0; trial < trials; trial++) {
    for (let j = 0; j < n; j++) {
      const i = j * 2,
        r = ranges[j]
      let x = draw(i),
        y = draw(i + 1)
      if (expert) {
        const count = Math.min(5, Math.floor(2.4 * (r.pre + r.post) + rng()))
        let best = count ? likelihood(board, x, y, r) : 0
        for (let k = 0; k < count; k++) {
          const u = draw(i),
            v = draw(i + 1),
            score = likelihood(board, u, v, r)
          if (score > best) {
            best = score
            x = u
            y = v
          }
        }
        if (count) {
          // Move the chosen two back to the reserved prefix.
          const ix = pool.indexOf(x, i)
          pool[ix] = pool[i]
          pool[i] = x
          const iy = pool.indexOf(y, i + 1)
          pool[iy] = pool[i + 1]
          pool[i + 1] = y
        }
      }
      holes[i] = x
      holes[i + 1] = y
    }
    for (let k = board.length; k < 5; k++) runout[k] = draw(2 * n + k - board.length)
    const hero = rank(runout, a, b)
    let share = 1
    for (let i = 0; i < holes.length; i += 2) {
      const other = rank(runout, holes[i], holes[i + 1])
      if (other > hero) {
        share = 0
        break
      }
      if (other === hero) share++
    }
    if (share) wins += 1 / share
  }
  return wins / trials
}
export function botState(r, p, options) {
  const order = r.players.slice(),
    index = order.findIndex((x) => x.id === r.button)
  // Pre-flop betting ends at the big blind. Later streets end at the button.
  const last = r.board.length ? index : order.findIndex((x) => x.role === 'BB')
  const active = order
    .slice(last + 1)
    .concat(order.slice(0, last + 1))
    .filter((x) => !x.fold && x.cards.length)
  const opponents = active
    .filter((x) => x !== p)
    .map(({ stack, bet, reads, line }) => ({ stack, bet, reads, line }))
  return {
    options,
    level: p.level || r.settings.botLevel || defaultLevel,
    style: p.style || 'balanced',
    cards: p.cards,
    board: r.board,
    big: r.settings.big,
    opponents,
    position: active.indexOf(p) / (active.length - 1),
    pot: r.players.reduce((sum, x) => sum + Math.min(x.total, p.total + options.call), 0),
  }
}
export function decide(state, rng = Math.random) {
  const { options: o, level, style, cards, opponents, pot, big, position } = state
  const [a, b] = cards.map(encode),
    board = state.board.map(encode)
  const pre = !board.length,
    expert = level === 'expert',
    easy = level === 'beginner'
  const odds = o.call / (pot + o.call || 1),
    n = opponents.length
  const tight = style === 'tight',
    agg = style === 'aggressive',
    tricky = style === 'tricky'
  const bias = tight ? -0.06 : agg ? 0.035 : 0
  const after = pot + o.call,
    draw = drawing(board, a, b)
  const start = starting(a, b),
    made = pre ? 0 : rank(board, a, b) >>> 24
  if (
    board.length === 5 &&
    made === 8 &&
    rank(board.slice(2), board[0], board[1]) === ((8 << 24) | 12)
  ) {
    return { move: 'call' }
  }
  const canBluff = opponents.every((x) => x.stack > 0) && n <= 2
  let fold, raise, fraction
  if (easy) {
    const strength =
      (pre ? start : [0.14, 0.46, 0.64, 0.77, 0.84, 0.88, 0.94, 0.99, 1][made]) +
      (draw ? 0.12 : 0) +
      bias
    fold = strength + rng() * 0.25 < 0.25 + odds * 0.56
    raise =
      rng() <
      (strength > 0.67
        ? agg
          ? 0.65
          : tricky
            ? 0.24
            : 0.37
        : canBluff
          ? tricky
            ? 0.05
            : 0.018
          : 0)
    fraction = 0.35
  } else {
    const eq = equity(board, a, b, opponents, expert, rng)
    const late = expert ? position - 0.5 : 0
    const folds = expert ? opponents.reduce((sum, x) => sum + foldRate(x), 0) / n : 0.4
    const edge = eq + bias + late * 0.09
    const pressure = o.call / Math.max(pot, 1)
    const risk = pre
      ? Math.min(0.13, 0.025 + (o.call / big) * 0.006)
      : board.length === 5
        ? 0
        : 0.035
    const fair = 1 / (n + 1)
    fold =
      eq < 0.93 &&
      edge < odds + risk - (draw ? 0.035 : 0) &&
      !(board.length === 5 && eq + 1e-9 >= Math.max(fair, odds))
    if (
      pre &&
      o.price <= big &&
      start + bias + late * 0.12 < 0.36 &&
      eq < fair + 0.07 &&
      eq < odds + 0.14
    )
      fold = true
    const value =
      eq > 0.9 ||
      edge > (pre ? fair + 0.105 : Math.max(0.48, fair + 0.1)) + (o.call > big ? 0.08 : 0)
    const semi = draw && eq > 0.22 && pressure < 0.65
    const blocker = a % 13 === 12 || b % 13 === 12
    const bluff = clamp(
      (expert ? 0.075 + 0.16 * late + (folds - 0.4) * 0.44 + (blocker ? 0.045 : 0) : 0.035) +
        (agg ? 0.055 : tricky ? 0.09 : tight ? -0.045 : 0),
      0,
      0.42,
    )
    const steal = canBluff && !o.call && (!pre || start > 0.34) && eq < fair && rng() < bluff / n
    const trap = tricky && eq > 0.78 && board.length < 5 && rng() < 0.38
    raise =
      !trap &&
      ((!fold && value && rng() < (eq > 0.8 ? 0.95 : agg ? 0.9 : 0.72)) ||
        (canBluff && semi && rng() < (agg ? 0.54 : 0.32)) ||
        steal)
    fraction = expert
      ? clamp(
          0.42 +
            0.22 * rng() +
            (value ? (eq - 0.55) * 0.78 + (0.4 - folds) * 0.6 : 0.12) +
            (agg ? 0.12 : 0),
          0.33,
          1.1,
        )
      : agg
        ? 0.75
        : 0.56
  }
  if (raise && o.canRaise) {
    const cap = Math.min(o.max, Math.max(...opponents.map((x) => x.bet + x.stack)))
    if (cap > o.price) {
      let amount = Math.min(cap, Math.max(o.min, Math.round(o.price + after * fraction)))
      if (expert && cap - amount < after * 0.22) amount = cap
      if (amount >= o.min) return { move: 'raise', amount }
    }
  }
  return { move: o.call && fold ? 'fold' : 'call' }
}
