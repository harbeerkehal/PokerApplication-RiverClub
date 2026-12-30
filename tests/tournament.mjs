// Exercises shared tournament state using disposable guest seats.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
const url = new URL('/api/table', process.argv[2] || 'http://127.0.0.1:8792')
const tokens = Array.from({ length: 3 }, () => randomBytes(32).toString('hex'))
let code
async function api(i, op, extra = {}, status = 200) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, token: tokens[i], op, ...extra }),
    signal: AbortSignal.timeout(15000),
  })
  const data = await response.json()
  assert.equal(response.status, status, op + ' ' + (data.error || ''))
  return data
}
const settings = {
  small: 5,
  big: 10,
  stack: 20,
  max: 4,
  timer: 0,
  tournament: { unit: 'hands', every: 1, increase: 100 },
}
let r = await api(0, 'create', { name: 'Host', settings })
code = r.code
await api(1, 'join', { name: 'Guest' })
await api(0, 'deal')
await api(2, 'join', { name: 'Late' }, 400)
await api(1, 'react', { index: 3 })
r = await api(0, 'botFolds', { value: true })
assert.equal(r.players[1].reaction.index, 3)
assert.deepEqual(r.players[1].cards, ['?', '?'])
r = await api(0, 'act', { turn: r.turn, move: 'fold' })
await api(0, 'chips', { id: r.me, amount: 500 }, 400)
await api(1, 'botFolds', { value: true })
assert.deepEqual((await api(1, 'replay', { hand: 1 })).seats[0].cards, ['?', '?'])
assert.equal(r.history[0].coach, false)
r = await api(0, 'deal')
assert.equal(r.settings.big, 20)
for (let i = 0; i < 80 && !r.tournament.final; i++) {
  if (r.phase === 'result') r = await api(0, 'deal')
  else if (r.actor) r = await api(r.actor - 1, 'act', { move: 'call', turn: r.turn })
  else {
    await wait(1520)
    r = await api(0, 'sync')
  }
}
assert.deepEqual(
  r.tournament.final.map((p) => p.stack),
  [40, 0],
)
assert.deepEqual(
  r.tournament.final.map((p) => p.place),
  [1, 2],
)
await api(0, 'deal', {}, 400)
await api(1, 'leave')
await api(0, 'leave')
await api(0, 'sync', {}, 404)
const results = await api(0, 'performance', { mode: 'tournament' })
assert.equal(results.totals.hands, r.hand)
assert.equal(results.totals.games, 1)
assert.equal(results.totals.net, r.players[0].stack - settings.stack)
console.log(
  'Passed guest reactions, private folds, blind increase, elimination, standings and cleanup.',
)
