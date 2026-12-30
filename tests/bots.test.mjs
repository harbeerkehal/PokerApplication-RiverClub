import test from 'node:test'
import assert from 'node:assert/strict'
import { botState, decide, encode, equity, rank } from '../lib/bots.mjs'
import { create, command, view, evaluate, tick } from '../lib/game.mjs'
import { difficulties } from '../lib/bot-options.mjs'

function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
}
const settings = { small: 5, big: 10, max: 9, stack: 1000, timer: 0 }
const state = {
  level: 'expert',
  style: 'balanced',
  pot: 200,
  big: 10,
  position: 1,
  cards: ['2s', '3s'],
  board: ['Ac', 'Kd', '9c', '7h', '4s'],
  opponents: [{ stack: 900, bet: 100 }],
  options: { call: 100, max: 1000, min: 200, price: 100, canRaise: true },
}
test('simulation hand order agrees with showdown, including tied hands', () => {
  const rng = random(4532)
  const deck = [...'23456789TJQKA'].flatMap((x) => [...'schd'].map((y) => x + y))
  const hands = [
    'As 2s 3s 4s 5s',
    '2h 3s 4c 5h Ad',
    'Ac Ad As 5c 5h 5s 3s',
    'Js Kd Qc Ts Ac 2h 8s',
    '5s 5c 4h 4d 2s 2d As',
    'Ac Ad As Ah 3d 4s 5c',
    'Ts Js Qs Ks As',
  ].map((x) => x.split(' '))
  for (let i = 0; i < 5000; i++) {
    for (let k = 0; k < 7; k++) {
      const j = k + Math.floor(rng() * (52 - k))
      ;[deck[k], deck[j]] = [deck[j], deck[k]]
    }
    hands.push(deck.slice(0, 5 + (i % 3)))
  }
  const results = hands
    .map((cards) => {
      const [a, b, ...board] = cards.map(encode)
      return [evaluate(cards).score, rank(board, a, b), cards]
    })
    .sort((a, b) => a[0] - b[0])
  for (let i = 1; i < results.length; i++) {
    const [x, y] = results[i - 1],
      [u, v] = results[i]
    assert.equal(Math.sign(x - u), Math.sign(y - v), JSON.stringify(results.slice(i - 1, i + 1)))
  }
})
test('strong hands raise, air folds to pressure, free checks never fold', () => {
  for (const { id: level } of difficulties) {
    const rng = random(35)
    let raises = 0,
      folds = 0
    for (let i = 0; i < 80; i++) {
      const strong = decide(
        { ...state, level, board: ['As', 'Ks', 'Qs', '4c', '2h'], cards: ['Js', 'Ts'] },
        rng,
      )
      if (strong.move === 'raise') raises++
      assert.notEqual(strong.move, 'fold')
      if (decide({ ...state, level }, rng).move === 'fold') folds++
      assert.notEqual(
        decide({ ...state, level, options: { ...state.options, call: 0 } }, rng).move,
        'fold',
      )
    }
    assert.ok(raises > 20 && folds > 65, level)
  }
})
test('equity splits ties, expert narrows ranges after aggression', () => {
  const a = encode('7d'),
    b = encode('7c'),
    board = ['As', 'Ks', 'Qs', 'Js', 'Ts'].map(encode)
  const seats = Array(3).fill(state.opponents[0])
  assert.equal(equity(board, a, b, seats, true, random(1)), 0.25)
  assert.deepEqual(decide({ ...state, board: ['As', 'Ks', 'Qs', 'Js', 'Ts'] }, random(1)), {
    move: 'call',
  })
  const sample = (line) =>
    Array.from({ length: 25 }, (_, i) => equity([], a, b, [{ line }], true, random(i))).reduce(
      (a, x) => a + x,
    ) / 25
  assert.ok(sample({ pre: 0 }) > sample({ pre: 1.9 }) + 0.08)
})
test('pot odds, position, style and observed folds change decisions', () => {
  const counts = (s, move) => {
    const rng = random(74)
    return Array.from({ length: 180 }, () => decide(s, rng)).filter((x) => x.move === move).length
  }
  const pair = {
    ...state,
    board: ['Ac', 'Kc', '9c', '7h', '4c'],
    cards: ['7s', '3s'],
    level: 'intermediate',
  }
  const costly = { ...pair, options: { ...pair.options, call: 190, price: 190, min: 380 } }
  assert.ok(counts(costly, 'fold') > counts({ ...pair, pot: 1000 }, 'fold') + 40)
  const check = { ...state, options: { call: 0, price: 0, min: 10, max: 900, canRaise: true } }
  const sticky = { ...check, opponents: [{ stack: 900, bet: 0, reads: { faced: 25, folds: 1 } }] }
  const scared = { ...check, opponents: [{ stack: 900, bet: 0, reads: { faced: 25, folds: 22 } }] }
  assert.ok(counts(scared, 'raise') > counts(sticky, 'raise') + 30)
  assert.ok(counts(check, 'raise') > counts({ ...check, position: 0 }, 'raise'))
  assert.ok(
    counts({ ...check, style: 'aggressive' }, 'raise') >
      counts({ ...check, style: 'tight' }, 'raise'),
  )
})
test('host controls, inherited defaults, hidden cards and legacy rooms', () => {
  const r = create('a', { settings, name: 'Host' }, 1)
  const send = (op, opts = {}, key = 'a') => command(r, key, { op, ...opts }, 2)
  send('join', { name: 'Guest' }, 'b')
  assert.throws(() => send('addBot', { style: 'tight' }, 'b'), /Host only/)
  send('addBot', { style: 'tricky' })
  const p = r.players[2]
  assert.throws(() => send('configureBot', { id: p.id, level: 'genius', style: 'tight' }), /valid/)
  assert.throws(() => send('configureBot', { id: 1, style: 'tight' }), /Choose a bot/)
  assert.throws(() => create('a', { settings, name: 'A', practice: true, botCount: 9 }, 1))
  send('settings', { settings: { ...settings, botLevel: 'expert' } })
  send('deal')
  assert.throws(() => send('configureBot', { id: p.id, style: 'tight' }), /finish/)
  send('act', { turn: r.turn, move: 'raise', amount: 30 })
  const before = structuredClone(botState(r, p, { call: 20 }))
  assert.equal(before.level, 'expert')
  assert.ok(before.opponents.some((o) => o.line?.pre > 0))
  r.players[0].cards = ['As', 'Ad']
  r.deck.reverse()
  assert.deepEqual(botState(r, p, { call: 20 }), before)
  const publicSeat = view(r, 'b', 2).players[0]
  assert.deepEqual(publicSeat.cards, ['?', '?'])
  assert.ok(!('line' in publicSeat) && !('reads' in publicSeat))
  delete r.settings.botLevel
  delete p.style
  assert.equal(botState(r, p, { call: 20 }).level, 'intermediate')
})
test('mixed seats complete 120 practice hands and conserve chips', () => {
  for (let i = 0; i < 120; i++) {
    const n = (i % 8) + 1,
      botLevel = difficulties[i % 3].id
    let now = 1
    const r = create(
      'a',
      { settings: { ...settings, botLevel }, name: 'A', practice: true, botCount: n },
      now,
    )
    for (let j = 0; r.phase === 'playing' && j < 140; j++) {
      if (r.actor === 1) command(r, 'a', { op: 'act', move: 'call', turn: r.turn }, now)
      else {
        now = r.due
        assert.ok(tick(r, now))
      }
    }
    assert.equal(r.phase, 'result')
    assert.equal(
      r.players.reduce((sum, x) => sum + x.stack, 0),
      settings.stack * (n + 1),
    )
  }
})
