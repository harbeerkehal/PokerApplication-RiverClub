import { GameError, roomCode } from '../lib/game.mjs'
import { bytesToHex } from '@noble/hashes/utils.js'
import { friendList } from './friends.mjs'
import { canContact, blockQuery } from './safety.mjs'
function check(ok, message = 'Group unavailable.') {
  if (!ok) throw new GameError(message)
}
function name(value, max = 16) {
  const clean =
    typeof value === 'string'
      ? value.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '').trim()
      : ''
  check(clean.length && clean.length <= max, 'Enter 1 to ' + max + ' characters.')
  return clean
}
const invite = () => roomCode() + roomCode()
const uuid = () => crypto.randomUUID()
// Bind a removal to the person the owner saw, even if someone else takes their nickname.
async function memberRef(club, person, inviteCode) {
  const input = new TextEncoder().encode(JSON.stringify([club, person, inviteCode]))
  return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', input)))
}
export async function membership(db, club, key) {
  check(typeof club === 'string')
  const row = await db
    .prepare(
      'SELECT c.id,c.title,c.owner=? AS admin,m.nickname FROM poker_clubs c JOIN club_members m ON c.id=m.club WHERE c.id=? AND m.person=?',
    )
    .bind(key, club, key)
    .first()
  check(row, 'Join this friend group before entering its table.')
  return row
}
export async function social(db, key, b, now, user) {
  const q = (sql, ...args) => db.prepare(sql).bind(...args)
  const id = typeof b.id === 'string' ? b.id : ''
  const owner = async () => check((await membership(db, id, key)).admin, 'Group owner only.')
  switch (b.op) {
    case 'socialList': {
      const [groups, invitations, blocks] = await db.batch([
        q(
          'SELECT c.id,c.title,m.nickname,c.owner=? AS admin FROM club_members m JOIN poker_clubs c ON c.id=m.club WHERE m.person=? ORDER BY c.title',
          key,
          key,
        ),
        q(
          'SELECT c.id,c.title FROM club_invites i JOIN poker_clubs c ON c.id=i.club WHERE i.recipient=?',
          key,
        ),
        q('SELECT id,label FROM player_blocks WHERE owner=? ORDER BY label', key),
      ])
      return {
        groups: groups.results,
        friends: await friendList(db, user, now),
        invitations: invitations.results,
        visible: !!user.visible,
        blocks: blocks.results,
      }
    }
    case 'socialCreate': {
      const club = uuid()
      await db.batch([
        q('INSERT INTO poker_clubs VALUES (?,?,?,?)', club, name(b.title, 36), key, invite()),
        q('INSERT INTO club_members VALUES (?,?,?)', club, key, name(b.name)),
      ])
      return { id: club }
    }
    case 'socialJoin': {
      const code = typeof b.invite === 'string' ? b.invite.toUpperCase().replace(/[ -]/g, '') : ''
      const row = code
        ? await q('SELECT id FROM poker_clubs WHERE invite=?', code).first()
        : await q(
            'SELECT club AS id FROM club_invites WHERE club=? AND recipient=?',
            id,
            key,
          ).first()
      check(row, 'That invitation is invalid or has expired.')
      const group = await q('SELECT owner FROM poker_clubs WHERE id=?', row.id).first()
      if (group) await canContact(db, key, group.owner)
      const nickname = name(b.name)
      await db.batch([
        q(
          `INSERT OR IGNORE INTO club_members SELECT id,?,? FROM poker_clubs
          WHERE id=? AND (invite=? OR (?='' AND EXISTS(
            SELECT 1 FROM club_invites WHERE club=? AND recipient=?)))`,
          key,
          nickname,
          row.id,
          code,
          code,
          row.id,
          key,
        ),
        q(
          'DELETE FROM club_invites WHERE club=? AND recipient=? AND EXISTS(SELECT 1 FROM club_members WHERE club=? AND person=?)',
          row.id,
          key,
          row.id,
          key,
        ),
      ])
      check(
        await q('SELECT 1 FROM club_members WHERE club=? AND person=?', row.id, key).first(),
        'That name is in use. Pick another name.',
      )
      return { id: row.id }
    }
    case 'socialClub': {
      const group = await membership(db, id, key)
      if (group.admin)
        group.invite = (await q('SELECT invite FROM poker_clubs WHERE id=?', id).first()).invite
      const [board, active] = await db.batch([
        q(
          `WITH totals AS (
          SELECT s.person,COUNT(*) games,SUM(s.hands) hands,SUM(s.wins) wins,SUM(s.net) net,
            MAX(s.biggest) biggest,SUM(s.titles) titles FROM club_nights n
          JOIN night_scores s ON n.id=s.night WHERE n.club=? GROUP BY s.person
        ) SELECT m.nickname AS name,m.person,v.avatar,m.person=? AS me,m.person=c.owner AS owner,COALESCE(t.games,0) games,
          COALESCE(t.hands,0) hands,COALESCE(t.wins,0) wins,COALESCE(t.net,0) net,
          COALESCE(t.biggest,0) biggest,COALESCE(t.titles,0) titles
          FROM club_members m JOIN poker_clubs c ON c.id=m.club LEFT JOIN totals t ON m.person=t.person
          LEFT JOIN player_avatars v ON v.person=m.person
          WHERE m.club=? ORDER BY wins DESC,hands ASC,m.nickname`,
          id,
          key,
          id,
        ),
        q(
          `SELECT n.room,n.opened,json_extract(r.state,'$.hand') AS hand,
          json_extract(r.state,'$.settings.locked') AS locked,json_array_length(r.state,'$.players') AS seats,
          json_extract(r.state,'$.settings.max') AS capacity
          FROM club_nights n JOIN rooms r ON n.room=r.code WHERE n.club=? AND n.opened>=?
          AND r.updated>=? AND json_extract(r.state,'$.club.night')=n.id
          ORDER BY n.opened DESC`,
          id,
          now - 7 * 86400000,
          now - 86400000,
        ),
      ])
      const members = await Promise.all(
        board.results.map(async ({ person, ...row }) => {
          if (group.admin && !row.owner) row.member = await memberRef(id, person, group.invite)
          return row
        }),
      )
      return { ...group, board: members, active: active.results }
    }
    case 'socialKick': {
      await owner()
      check(b.confirm === true, 'Confirm removing this member.')
      const target = await q(
        `SELECT m.person,c.invite FROM club_members m JOIN poker_clubs c ON c.id=m.club
        WHERE m.club=? AND m.nickname=? AND c.owner=? AND m.person<>c.owner`,
        id,
        name(b.name),
        key,
      ).first()
      const stale = 'Membership changed. Refresh the group and try again.'
      check(target && b.member === (await memberRef(id, target.person, target.invite)), stale)
      // Replace the shared code and revoke only this member's access in one transaction.
      const next = invite()
      const [, , removed] = await db.batch([
        q(
          `UPDATE poker_clubs SET invite=? WHERE id=? AND owner=? AND invite=? AND EXISTS(
          SELECT 1 FROM club_members WHERE club=? AND person=? AND nickname=?)`,
          next,
          id,
          key,
          target.invite,
          id,
          target.person,
          b.name,
        ),
        q(
          `DELETE FROM club_invites WHERE club=? AND recipient=? AND EXISTS(
          SELECT 1 FROM poker_clubs WHERE id=? AND owner=? AND invite=?)`,
          id,
          target.person,
          id,
          key,
          next,
        ),
        q(
          `DELETE FROM club_members WHERE club=? AND person=? AND person<>? AND EXISTS(
          SELECT 1 FROM poker_clubs WHERE id=? AND owner=? AND invite=?)`,
          id,
          target.person,
          key,
          id,
          key,
          next,
        ),
      ])
      check(removed.meta.changes, stale)
      return { ok: true }
    }
    case 'socialRotate':
      await owner()
      await q('UPDATE poker_clubs SET invite=? WHERE id=?', invite(), id).run()
      return { id }
    case 'socialLeave': {
      const member = await membership(db, id, key)
      if (member.admin) {
        check(b.confirm === true, 'Confirm closing this group.')
        await q('DELETE FROM poker_clubs WHERE id=? AND owner=?', id, key).run()
      } else await q('DELETE FROM club_members WHERE club=? AND person=?', id, key).run()
      return { ok: true }
    }
    case 'socialFriend': {
      const row = await q(
        'SELECT state FROM rooms WHERE code=? AND updated>=?',
        name(b.code, 6),
        now - 86400000,
      ).first()
      check(row, 'This room has expired.')
      const seats = JSON.parse(row.state).players
      const from = seats.find((p) => p.key === key),
        to = seats.find((p) => p.id === b.seat)
      check(from && to && !to.bot && to !== from, 'Choose another human at your table.')
      await canContact(db, key, to.key)
      const result = await q(
        `INSERT OR IGNORE INTO poker_friends(id,sender,recipient,sender_name,recipient_name)
        SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM poker_friends WHERE sender=? AND recipient=?)
        AND NOT EXISTS(${blockQuery})`,
        uuid(),
        key,
        to.key,
        from.name,
        to.name,
        to.key,
        key,
        key,
        to.key,
        to.key,
        key,
      ).run()
      check(
        result.meta.changes,
        'Already friends or a request is pending. Check Friends in the lobby.',
      )
      return { ok: true }
    }
    case 'socialAccept':
      check(
        (await q('UPDATE poker_friends SET accepted=1 WHERE id=? AND recipient=?', id, key).run())
          .meta.changes,
        'Request unavailable.',
      )
      return { ok: true }
    case 'socialRemove':
      await q(
        'DELETE FROM poker_friends WHERE id=? AND (sender=? OR recipient=?)',
        id,
        key,
        key,
      ).run()
      return { ok: true }
    case 'socialInvite': {
      await owner()
      const friend = await q(
        'SELECT sender,recipient FROM poker_friends WHERE id=? AND accepted=1 AND (sender=? OR recipient=?)',
        name(b.friend, 40),
        key,
        key,
      ).first()
      check(friend, 'Choose an accepted friend.')
      const to = friend.sender === key ? friend.recipient : friend.sender
      const result = await q(
        `INSERT OR IGNORE INTO club_invites SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM club_members WHERE club=? AND person=?)
        AND NOT EXISTS(${blockQuery})`,
        id,
        to,
        id,
        to,
        key,
        to,
        to,
        key,
      ).run()
      check(result.meta.changes, 'Already invited or already a member.')
      return { ok: true }
    }
    case 'socialDecline':
      await q('DELETE FROM club_invites WHERE club=? AND recipient=?', id, key).run()
      return { ok: true }
    default:
      throw new GameError('Unknown group action.')
  }
}

// Commit the score increments in the same transaction as the winning room version.
// A writer losing the version race cannot match the winning commit's random marker.
export function scoreUpdate(db, r, previous, keys) {
  const h = r.archive?.at(-1)
  if (!r.club || !h || h.hand === previous) return null
  const humans = h.seats.filter((s) => !s.bot)
  const champion = r.tournament?.final?.[0]?.id
  const counted = humans.length >= 2
  // Earlier eliminations can leave a human playing a bot for the title.
  if (
    !counted &&
    (!champion ||
      !humans.some((s) => s.id === champion) ||
      r.players.filter((p) => !p.bot).length < 2)
  )
    return null
  const deltas = humans.map((s) => [
    keys.get(s.id),
    Number(counted && s.won > 0),
    counted ? s.end - s.start : 0,
    counted ? s.won : 0,
    Number(champion === s.id),
  ])
  r.scoreCommit = uuid()
  return db
    .prepare(
      `INSERT INTO night_scores(night,person,hands,wins,net,biggest,titles)
    SELECT ?,json_extract(j.value,'$[0]'),?,json_extract(j.value,'$[1]'),json_extract(j.value,'$[2]'),json_extract(j.value,'$[3]'),json_extract(j.value,'$[4]')
    FROM json_each(?) j WHERE EXISTS(SELECT 1 FROM rooms WHERE code=? AND json_extract(state,'$.scoreCommit')=?)
      AND EXISTS(SELECT 1 FROM club_nights WHERE id=?)
    ON CONFLICT(night,person) DO UPDATE SET hands=hands+excluded.hands,wins=wins+excluded.wins,net=net+excluded.net,
      biggest=MAX(biggest,excluded.biggest),titles=titles+excluded.titles`,
    )
    .bind(
      r.club.night,
      Number(counted),
      JSON.stringify(deltas),
      r.code,
      r.scoreCommit,
      r.club.night,
    )
}
