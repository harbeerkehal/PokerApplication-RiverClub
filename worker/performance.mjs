import { projectReplay } from '../lib/records.mjs'

// Numeric results and private recordings have separate tables, committed with the same room write.
export function resultUpdate(db, r, previous, keys, now) {
  const h = r.archive?.at(-1)
  if (!h || h.hand === previous) return null
  const people = h.seats.filter((s) => s.bot === false && keys.has(s.id))
  if (!people.length) return null
  r.gameId ??= crypto.randomUUID()
  r.profileCommit = crypto.randomUUID()
  const rows = people.map((s) => {
    const choices = h.events
      .slice(2)
      .filter(([id, , , , , , automatic]) => id === s.id && !automatic)
    return [
      keys.get(s.id),
      s.end - s.start,
      s.won,
      Number(s.folded),
      choices.filter((e) => e[3]).length,
      choices.length,
    ]
  })
  // A competing room write will not have this transaction's marker.
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO personal_results
    SELECT json_extract(v.value,'$[0]'),?,?,?,?,?,
      json_extract(v.value,'$[1]'),json_extract(v.value,'$[2]'),json_extract(v.value,'$[3]'),
      json_extract(v.value,'$[4]'),json_extract(v.value,'$[5]')
    FROM json_each(?) v WHERE EXISTS(SELECT 1 FROM rooms WHERE code=? AND json_extract(state,'$.profileCommit')=?)`,
    )
    .bind(
      r.gameId,
      h.hand,
      now,
      Number(people.length === 1),
      Number(!!r.tournament),
      JSON.stringify(rows),
      r.code,
      r.profileCommit,
    )
  // Snapshot the same visibility rules as the live replay before it leaves the room.
  // A player may be leaving on the very request that settles this hand.
  const copies = people.map((s) => {
    const viewer = r.players.find((p) => p.id === s.id) || { id: s.id }
    const replay = projectReplay(viewer, h)
    for (const [i, seat] of replay.seats.entries()) if (!seat.bot) seat.name = 'Seat ' + (i + 1)
    replay.summary = replay.seats
      .filter((p) => p.won)
      .map((p) => p.name + ' +' + p.won + (p.rank ? ' with ' + p.rank : ''))
      .join(' / ')
    return [keys.get(s.id), replay]
  })
  const recordings = db
    .prepare(
      `INSERT OR IGNORE INTO personal_replays(person,game,hand,played,recording)
    SELECT json_extract(v.value,'$[0]'),?,?,?,json_extract(v.value,'$[1]')
    FROM json_each(?) v WHERE EXISTS(SELECT 1 FROM rooms WHERE code=? AND json_extract(state,'$.profileCommit')=?)`,
    )
    .bind(r.gameId, h.hand, now, JSON.stringify(copies), r.code, r.profileCommit)
  return [result, recordings]
}
export async function performance(db, key, b, now) {
  const span = [7, 30, 90].includes(b.days) ? b.days : 0
  const since = span ? now - span * 86400000 : 0
  const mode =
    b.mode === 'solo'
      ? ' AND solo=1'
      : b.mode === 'shared'
        ? ' AND solo=0'
        : b.mode === 'tournament'
          ? ' AND tournament=1'
          : ''
  const single = typeof b.game === 'string' && b.game.length > 0
  const scope =
    ' FROM personal_results WHERE person=? AND played>=?' + mode + (single ? ' AND game=?' : '')
  const query = (fields, end = '') =>
    db.prepare('SELECT ' + fields + scope + end).bind(key, since, ...(single ? [b.game] : []))
  const [totals, trend, games] = await db.batch([
    query(`COUNT(*) hands,COUNT(DISTINCT game) games,COALESCE(SUM(payout>0),0) wins,
      COALESCE(SUM(net),0) net,COALESCE(MAX(payout),0) biggest,COALESCE(SUM(folded),0) folds,
      COALESCE(SUM(raises),0) raises,COALESCE(SUM(actions),0) actions`),
    query(
      `played,game,hand,net,payout>0 AS won,
      (SELECT favorite FROM personal_replays p WHERE p.person=personal_results.person
       AND p.game=personal_results.game AND p.hand=personal_results.hand) AS favorite`,
      ' ORDER BY played DESC,game,hand DESC LIMIT 100',
    ),
    query(
      `game,MAX(played) played,MIN(solo) solo,MAX(tournament) tournament,COUNT(*) hands,
      SUM(payout>0) wins,SUM(net) net`,
      ' GROUP BY game ORDER BY played DESC LIMIT 8',
    ),
  ])
  return { totals: totals.results[0], trend: trend.results.reverse(), games: games.results }
}

// The authenticated identity is part of every lookup, including mutations.
export async function personalHand(db, key, b) {
  if (b.op === 'handLibrary') {
    const page = Number.isSafeInteger(b.page) && b.page >= 0 && b.page < 1000000 ? b.page : 0
    const size = 20
    const only = b.favorites === true ? ' AND p.favorite=1' : ''
    const { results } = await db
      .prepare(
        `SELECT p.game,p.hand,p.played,p.favorite,p.share_id IS NOT NULL AS shared,r.net,r.solo,r.tournament,
      json_extract(p.recording,'$.pot') pot,
      (SELECT json_extract(value,'$.cards') FROM json_each(p.recording,'$.seats') WHERE json_extract(value,'$.own')=1 LIMIT 1) cards
      FROM personal_replays p JOIN personal_results r USING(person,game,hand)
      WHERE p.person=?` +
          only +
          ' ORDER BY p.played DESC,p.game,p.hand DESC LIMIT ? OFFSET ?',
      )
      .bind(key, size + 1, page * size)
      .all()
    return {
      hands: results.slice(0, size).map((h) => ({ ...h, cards: JSON.parse(h.cards) })),
      more: results.length > size,
    }
  }
  if (
    typeof b.game !== 'string' ||
    b.game.length !== 36 ||
    !Number.isSafeInteger(b.hand) ||
    b.hand < 1
  )
    return null
  const args = [key, b.game, b.hand]
  if (b.op === 'shareHand') {
    if (typeof b.value !== 'boolean') return null
    return db
      .prepare(
        `UPDATE personal_replays SET share_id=CASE WHEN ? THEN COALESCE(share_id,?) ELSE NULL END
      WHERE person=? AND game=? AND hand=? AND favorite=1 RETURNING share_id AS link`,
      )
      .bind(Number(b.value), crypto.randomUUID(), ...args)
      .first()
  }
  if (b.op === 'favoriteHand') {
    if (typeof b.value !== 'boolean') return null
    const result = await db
      .prepare(
        'UPDATE personal_replays SET favorite=?,share_id=CASE WHEN ? THEN share_id ELSE NULL END WHERE person=? AND game=? AND hand=?',
      )
      .bind(Number(b.value), Number(b.value), ...args)
      .run()
    return result.meta.changes ? { favorite: b.value } : null
  }
  const row = await db
    .prepare(
      'SELECT recording,favorite,played,share_id AS link FROM personal_replays WHERE person=? AND game=? AND hand=?',
    )
    .bind(...args)
    .first()
  return row
    ? {
        ...JSON.parse(row.recording),
        game: b.game,
        played: row.played,
        favorite: !!row.favorite,
        link: row.link,
      }
    : null
}

// The stored recording can include private bot reveals. Build the public response
// from an allowlist, including a new summary with no private ranks or names.
export function publicReplay(record) {
  const { hand, button, pot, board, showdown } = record
  const seats = record.seats.map((s, index) => {
    const own = s.own === true
    const shown = showdown === true && s.shown === true && s.folded === false
    return {
      id: s.id,
      name: own ? 'Sharer' : 'Seat ' + (index + 1),
      own,
      start: s.start,
      end: s.end,
      won: s.won,
      folded: s.folded,
      cards: own || shown ? s.cards : ['?', '?'],
      rank: shown ? s.rank : '',
      best: shown ? s.best : [],
    }
  })
  const summary = seats
    .filter((s) => s.won)
    .map((s) => s.name + ' +' + s.won + (s.rank ? ' with ' + s.rank : ''))
    .join(' / ')
  const events = record.events.filter(([, action]) => action !== 'Reveal').map((e) => e.slice(0, 3))
  return { hand, button, pot, board, showdown, seats, events, summary }
}
export async function sharedHand(db, link) {
  if (typeof link !== 'string' || !/^[a-f0-9-]{36}$/.test(link)) return null
  const row = await db
    .prepare('SELECT recording FROM personal_replays WHERE share_id=? AND favorite=1')
    .bind(link)
    .first()
  return row ? publicReplay(JSON.parse(row.recording)) : null
}
