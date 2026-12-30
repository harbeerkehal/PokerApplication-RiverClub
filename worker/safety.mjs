import { GameError } from '../lib/game.mjs'
import { limit } from './accounts.mjs'

const check = (ok, msg = 'Player unavailable.') => {
  if (!ok) throw new GameError(msg)
}
export const blockQuery =
  'SELECT 1 FROM player_blocks WHERE (owner=? AND target=?) OR (owner=? AND target=?)'
export async function canContact(db, key, other) {
  check(
    !(await db.prepare(blockQuery).bind(key, other, other, key).first()),
    'You can’t contact this player.',
  )
}
export async function safety(db, key, b, now) {
  const q = (sql, ...args) => db.prepare(sql).bind(...args)
  if (b.op === 'socialUnblock') {
    check(typeof b.block === 'string')
    check(
      (await q('DELETE FROM player_blocks WHERE id=? AND owner=?', b.block, key).run()).meta
        .changes,
    )
    return { ok: true }
  }
  let target,
    label,
    room = null,
    hand = null
  if (typeof b.friend === 'string') {
    const row = await q(
      `SELECT CASE WHEN sender=? THEN recipient ELSE sender END AS person,
      CASE WHEN sender=? THEN recipient_name ELSE sender_name END AS name
      FROM poker_friends WHERE id=? AND (sender=? OR recipient=?)`,
      key,
      key,
      b.friend,
      key,
      key,
    ).first()
    check(row)
    target = row.person
    label = row.name
  } else if (typeof b.block === 'string') {
    const row = await q(
      'SELECT target,label FROM player_blocks WHERE id=? AND owner=?',
      b.block,
      key,
    ).first()
    check(row)
    target = row.target
    label = row.label
  } else {
    check(typeof b.code === 'string' && Number.isInteger(b.seat))
    const row = await q(
      'SELECT state FROM rooms WHERE code=? AND updated>?',
      b.code,
      now - 86400000,
    ).first()
    check(row)
    const r = JSON.parse(row.state)
    const seat = r.players.find((p) => p.id === b.seat)
    check(r.players.some((p) => p.key === key) && seat && !seat.bot && seat.key !== key)
    target = seat.key
    label = seat.name
    room = r.code
    hand = r.hand
  }
  check(target && target !== key)
  const profile = await q('SELECT username FROM accounts WHERE person=?', target).first()
  if (profile) label = '@' + profile.username
  if (b.op === 'socialReport') {
    check(
      ['Harassment', 'Spam', 'Cheating', 'Offensive name', 'Other'].includes(b.reason),
      'Choose a reason.',
    )
    check(
      typeof b.details === 'string' && b.details.length <= 400,
      'Keep the report under 400 characters.',
    )
    await limit(db, 'reports/' + key, 5, now)
    const result = await q(
      `INSERT INTO player_reports(id,created,reporter,target,label,room,hand,reason,details)
      SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (
      SELECT 1 FROM player_reports WHERE reporter=? AND target=? AND created>?)`,
      crypto.randomUUID(),
      now,
      key,
      target,
      label,
      room,
      hand,
      b.reason,
      b.details.trim(),
      key,
      target,
      now - 600000,
    ).run()
    check(result.meta.changes, 'You reported this player recently. Please wait 10 minutes.')
    return { ok: true }
  }
  check(b.op === 'socialBlock')
  await db.batch([
    q(
      'INSERT OR IGNORE INTO player_blocks VALUES (?,?,?,?)',
      crypto.randomUUID(),
      key,
      target,
      label,
    ),
    q(
      'DELETE FROM poker_friends WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?)',
      key,
      target,
      target,
      key,
    ),
    q(
      `DELETE FROM club_invites WHERE (recipient=? AND club IN (SELECT id FROM poker_clubs WHERE owner=?))
      OR (recipient=? AND club IN (SELECT id FROM poker_clubs WHERE owner=?))`,
      key,
      target,
      target,
      key,
    ),
  ])
  return { ok: true }
}

// Apply communication filters only to the outgoing view, never to game actions.
export async function personalView(db, r, key, data) {
  if (
    data.left ||
    (r.players.every((p) => p.bot || p.key === key) && !data.visitors.length && !r.chat.length)
  )
    return data
  const { results } = await db
    .prepare(`SELECT id,owner,target FROM player_blocks WHERE owner=? OR target=?`)
    .bind(key, key)
    .all()
  if (!results.length) return data
  const hidden = new Set(results.map((x) => (x.owner === key ? x.target : x.owner)))
  const muted = new Set()
  for (const p of r.players) {
    if (!hidden.has(p.key)) continue
    muted.add(p.id)
    const seat = data.players.find((x) => x.id === p.id)
    delete seat.voice
    delete seat.reaction
    seat.silenced = true
    seat.block = results.find((x) => x.owner === key && x.target === p.key)?.id
  }
  data.chat = data.chat.filter(
    (m, i) => !muted.has(m.seat) && !hidden.has(r.chat[i].departedAuthor),
  )
  data.visitors = data.visitors.filter(
    (v) => !hidden.has(r.requests.find((x) => x.id === v.id)?.key),
  )
  return data
}
