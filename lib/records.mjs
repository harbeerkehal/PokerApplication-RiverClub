// Private room data. Only replayFor projects the archive for a particular viewer.
export function startRecord(r, seats) {
  const humans = seats.filter((p) => !p.bot)
  r.record = {
    hand: r.hand,
    button: r.button,
    trainee: humans.length === 1 ? humans[0].id : null,
    seats: seats.map((p) => ({ id: p.id, name: p.name, start: p.stack, bot: p.bot === true })),
    events: [],
  }
}
export function finishRecord(r) {
  const h = r.record
  if (!h) return // A hand already in progress when the recording feature went live.
  if (
    !h.events.some(
      ([id, , , , call, , automatic]) => id === h.trainee && call !== undefined && !automatic,
    )
  )
    h.trainee = null
  for (const s of h.seats) {
    const p = r.players.find((x) => x.id === s.id)
    const stats = (p.stats ??= { hands: 0, wins: 0, net: 0, biggest: 0, raises: 0, actions: 0 })
    stats.hands++
    if (p.won) stats.wins++
    stats.biggest = Math.max(stats.biggest, p.won)
    stats.net += p.stack - s.start
    // Blinds are the first two events and are compulsory.
    for (let i = 2; i < h.events.length; i++) {
      const [id, , , raised] = h.events[i]
      if (id !== s.id) continue
      stats.actions++
      if (raised) stats.raises++
    }
    Object.assign(s, {
      end: p.stack,
      role: p.role,
      cards: p.cards,
      folded: p.fold,
      shown: r.reveal && !p.fold,
      won: p.won,
      rank: p.rank,
      best: p.best || [],
    })
  }
  Object.assign(h, { pot: r.pot, summary: r.summary, board: r.board, showdown: r.reveal })
  r.archive ??= []
  r.archive.push(h)
  if (r.archive.length > 25) r.archive.shift()
  delete r.record
}
export function botWinner(viewer, seat) {
  return (
    viewer.showBotWins === true && seat.bot === true && seat.won > 0 && !seat.fold && !seat.folded
  )
}
export function replayFor(r, key, hand) {
  const viewer = r.players.find((p) => p.key === key)
  const record = r.archive?.find((x) => x.hand === hand)
  return projectReplay(viewer, record)
}
export function projectReplay(viewer, record) {
  if (!viewer || !record) return null
  return {
    ...record,
    seats: record.seats.map(({ cards, best, ...p }) => ({
      ...p,
      own: viewer.id === p.id,
      cards:
        p.shown ||
        viewer.id === p.id ||
        botWinner(viewer, p) ||
        (viewer.showBotFolds === true && p.bot === true && p.folded)
          ? cards
          : ['?', '?'],
      best: p.shown || botWinner(viewer, p) ? best : [],
      rank: p.shown || botWinner(viewer, p) ? p.rank : '',
    })),
  }
}
