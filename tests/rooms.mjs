// HTTP integration test against a running preview or a deployment you control.
import assert from 'node:assert/strict'
const url = new URL('/api/table', process.argv[2] || 'http://127.0.0.1:8792')
const ids = Array.from({ length: 10 }, () =>
  Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'),
)
let code
async function api(i, op, extra = {}, expected = 200) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: ids[i], op, code, ...extra }),
    signal: AbortSignal.timeout(15000),
  })
  const data = await res.json()
  assert.equal(res.status, expected, data.error)
  return data
}
const created = await api(0, 'create', {
  name: 'Tester',
  settings: { small: 5, big: 10, stack: 500, max: 9, timer: 0 },
})
code = created.code
const players = [
  created,
  ...(await Promise.all([1, 2, 3].map((i) => api(i, 'join', { name: 'Seat ' + i })))),
]
const index = (id) => players.findIndex((p) => p.me === id)
const sync = () => api(0, 'sync')
assert.equal((await sync()).players.length, 4)
await api(2, 'deal', {}, 400)
const style = { felt: 'wine', back: 'blue', chips: 'ice' }
await api(1, 'appearance', { style }, 400)
await api(0, 'appearance', { style })
assert.deepEqual((await api(2, 'sync')).appearance, style)
await api(0, 'lock')
await api(4, 'join', { name: 'Late guest' }, 400)
await api(0, 'deal')
let r = await sync()
const seat = await api(2, 'sync')
assert.deepEqual(
  seat.cues.map((e) => e.kind),
  ['bet', 'bet', 'deal'],
)
assert.deepEqual(seat.cues, r.cues)
assert.equal(seat.players.filter((p) => p.cards[0] === '?').length, 3)
assert.deepEqual(
  seat.players.find((p) => p.id === players[2].me).cards,
  (await api(2, 'join')).players.find((p) => p.id === players[2].me).cards,
)
assert.equal((await api(9, 'sync')).left, true)
await api(1, 'chat', { message: 'Good luck!' })
await api(2, 'chat', { message: 'Have fun!' })
const messages = (await sync()).chat
assert.deepEqual(
  messages.map((m) => m.text),
  ['Good luck!', 'Have fun!'],
)
assert.deepEqual(
  messages.map((m) => m.seat),
  [players[1].me, players[2].me],
)
assert.ok(messages[0].seq < messages[1].seq)
for (let n = 0; r.phase === 'playing' && n < 20; n++)
  r = await api(index(r.actor), 'act', { move: 'call', turn: r.turn })
assert.equal(r.phase, 'result')
assert.equal(r.board.length, 5)
assert.deepEqual(
  r.cues.filter((e) => e.kind === 'board').map((e) => e.amount),
  [3, 4, 5],
)
assert.equal(
  r.cues.filter((e) => e.kind === 'collect').reduce((s, e) => s + e.amount, 0),
  r.pot,
)
assert.equal(
  r.players.reduce((s, p) => s + p.stack, 0),
  2000,
)
assert.equal(
  r.players.reduce((s, p) => s + p.stats.net, 0),
  0,
)
assert.ok(r.players.every((p) => p.stats.hands === 1 && p.best.length === (p.won ? 5 : 0)))
assert.equal(r.history.length, 1)
assert.ok(!('archive' in r) && !('record' in r))
await api(9, 'replay', { hand: 1 }, 404)
const replay = await api(2, 'replay', { hand: 1 })
assert.deepEqual(replay.board, r.board)
assert.equal(replay.seats.filter((s) => s.own).length, 1)
assert.deepEqual(
  replay.seats.map((s) => s.end),
  r.players.map((p) => p.stack),
)
assert.equal(replay.events.filter(([id]) => !id).length, 3)
console.log(
  'Passed shared design, statistics, winning five, replay authorization and playback data.',
)
for (let i = 3; i >= 0; i--) await api(i, 'leave')
await api(0, 'sync', {}, 404)
console.log(
  'Passed guest creation, concurrent joins, permissions, lock, privacy, reconnect, chat, showdown and cleanup.',
)
