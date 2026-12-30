// The graph can show the most recent stretch without resetting a long-running total.
export function trendPoints(totals, trend) {
  let hands = totals.hands - trend.length
  let wins = totals.wins - trend.reduce((n, h) => n + h.won, 0)
  let net = totals.net - trend.reduce((n, h) => n + h.net, 0)
  const point = (h) => ({
    hands,
    net,
    rate: hands ? (wins * 100) / hands : 0,
    played: h?.played,
    change: h?.net,
  })
  const points = [point()]
  for (const hand of trend) {
    hands++
    wins += hand.won
    net += hand.net
    points.push(point(hand))
  }
  return points
}

// Local example. The same filters and chart calculations apply to real results.
export function sampleResults({ days, mode, game }, now) {
  const totals = {
    games: 0,
    hands: 0,
    wins: 0,
    net: 0,
    biggest: 0,
    folds: 0,
    raises: 0,
    actions: 0,
  }
  const trend = [],
    games = []
  let seed = 205
  function pick(n) {
    seed = (seed * 16807) % 2147483647
    return seed % n
  }
  for (const [i, ago] of [41, 32, 24, 20, 14, 10, 8, 6, 5, 3, 2, 1].entries()) {
    const item = {
      game: 'example' + i,
      played: now - ago * 86400000,
      solo: Number(i % 3 === 0),
      tournament: Number(i % 4 === 2),
      hands: 11 + pick(17),
      wins: 0,
      net: 0,
    }
    const include =
      (!game || item.game === game) &&
      (!days || ago < days) &&
      (mode === 'all' ||
        (mode === 'solo' && item.solo) ||
        (mode === 'shared' && !item.solo) ||
        (mode === 'tournament' && item.tournament))
    for (let j = 0; j < item.hands; j++) {
      const won = Number(pick(10) < (item.solo ? 5 : 3)),
        paid = 5 + pick(10) * 5
      const net = won ? 25 + pick(22) * 5 : -paid
      const actions = 1 + pick(4),
        raises = pick(actions),
        folded = !won && pick(10) < 7
      if (!include) continue
      totals.hands++
      totals.wins += won
      totals.net += net
      totals.folds += Number(folded)
      totals.raises += raises
      totals.actions += actions
      if (won) totals.biggest = Math.max(totals.biggest, net + paid)
      item.wins += won
      item.net += net
      trend.push({ played: item.played - (item.hands - j - 1) * 60000, won, net })
    }
    if (include) games.unshift(item)
  }
  totals.games = games.length
  return { totals, trend: trend.slice(-100), games: games.slice(0, 8) }
}
