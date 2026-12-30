// Temporary identities, group and rooms. Never contacts an existing user.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
const url = new URL('/api/table', process.argv[2] || 'http://127.0.0.1:8792')
const tokens = Array.from({ length: 4 }, () => randomBytes(32).toString('hex'))
const settings = { small: 5, big: 10, stack: 200, timer: 0, max: 8 }
let code, id
async function api(i, op, extra = {}, expected = 200) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, code, token: tokens[i], ...extra }),
    signal: AbortSignal.timeout(15000),
  })
  const data = await res.json()
  assert.equal(res.status, expected, op + ': ' + (data.error || res.status))
  return data
}
const club = async (i = 0) => api(i, 'socialClub', { id })
const list = async (i) => api(i, 'socialList')
const close = async () => {
  for (const n of [1, 0]) await api(n, 'leave')
  code = undefined
}
try {
  id = (await api(0, 'socialCreate', { title: 'Private QA', name: 'A' })).id
  const g = await club()
  await api(2, 'socialClub', { id }, 400)
  await api(0, 'socialRotate', { id })
  await api(1, 'socialJoin', { invite: g.invite, name: 'B' }, 400)
  await api(1, 'socialJoin', { invite: (await club()).invite, name: 'B' })
  assert.equal((await club(1)).invite, undefined)
  assert.equal((await list(1)).groups.length, 1)
  await api(1, 'socialRotate', { id }, 400)
  const before = await club()
  const viewer = await club(1)
  assert.deepEqual(
    viewer.board.filter((p) => p.owner).map((p) => p.name),
    ['A'],
  )
  assert.ok(viewer.board.every((p) => !('person' in p) && !('member' in p)))
  const target = before.board.find((p) => p.name === 'B')
  assert.ok(target.member)
  assert.ok(before.board.every((p) => !('person' in p)))
  assert.ok(!before.board.find((p) => p.owner).member)
  const kick = { id, name: 'B', member: target.member, confirm: true }
  await api(2, 'socialJoin', { invite: before.invite, name: 'C' })
  await api(2, 'socialKick', kick, 400)
  await api(0, 'socialKick', { ...kick, name: 'A' }, 400)
  await api(0, 'socialKick', { ...kick, name: 'C' }, 400)
  await api(0, 'socialKick', { ...kick, confirm: false }, 400)
  assert.equal((await club()).invite, before.invite)
  await api(0, 'socialKick', kick)
  const after = await club(2)
  assert.deepEqual(
    after.board.map((p) => p.name),
    ['A', 'C'],
  )
  assert.equal((await list(1)).groups.length, 0)
  await api(1, 'socialClub', { id }, 400)
  await api(1, 'create', { settings, club: id }, 400)
  await api(1, 'socialJoin', { invite: before.invite, name: 'B' }, 400)
  await api(1, 'socialJoin', { invite: (await club()).invite, name: 'B' })
  await api(0, 'socialKick', kick, 400)
  await api(2, 'socialLeave', { id })
  console.log('Passed creator badge, creator-only removal, stale requests and invite replacement.')
  if (!process.argv.includes('--membership-only')) await testTables(kick)
} finally {
  if (id) await api(0, 'socialLeave', { id, confirm: true })
  if (code) for (const n of [1, 0]) await api(n, 'leave').catch(() => {})
}
assert.equal((await list(1)).groups.length, 0)
console.log('Temporary groups and rooms removed.')

async function testTables(kick) {
  for (let night = 1; night <= 2; night++) {
    const room = await api(0, 'create', { settings, club: id, name: 'fake' })
    code = room.code
    assert.equal(room.players[0].name, 'A')
    assert.equal((await club(1)).active[0].room, code)
    await api(2, 'join', { name: 'Outsider' }, 400)
    const guest = await api(1, 'join', { name: 'fake' })
    assert.equal(guest.players[1].name, 'B')
    if (night === 1) {
      await api(0, 'socialFriend', { seat: guest.me })
      const request = (await list(1)).friends[0]
      assert.equal(request.incoming, 1)
      await api(0, 'socialAccept', { id: request.id }, 400)
      await api(1, 'socialAccept', { id: request.id })
      assert.equal((await list(0)).friends[0].accepted, 1)
      const a = randomUUID(),
        b = randomUUID()
      const one = await api(0, 'voiceJoin', { session: a, relay: true })
      const two = await api(1, 'voiceJoin', { session: b, relay: true })
      assert.ok(
        one.voiceTicket && two.voiceTicket && !JSON.stringify(two).includes(one.voiceTicket),
      )
      await api(0, 'voiceSignal', { session: a, to: guest.me, receiver: b }, 400)
      await api(1, 'voiceMute', { session: b, muted: false })
      assert.equal((await api(0, 'sync')).players[1].voice.muted, false)
      await api(1, 'voiceLeave', { session: b })
      assert.equal((await api(0, 'sync')).players[1].voice, undefined)
      await api(0, 'voiceLeave', { session: a })
    }
    const r = await api(0, 'deal')
    await api(0, 'act', { turn: r.turn, move: 'fold' })
    await api(0, 'sync')
    const board = (await club(1)).board
    assert.equal(board[0].name, 'B')
    assert.equal(board[0].net, 5 * night)
    assert.equal(board[0].games, night)
    assert.equal(board[0].hands, night)
    assert.equal(board[0].wins, night)
    assert.equal(board[1].net, -5 * night)
    await close()
    assert.equal((await club()).active.length, 0)
  }
  const friend = (await list(0)).friends[0].id
  await api(1, 'socialLeave', { id })
  await api(0, 'socialInvite', { id, friend })
  assert.equal((await list(1)).invitations[0].id, id)
  await api(1, 'socialJoin', { id, name: 'B' })
  assert.equal((await club()).board[0].games, 2)
  const current = await club()
  assert.equal(current.board[1].owner, 1)
  await api(0, 'socialKick', { ...kick, member: current.board[0].member })
  assert.equal((await list(1)).friends.length, 1)
  await api(0, 'socialInvite', { id, friend })
  await api(1, 'socialJoin', { id, name: 'B' })
  assert.equal((await club()).board[0].games, 2)
  await api(0, 'socialRemove', { id: friend })
  assert.equal((await list(1)).friends.length, 0)
  const table = await api(1, 'create', { settings, club: id })
  code = table.code
  const creator = await api(0, 'join')
  await api(0, 'remove', { id: table.me }, 400)
  const hand = await api(1, 'deal')
  await api(1, 'remove', { id: creator.me }, 400)
  await api(1, 'act', { turn: hand.turn, move: 'fold' })
  await api(1, 'remove', { id: creator.me })
  assert.equal((await api(0, 'sync')).left, true)
  assert.equal((await club()).admin, 1)
  await api(1, 'leave')
  code = undefined
  console.log('Passed separate group creator and table host permissions.')
  console.log(
    'Passed two nights, cumulative scores, member access, friend consent, invitations, and private voice tickets.',
  )
}
