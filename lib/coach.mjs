import { encode, equity, rank } from './bots.mjs'
const names = [
  'High card',
  'One pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Flush',
  'Full house',
  'Four of a kind',
  'Straight flush',
]
const pct = (x) => Math.round(100 * x) + '%'

// Post-hand review only. Use the learner's cards, public action and the board
// as it was at the decision, even if a later replay reveals the other hands.
export function review(record) {
  const me = record.seats.find((s) => s.own)
  if (!me || record.trainee !== me.id || record.seats.some((s) => !s.own && s.bot !== true))
    return []
  const [a, b] = me.cards.map(encode)
  let opponents = record.seats.length - 1,
    street = 'Pre-flop',
    board = []
  const decisions = []
  for (const [id, action, paid, raised, call, pot, automatic] of record.events.slice(2)) {
    if (!id) {
      if (action !== 'Reveal') {
        board = record.board.slice(0, paid)
        street = action
      }
      continue
    }
    if (id !== me.id) {
      if (action === 'Fold') opponents--
      continue
    }
    if (automatic || call === undefined || !opponents) continue
    const cards = board.map(encode)
    let seed = (record.hand + 1) * 137 + a * 47 + b + opponents * 17 + cards.length
    const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const unknown = Array.from({ length: opponents }, () => ({}))
    let share = 0
    for (let i = 0; i < 12; i++) share += equity(cards, a, b, unknown, false, rng) / 12
    const need = call / (pot + call || 1)
    const made = board.length
      ? names[rank(cards, a, b) >>> 24]
      : a % 13 === b % 13
        ? 'Pocket pair'
        : Math.floor(a / 13) === Math.floor(b / 13)
          ? 'Suited cards'
          : 'Offsuit cards'
    const strong = share > 1 / (opponents + 1) + 0.13
    let tip
    if (raised) {
      const size = (paid - call) / (pot + call || 1)
      tip =
        'Your ' +
        (call ? 'raise' : 'bet') +
        ' was ' +
        pct(size) +
        ' of the pot' +
        (call ? ' after calling' : '') +
        '. '
      tip += strong
        ? 'With this much equity, consider which weaker hands would call.'
        : 'You may need opponents to fold for this bet to pay off. Think about which better hands would give up.'
    } else if (action === 'Fold' && !call)
      tip = 'You could check for free and keep a chance to win.'
    else if (!call)
      tip = strong
        ? 'Checking keeps the pot small. Consider betting for value if weaker hands can call.'
        : 'Checking lets you keep your share of the pot without risking more chips.'
    else if (Math.abs(share - need) < 0.05)
      tip = 'Close decision. Position and the chance of another raise matter here.'
    else if (share > need)
      tip =
        action === 'Fold'
          ? 'Calling was worth considering at this price. A strong betting range can still justify a fold.'
          : 'The price supports calling against random hands. A bettor may have a stronger range.'
    else
      tip =
        action === 'Fold'
          ? 'Folding saved chips at a price above your estimated equity.'
          : 'This call needed more equity than estimated. Consider folding unless you expect to win more on later streets.'
    decisions.push({
      street,
      board,
      action,
      made,
      share: pct(share),
      need: pct(need),
      call,
      pot,
      opponents,
      tip,
    })
    if (action === 'Fold') break
  }
  return decisions
}
