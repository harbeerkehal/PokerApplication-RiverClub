import { GameError } from '../lib/game.mjs'
import { username, limit } from './accounts.mjs'
import { canContact, blockQuery } from './safety.mjs'
function check(ok, message = 'That table is no longer available.') {
  if (!ok) throw new GameError(message)
}

export async function friendAction(db, user, b, now) {
  const key = user.person
  check(user.username, 'Sign in to use this feature.')
  const q = (s, ...args) => db.prepare(s).bind(...args)
  if (b.op === 'socialVisibility') {
    check(typeof b.visible === 'boolean')
    await q('UPDATE accounts SET visible=? WHERE person=?', Number(b.visible), key).run()
    return { ok: true }
  }
  if (b.op === 'socialAdd') {
    const handle = username(b.username)
    check(handle && handle !== user.username, 'Choose another player’s username.')
    await limit(db, 'friends/' + key, 20, now)
    const row = await q('SELECT person FROM accounts WHERE username=?', handle).first()
    check(row, 'Username not found. Check the spelling.')
    await canContact(db, key, row.person)
    const sent = await q(
      `INSERT OR IGNORE INTO poker_friends(id,sender,recipient,sender_name,recipient_name)
      SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM poker_friends WHERE sender=? AND recipient=?)
      AND NOT EXISTS(${blockQuery})`,
      crypto.randomUUID(),
      key,
      row.person,
      user.username,
      handle,
      row.person,
      key,
      key,
      row.person,
      row.person,
      key,
    ).run()
    check(sent.meta.changes, 'Already friends or a request is pending.')
    return { ok: true }
  }
  check(typeof b.id === 'string')
  const link = await q(
    `SELECT p.room,p.person,a.username FROM poker_friends f
    JOIN accounts a ON a.person=CASE WHEN f.sender=? THEN f.recipient ELSE f.sender END
    JOIN presence p ON p.person=a.person
    WHERE f.accepted=1 AND f.id=? AND (f.sender=? OR f.recipient=?) AND a.visible=1 AND p.seen>?`,
    key,
    b.id,
    key,
    key,
    now - 45000,
  ).first()
  check(link, 'Your friend is no longer at a shared table.')
  return link
}

export async function friendList(db, user, now) {
  const key = user.person
  const { results } = await db
    .prepare(
      `WITH links AS (
    SELECT id,accepted,recipient=? AS incoming,CASE WHEN sender=? THEN recipient ELSE sender END AS friend,
      CASE WHEN sender=? THEN recipient_name ELSE sender_name END AS name
    FROM poker_friends WHERE sender=? OR recipient=?)
    SELECT l.id,l.accepted,l.incoming,l.name,a.username,a.person,r.state,cm.nickname,v.avatar FROM links l
    LEFT JOIN player_avatars v ON v.person=l.friend
    LEFT JOIN accounts a ON a.person=l.friend
    LEFT JOIN presence p ON p.person=l.friend AND p.seen>? AND a.visible=1 AND l.accepted=1 AND ?=1
    LEFT JOIN rooms r ON r.code=p.room
    LEFT JOIN club_members cm ON cm.club=json_extract(r.state,'$.club.id') AND cm.person=?`,
    )
    .bind(key, key, key, key, key, now - 45000, Number(!!user.username), key)
    .all()
  return results.map(({ state, person, nickname, ...f }) => {
    if (f.username) f.name = f.username
    if (!state) return f
    const r = JSON.parse(state)
    if (r.practice || !r.players.some((p) => p.key === person && now - p.seen < 45000)) return f
    const request = r.requests?.find(
      (x) => x.key === key && x.friend === person && x.link === f.id && x.until > now,
    )
    f.atTable = true
    f.status = r.players.some((p) => p.key === key)
      ? 'seated'
      : r.club && !nickname
        ? 'members'
        : r.tournament || r.settings.locked
          ? 'locked'
          : r.players.length >= r.settings.max
            ? 'full'
            : request?.state || 'open'
    return f
  })
}

export function visitor(r, user, link, b, now) {
  check(!r.practice && r.players.some((p) => p.key === link.person && now - p.seen < 45000))
  if (r.players.some((p) => p.key === user.person)) {
    check(b.op === 'friendEnter', 'You already have a seat.')
    return
  }
  check(
    !r.tournament && !r.settings.locked && r.players.length < r.settings.max,
    'The table is locked or full.',
  )
  r.requests = (r.requests || []).filter((x) => x.until > now)
  const current = r.requests.find((x) => x.key === user.person)
  if (b.op === 'friendEnter') {
    check(
      current?.state === 'accepted' && current.friend === link.person && current.link === b.id,
      'Ask the host to join first.',
    )
    r.requests = r.requests.filter((x) => x !== current)
    return
  }
  check(!current, 'You already asked to join this table. Try again in a few minutes.')
  check(r.requests.length < 20, 'Too many requests at this table.')
  r.requests.push({
    id: crypto.randomUUID(),
    key: user.person,
    username: user.username,
    friend: link.person,
    link: b.id,
    via: r.players.find((p) => p.key === link.person).name,
    until: now + 120000,
    state: 'pending',
  })
}
