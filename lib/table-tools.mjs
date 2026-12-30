export const finishes = {
  felt: { club: 'Evergreen', marine: 'Atlantic', wine: 'Burgundy', slate: 'Charcoal' },
  back: { red: 'Scarlet', blue: 'Indigo', black: 'Onyx' },
  chips: { classic: 'Classic', gold: 'Gold', ice: 'Ice' },
}
export const original = { felt: 'club', back: 'red', chips: 'classic' }
export function validFinish(style) {
  return Object.keys(finishes).every(
    (k) => typeof style?.[k] === 'string' && Object.hasOwn(finishes[k], style[k]),
  )
}
export function raiseTotal(pot, o, fraction) {
  return Math.max(o.min, Math.min(o.max, o.price + Math.round((pot + o.call) * fraction)))
}
// The recording carries a starting stack per seat and increments for each action.
// Rebuild any frame from the start so scrubbing backwards also hides later cards.
export function describeAction(name, action) {
  const words = {
    Fold: 'folds',
    Check: 'checks',
    Call: 'calls',
    Bet: 'bets',
    Raise: 'raises',
    'All in': 'goes all in for',
  }
  return name + ' ' + action.replace(/^(All in|Fold|Check|Call|Bet|Raise)\b/, (verb) => words[verb])
}
export function frameAt(record, index) {
  const players = record.seats.map((p) => ({ ...p, stack: p.start, action: '', fold: false }))
  let pot = 0,
    street = 'Pre-flop',
    size = 0,
    reveal = false,
    actor = 0,
    text = 'Cards dealt',
    done = false
  const end = record.events.length + 1
  for (let i = 0; i < Math.min(index, end - 1); i++) {
    const [id, action, amount] = record.events[i]
    actor = id
    if (id) {
      const p = players.find((x) => x.id === id)
      pot += amount
      p.stack -= amount
      p.action = action
      if (action === 'Fold') p.fold = true
      text = describeAction(p.name, action)
    } else if (action === 'Reveal') {
      reveal = true
      text = 'The cards are face up.'
    } else {
      size = amount
      street = action
      text = action
      for (const p of players) if (!p.fold) p.action = ''
    }
  }
  if (index >= end) {
    done = true
    actor = 0
    reveal = true
    size = record.board.length
    street = record.showdown ? 'Showdown' : 'Hand over'
    pot = record.pot
    text = record.summary
    for (const p of players) {
      p.stack = p.end
      if (p.won) p.action = '+' + p.won
      else if (!p.fold) p.action = p.rank
    }
  }
  for (const p of players) {
    if (!p.own && (!reveal || (p.folded && !done))) p.cards = ['?', '?']
    if (!done) {
      p.best = []
      p.won = 0
      p.rank = ''
    }
  }
  return { players, board: record.board.slice(0, size), pot, street, done, actor, text, end }
}
