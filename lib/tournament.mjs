export const defaultTournament = { unit: 'hands', every: 5, increase: 50 }
export const reactions = [
  ['👏', 'Nice hand'],
  ['😂', 'Laugh'],
  ['😮', 'Wow'],
  ['🔥', 'On fire'],
  ['👍', 'Thumbs up'],
  ['😅', 'Close one'],
  ['🤔', 'Thinking'],
  ['🤝', 'Good game'],
]
export function validSchedule(t) {
  return (
    t &&
    ['hands', 'minutes'].includes(t.unit) &&
    Number.isInteger(t.every) &&
    t.every >= 1 &&
    t.every <= 120 &&
    Number.isInteger(t.increase) &&
    t.increase >= 10 &&
    t.increase <= 200
  )
}
// Use the opening ratio and cap a level at the total number of chips in play.
export function blinds(t, schedule, level) {
  const factor = (1 + schedule.increase / 100) ** (level - 1)
  const big = Math.min(t.total, Math.max(t.big + level - 1, Math.round(t.big * factor)))
  const small = Math.min(big - 1, Math.max(1, Math.round((big * t.small) / t.big)))
  return { small, big }
}
export function levelFor(t, schedule, completed, now) {
  const progress = schedule.unit === 'minutes' ? (now - t.started) / 60000 : completed
  return Math.max(1, 1 + Math.floor(progress / schedule.every))
}
export function startLevel(r, now) {
  const s = r.settings
  const t = (r.tournament ??= {
    small: s.small,
    big: s.big,
    started: now,
    level: 0,
    total: s.stack * r.players.length,
  })
  s.locked = true
  const next = levelFor(t, s.tournament, r.hand, now)
  if (t.level >= next || (t.level && s.big >= t.total)) return false
  t.level = next
  Object.assign(s, blinds(t, s.tournament, next))
  return true
}
export function standings(players) {
  return players
    .map((p) => ({ id: p.id, name: p.name, stack: p.stack, place: p.place, outHand: p.outHand }))
    .sort((a, b) => (a.place || 0) - (b.place || 0) || b.stack - a.stack || a.id - b.id)
}
export function finishLevel(r, note) {
  const busts = r.players.filter((p) => !p.stack && !p.place)
  const live = r.players.filter((p) => p.stack > 0)
  const starts = new Map(r.record.seats.map((p) => [p.id, p.start]))
  for (const p of busts) {
    p.outHand = r.hand
    p.place = live.length + 1 + busts.filter((x) => starts.get(x.id) > starts.get(p.id)).length
    note(r, p.name + ' finished in place ' + p.place)
  }
  if (live.length === 1) {
    live[0].place = 1
    r.tournament.final = standings(r.players)
    r.due = 0
    note(r, live[0].name + ' wins the tournament.')
  }
}
