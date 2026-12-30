import { create, command, view, GameError } from '../lib/game.mjs'
import { replayFor } from '../lib/records.mjs'
import { membership, social, scoreUpdate } from './clubs.mjs'
import { identity, ticketHash } from './accounts.mjs'
import { friendAction, visitor } from './friends.mjs'
import { relay } from './relay.mjs'
import { performance, resultUpdate, personalHand, sharedHand } from './performance.mjs'
import { defaultAvatar, validAvatar } from '../lib/avatars.mjs'
import { safety, personalView, canContact } from './safety.mjs'

function send(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}
const lifetime = 24 * 60 * 60 * 1000
export async function table(
  request: Request,
  env: { DB: D1Database; VOICE: DurableObjectNamespace; PASSWORDS: DurableObjectNamespace },
) {
  const db = env.DB
  try {
    if (request.method === 'GET') return identity(request, env, { op: 'authStatus' }, Date.now())
    if (
      request.method !== 'POST' ||
      !request.headers.get('content-type')?.startsWith('application/json') ||
      request.headers.get('sec-fetch-site') === 'cross-site'
    )
      return send({ error: 'Invalid request.' }, 403)
    if (Number(request.headers.get('content-length')) > 16384)
      return send({ error: 'Request too large.' }, 413)
    const raw = await request.text()
    if (raw.length > 16384) return send({ error: 'Request too large.' }, 413)
    const b = JSON.parse(raw)
    if (typeof b?.op !== 'string') return send({ error: 'Invalid request.' }, 400)
    if (b.op === 'sharedHand') {
      const replay = await sharedHand(db, b.link)
      return replay ? send(replay) : send({ error: 'This replay link is unavailable.' }, 404)
    }
    const now = Date.now()
    const user = await identity(request, env, b, now)
    if (user instanceof Response) return user
    const key = user.person
    const getAvatar = async () =>
      (await db
        .prepare('SELECT avatar FROM player_avatars WHERE person=?')
        .bind(key)
        .first<string>('avatar')) ?? defaultAvatar(key)
    if (b.op === 'avatarGet') return send({ avatar: await getAvatar() })
    if (b.op === 'avatarSet') {
      if (!validAvatar(b.avatar)) throw new GameError('Choose a valid avatar.')
      if (!b.code) {
        await db
          .prepare('INSERT OR REPLACE INTO player_avatars VALUES (?,?)')
          .bind(key, b.avatar)
          .run()
        return send({ avatar: b.avatar })
      }
    }
    if (b.op === 'performance') return send(await performance(db, key, b, now))
    if (['savedReplay', 'favoriteHand', 'handLibrary', 'shareHand'].includes(b.op)) {
      const result = await personalHand(db, key, b)
      return result ? send(result) : send({ error: 'Replay unavailable.' }, 404)
    }
    if (['socialBlock', 'socialReport', 'socialUnblock'].includes(b.op)) {
      const result = await safety(db, key, b, now)
      if (b.op !== 'socialReport' && typeof b.code === 'string' && /^[A-Z2-9]{6}$/.test(b.code)) {
        const update = await db
          .prepare(
            `UPDATE rooms SET version=version+1 WHERE code=? AND EXISTS (
          SELECT 1 FROM json_each(rooms.state,'$.players') WHERE json_extract(value,'$.key')=?)`,
          )
          .bind(b.code, key)
          .run()
        if (update.meta.changes) await relay(env, b.code).catch(() => {})
      }
      return send(result)
    }
    if (['socialAdd', 'socialVisibility'].includes(b.op))
      return send(await friendAction(db, user, b, now))
    if (b.op.startsWith('social')) return send(await social(db, key, b, now, user))
    const visit = b.op === 'friendRequest' || b.op === 'friendEnter'
    const link = visit ? await friendAction(db, user, b, now) : null
    if (link) b.code = link.room
    const presence = (code: string) =>
      db
        .prepare(
          `INSERT INTO presence(person,room,seen)
      SELECT ?,code,? FROM rooms WHERE code=? AND EXISTS(SELECT 1 FROM json_each(rooms.state,'$.players') p
        WHERE json_extract(p.value,'$.key')=?)
      ON CONFLICT(person) DO UPDATE SET room=excluded.room,seen=excluded.seen WHERE presence.seen<=excluded.seen`,
        )
        .bind(key, now, code, key)
    if (b.op === 'create') {
      const group = b.club ? await membership(db, b.club, key) : null
      if (group) {
        if (b.practice) throw new GameError('Practice hands are private.')
        b.name = group.nickname
      }
      await db
        .prepare('DELETE FROM rooms WHERE updated < ?')
        .bind(now - lifetime)
        .run()
      const avatar = await getAvatar()
      for (let i = 0; i < 4; i++) {
        const r = create(key, b, now)
        r.players[0].avatar = avatar
        if (group) r.club = { id: group.id, title: group.title, night: crypto.randomUUID() }
        const insert = db
          .prepare('INSERT OR IGNORE INTO rooms VALUES (?,1,?,?)')
          .bind(r.code, now, JSON.stringify(r))
        const writes = [insert]
        if (group)
          writes.push(
            db
              .prepare(
                "INSERT INTO club_nights SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM rooms WHERE code=? AND json_extract(state,'$.club.night')=?)",
              )
              .bind(r.club.night, group.id, r.code, now, r.code, r.club.night),
          )
        if (user.username && !r.practice) writes.push(presence(r.code))
        const result = (await db.batch(writes))[0]
        if (result.meta.changes) return send({ ...view(r, key, now), version: 1 })
      }
    } else {
      if (typeof b.code !== 'string' || !/^[A-Z2-9]{6}$/.test(b.code))
        return send({ error: 'Enter the six-character room code.' }, 400)
      // Compare and swap so simultaneous joins, actions and timer ticks cannot overwrite each other.
      for (let attempt = 0; attempt < 6; attempt++) {
        const row = await db
          .prepare('SELECT state,version FROM rooms WHERE code=? AND updated>=?')
          .bind(b.code, now - lifetime)
          .first<{ state: string; version: number }>()
        if (!row)
          return send({ error: 'Room not found. Check the code or create a new table.' }, 404)
        const r = JSON.parse(row.state)
        if ((link || b.op === 'join') && !r.players.some((p: { key: string }) => p.key === key)) {
          const host = r.players.find((p: { id: number }) => p.id === r.host)
          if (host) await canContact(db, key, host.key)
        }
        if (link) {
          visitor(r, user, link, b, now)
          if (b.op === 'friendEnter') {
            b.name = user.username
            for (
              let n = 2;
              r.players.some((p: { name: string }) => p.name.toLowerCase() === b.name);
              n++
            )
              b.name = user.username.slice(0, 13) + '_' + n
          }
        }
        if (
          r.club &&
          (b.op === 'join' || link) &&
          !r.players.some((p: { key: string }) => p.key === key)
        ) {
          b.name = (await membership(db, r.club.id, key)).nickname
        }
        if (b.op === 'replay') {
          const replay = replayFor(r, key, b.hand)
          if (replay && r.gameId && replay.seats.some((s: { own: boolean }) => s.own)) {
            const copy = await db
              .prepare(
                'SELECT favorite,share_id AS link FROM personal_replays WHERE person=? AND game=? AND hand=?',
              )
              .bind(key, r.gameId, b.hand)
              .first<{ favorite: number; link: string | null }>()
            if (copy)
              return send({ ...replay, game: r.gameId, favorite: !!copy.favorite, link: copy.link })
          }
          return replay ? send(replay) : send({ error: 'Replay unavailable.' }, 404)
        }
        if (b.op === 'sync' && !r.players.some((p: { key: string }) => p.key === key))
          return send({ left: true })
        const previous = r.archive?.at(-1)?.hand
        const keys = new Map(r.players.map((p: { id: number; key: string }) => [p.id, p.key]))
        const asking = b.op === 'friendRequest'
        const changed = asking || command(r, key, link ? { op: 'join', name: b.name } : b, now)
        const seat = r.players.find((p: { key: string }) => p.key === key)
        if (!asking && (link || b.op === 'join')) seat.avatar = await getAvatar()
        let voiceTicket
        if (b.op === 'voiceJoin') {
          voiceTicket = seat.voice.ticket
          seat.voice.ticket = await ticketHash(voiceTicket)
          seat.voice.sessionDigest = user.sessionDigest
        }
        if (changed) {
          const score = scoreUpdate(db, r, previous, keys)
          const personal = resultUpdate(db, r, previous, keys, now)
          const update =
            r.host || personal
              ? db
                  .prepare(
                    'UPDATE rooms SET state=?,version=version+1,updated=? WHERE code=? AND version=?',
                  )
                  .bind(JSON.stringify(r), now, r.code, row.version)
              : db.prepare('DELETE FROM rooms WHERE code=? AND version=?').bind(r.code, row.version)
          const writes = [update]
          if (b.op === 'avatarSet')
            writes.push(
              db
                .prepare(
                  `INSERT OR REPLACE INTO player_avatars
            SELECT ?,? WHERE EXISTS(SELECT 1 FROM rooms WHERE code=? AND version=? AND EXISTS(
              SELECT 1 FROM json_each(rooms.state,'$.players') WHERE json_extract(value,'$.key')=? AND json_extract(value,'$.avatar')=?))`,
                )
                .bind(key, b.avatar, r.code, row.version + 1, key, b.avatar),
            )
          if (score) writes.push(score)
          if (personal) writes.push(...personal)
          if (personal && !r.host)
            writes.push(
              db
                .prepare(
                  "DELETE FROM rooms WHERE code=? AND json_extract(state,'$.profileCommit')=?",
                )
                .bind(r.code, r.profileCommit),
            )
          if (!asking && user.username && !r.practice) {
            if (b.op === 'leave' || (b.op === 'away' && b.value))
              writes.push(
                db.prepare('DELETE FROM presence WHERE person=? AND room=?').bind(key, r.code),
              )
            else if (link || b.op === 'join' || b.op === 'away' || seat?.seen === now)
              writes.push(presence(r.code))
          }
          const res = writes.length > 1 ? (await db.batch(writes))[0] : await update.run()
          if (!res.meta.changes) continue
          if (asking) return send({ ok: true })
          if (
            ['voiceLeave', 'voiceMute', 'voiceJoin', 'leave', 'remove'].includes(b.op) &&
            row.state.includes('"ticket"')
          )
            await relay(env, r.code).catch(() => {})
        } else if (b.version === row.version) return send({ unchanged: true, now })
        return send({
          ...(await personalView(db, r, key, view(r, key, now))),
          version: row.version + Number(changed),
          voiceTicket,
        })
      }
    }
    return send({ error: 'Table busy. Try again.' }, 409)
  } catch (e) {
    if (e instanceof GameError || e instanceof SyntaxError)
      return send({ error: e instanceof GameError ? e.message : 'Invalid request.' }, 400)
    console.error('Room storage error', e instanceof Error ? e.name : 'unknown')
    return send({ error: 'Couldn’t reach the table. Try again.' }, 503)
  }
}
