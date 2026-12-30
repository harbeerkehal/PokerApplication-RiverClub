import test from 'node:test'
import assert from 'node:assert/strict'
import { create, command, evaluate, view, settle, tick } from '../lib/game.mjs'
import { replayFor } from '../lib/records.mjs'
import { currentHand } from '../lib/hands.mjs'
import { raiseTotal, frameAt } from '../lib/table-tools.mjs'
import { review } from '../lib/coach.mjs'
import { resultUpdate, publicReplay } from '../worker/performance.mjs'
import { sampleResults, trendPoints } from '../lib/performance.mjs'
import { scoreUpdate } from '../worker/clubs.mjs'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

test('shared hands expose only the owner and unfolded cards actually shown at showdown', () => {
  const record = {
    game: 'private',
    hand: 4,
    button: 1,
    board: [],
    pot: 80,
    showdown: true,
    summary: 'private rank',
    events: [
      [1, 'Fold', 0, false, 0, 0, false, 'private'],
      [0, 'Reveal', 0],
    ],
    seats: [
      { id: 1, own: true, folded: true, cards: ['As', 'Ac'], name: 'private' },
      {
        id: 2,
        bot: true,
        shown: true,
        folded: true,
        cards: ['Ks', 'Kc'],
        rank: 'private',
        best: ['Ks'],
      },
      {
        id: 3,
        folded: false,
        shown: true,
        cards: ['Js', 'Jd'],
        won: 80,
        best: ['Js'],
        rank: 'Pair',
      },
      { id: 4, shown: false, folded: false, cards: ['3d', '3s'], best: ['3s'], rank: 'private' },
      { id: 5, folded: false, cards: ['9c', '9d'], best: ['9c'], rank: 'private' },
    ],
  }
  const visible = publicReplay(record)
  const hidden = ['?', '?']
  assert.doesNotMatch(JSON.stringify(visible), /private|Ks|Kc|3d|3s|9c|9d/)
  assert.deepEqual(
    visible.seats.map((s) => s.cards),
    [['As', 'Ac'], hidden, ['Js', 'Jd'], hidden, hidden],
  )
  assert.deepEqual(frameAt(visible, 1).players[2].cards, hidden)
  assert.deepEqual(frameAt(visible, 2).players[2].cards, ['Js', 'Jd'])
  record.showdown = false
  record.seats[2].bot = true
  assert.doesNotMatch(JSON.stringify(publicReplay(record)), /private|Js|Jd|Pair/)
})
const settings = { small: 5, big: 10, stack: 1000, max: 9, timer: 30 }
test('live hand follows the board, including kickers, wheels and playing the board', () => {
  const pocket = ['Js', '3h']
  assert.equal(currentHand(pocket, []).label, 'Jack high')
  assert.equal(currentHand(['6s', '6d'], []).label, 'Pair of sixes')
  assert.equal(currentHand(pocket, ['Jc', 'Kd', '3d']).label, 'Two pair, jacks and threes')
  assert.equal(currentHand(pocket, ['Jc', 'Kd', '3d', 'Jh']).label, 'Full house, jacks over threes')
  assert.equal(
    currentHand(pocket, ['Jc', 'Kd', '3d', 'Jh', '3c']).label,
    'Full house, jacks over threes',
  )
  assert.equal(currentHand(pocket, ['Ad', 'Kd', 'Qd', 'Jd', 'Td']).label, 'Royal flush')
  assert.equal(currentHand(['Ah', '5d'], ['2c', '3d', '4d']).label, 'Five-high straight')
  assert.equal(
    currentHand(['Ac', '2c'], ['3c', '4c', '5c', 'Td', 'Ts']).label,
    'Five-high straight flush',
  )
  assert.equal(currentHand(['Ad', 'Kd'], ['2d', '5d', '7c']).category, 'High card')
  assert.equal(currentHand(['Ad', 'Kd'], ['2d', '5d', '7c', '9d']).label, 'Ace-high flush')
  assert.equal(currentHand(['?', '?'], ['2c', '3d', '4d']), null)
  assert.equal(currentHand([], []), null)
})
function room(n = 2) {
  const r = create('1', { name: 'One', settings }, 1000)
  for (let i = 2; i <= n; i++) command(r, String(i), { op: 'join', name: 'Player ' + i }, 1000)
  return r
}
const deal = (r) => command(r, '1', { op: 'deal' }, 1100)
const act = (r, move, amount) =>
  command(r, String(r.actor), { op: 'act', move, amount, turn: r.turn }, 1200)
test('relay tickets stay private and old peer signaling is disabled', () => {
  const r = room(3),
    session = crypto.randomUUID()
  assert.throws(() => command(r, '1', { op: 'voiceJoin', session }, 1200))
  command(r, '1', { op: 'voiceJoin', session, relay: true }, 1200)
  const ticket = r.players[0].voice.ticket
  assert.ok(ticket)
  for (const key of ['1', '2', '3']) {
    const data = view(r, key, 1400)
    assert.equal(data.players[0].voice.muted, true)
    assert.ok(!JSON.stringify(data).includes(ticket))
  }
  assert.throws(() => command(r, '1', { op: 'voiceSignal', session }, 1450))
  command(r, '1', { op: 'voiceJoin', relay: true, session: crypto.randomUUID() }, 1500)
  assert.notEqual(ticket, r.players[0].voice.ticket)
  assert.throws(() => command(r, '1', { op: 'voiceLeave', session }, 1500))
})
test('only the current host can see and decide unexpired requests', () => {
  const r = room(3)
  r.requests = [
    {
      id: 'q',
      state: 'pending',
      username: 'guest',
      via: 'One',
      key: 'private',
      friend: '1',
      until: 5000,
    },
  ]
  assert.deepEqual(view(r, '1', 1400).visitors, [{ id: 'q', username: 'guest', via: 'One' }])
  assert.deepEqual(view(r, '2', 1400).visitors, [])
  assert.throws(() => command(r, '2', { op: 'admit', id: 'q' }, 1500))
  command(r, '1', { op: 'pass', id: 2 }, 1550)
  assert.throws(() => command(r, '1', { op: 'deny', id: 'q' }, 1600))
  assert.throws(() => command(r, '2', { op: 'admit', id: 'q' }, 5100))
})
test('only settled human hands from a successful room write enter the dashboard once', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE rooms(code TEXT PRIMARY KEY,state TEXT);')
    db.exec(readFileSync(new URL('../drizzle/0004_personal_results.sql', import.meta.url), 'utf8'))
    db.exec(readFileSync(new URL('../drizzle/0005_personal_replays.sql', import.meta.url), 'utf8'))
    const adapter = {
      prepare: (sql) => ({
        bind:
          (...args) =>
          () =>
            db.prepare(sql).run(...args),
      }),
    }
    const r = room()
    r.code = 'ROOM'
    deal(r)
    const keys = new Map([
      [1, 'A'],
      [2, 'B'],
    ])
    assert.equal(resultUpdate(adapter, r, undefined, keys, 1200), null)
    act(r, 'fold')
    r.archive[0].seats[1].bot = true
    const lost = resultUpdate(adapter, r, undefined, keys, 1300)
    const write = resultUpdate(adapter, r, undefined, keys, 1400)
    db.prepare('INSERT INTO rooms VALUES (?,?)').run(r.code, JSON.stringify(r))
    for (const run of [...lost, ...write, ...write]) run()
    assert.equal(resultUpdate(adapter, r, 1, keys, 1500), null)
    const rows = db
      .prepare('SELECT person,played,solo,net,folded,actions,raises FROM personal_results')
      .all()
    assert.deepEqual(
      rows.map((x) => Object.values(x)),
      [['A', 1400, 1, -5, 1, 1, 0]],
    )
    const copies = db.prepare('SELECT * FROM personal_replays').all()
    assert.equal(copies.length, 1)
    assert.equal(copies[0].played, 1400)
    const copy = JSON.parse(copies[0].recording)
    assert.deepEqual(copy.seats[0].cards, r.players[0].cards)
    assert.deepEqual(copy.seats[1].cards, ['?', '?'])
    assert.equal(copy.seats[0].name, 'Seat 1')
    assert.ok(!('gameId' in copy))
    db.exec("DELETE FROM personal_results WHERE person='A'")
    assert.equal(db.prepare('SELECT count(*) n FROM personal_replays').get().n, 0)
  } finally {
    db.close()
  }
})
test('a partial graph preserves earlier results and sample filters isolate a game', () => {
  const now = Date.now()
  const { totals, trend } = sampleResults({ days: 0, mode: 'all' }, now)
  const points = trendPoints(totals, trend)
  assert.equal(points.length, 101)
  assert.ok(points[0].hands > 0)
  assert.equal(points.at(-1).net, totals.net)
  assert.equal(points.at(-1).rate, (totals.wins * 100) / totals.hands)
  const [g] = sampleResults({ days: 7, mode: 'tournament' }, now).games
  assert.ok(g.tournament && g.played >= now - 7 * 86400000)
  const single = sampleResults({ days: 0, mode: 'all', game: g.game }, now)
  assert.equal(single.totals.hands, g.hands)
  assert.equal(single.totals.net, g.net)
})
test('only a committed group result scores, and a mixed tournament can finish against a bot', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE rooms(code TEXT PRIMARY KEY,state TEXT);')
    db.exec(readFileSync(new URL('../drizzle/0001_poker_groups.sql', import.meta.url), 'utf8'))
    db.exec(
      "INSERT INTO poker_clubs VALUES ('g','Friday','A','secret'); INSERT INTO club_nights VALUES ('n','g','ROOM',1);",
    )
    const adapter = {
      prepare: (sql) => ({
        bind:
          (...args) =>
          () =>
            db.prepare(sql).run(...args),
      }),
    }
    const players = [
      { id: 1, start: 100, end: 120, won: 40 },
      { id: 2, start: 100, end: 80, won: 0 },
      { id: 3, bot: true },
    ]
    const r = {
      players,
      code: 'ROOM',
      club: { night: 'n' },
      archive: [{ hand: 1, seats: players }],
    }
    const keys = new Map([
      [1, 'A'],
      [2, 'B'],
    ])
    const commit = () =>
      db.prepare('INSERT OR REPLACE INTO rooms VALUES (?,?)').run(r.code, JSON.stringify(r))
    const lost = scoreUpdate(adapter, r, undefined, keys)
    const first = scoreUpdate(adapter, r, undefined, keys)
    commit()
    first()
    lost()
    assert.equal(scoreUpdate(adapter, r, 1, keys), null)
    r.archive.push({ hand: 2, seats: [players[0], players[2]] })
    assert.equal(scoreUpdate(adapter, r, 1, keys), null)
    r.tournament = { final: [{ id: 1 }] }
    const last = scoreUpdate(adapter, r, 1, keys)
    commit()
    last()
    assert.deepEqual(
      db
        .prepare('SELECT * FROM night_scores ORDER BY person')
        .all()
        .map((x) => [x.person, x.hands, x.wins, x.net, x.titles]),
      [
        ['A', 1, 1, 20, 1],
        ['B', 1, 0, -20, 0],
      ],
    )
  } finally {
    db.close()
  }
})
function tour(n = 2, plan = {}) {
  const r = room(n)
  command(
    r,
    '1',
    {
      op: 'settings',
      settings: { ...settings, tournament: { unit: 'hands', every: 2, increase: 50, ...plan } },
    },
    1000,
  )
  deal(r)
  return r
}
test('tournament locks roster and increases blinds at the next deal', () => {
  for (const t of [{ unit: 'years' }, { every: 0 }, { increase: 201 }])
    assert.throws(() => tour(2, t), /blind schedule/)
  const r = tour()
  assert.equal(r.tournament.level, 1)
  assert.throws(() => command(r, '3', { op: 'join', name: 'Late' }, 1150), /already started/)
  act(r, 'fold')
  for (const op of ['chips', 'addBot', 'remove', 'lock', 'settings'])
    assert.throws(() => command(r, '1', { op }, 1300), /fixed/)
  assert.throws(() => command(r, '1', { op: 'leave' }, 1300), /Sit out/)
  command(r, '1', { op: 'deal' }, 1400)
  assert.equal(r.tournament.level, 1)
  act(r, 'fold')
  command(r, '2', { op: 'away', value: true }, 1500)
  command(r, '1', { op: 'deal' }, 1600)
  assert.deepEqual([r.tournament.level, r.settings.small, r.settings.big], [2, 8, 15])
  assert.equal(r.players[1].cards.length, 2)
})
test('minute levels respect pauses and never interrupt a hand', () => {
  const r = tour(2, { unit: 'minutes', every: 1, increase: 100 })
  command(r, '1', { op: 'pause' }, 1500)
  command(r, '1', { op: 'pause' }, 121500)
  command(r, '1', { op: 'act', move: 'fold', turn: r.turn }, 121600)
  command(r, '1', { op: 'deal' }, 121700)
  assert.equal(r.tournament.level, 1)
  tick(r, 187000)
  assert.equal(r.settings.big, 10)
  if (r.phase === 'playing') act(r, 'fold')
  command(r, '1', { op: 'deal' }, 187100)
  assert.equal(r.settings.big, 20)
})
test('elimination order uses starting stacks, equal stacks tie, final blocks auto-deal', () => {
  const r = tour(4)
  r.settings.auto = true
  r.board = ['2c', '3h', '7d', '9d', 'Ks']
  const stacks = [1600, 1000, 700, 700]
  r.players.forEach((p, i) => {
    Object.assign(p, {
      stack: 0,
      cards: [
        ['Ad', 'Ah'],
        ['Qs', 'Qd'],
        ['Jh', 'Jc'],
        ['Th', 'Tc'],
      ][i],
      total: stacks[i],
    })
    r.record.seats[i].start = stacks[i]
  })
  r.pot = 4000
  settle(r, 2000)
  assert.deepEqual(
    r.tournament.final.map((p) => p.place),
    [1, 2, 3, 3],
  )
  assert.equal(r.tournament.final[0].stack, 4000)
  assert.equal(r.due, 0)
  assert.equal(tick(r, 20000), false)
  assert.throws(() => command(r, '1', { op: 'deal' }, 20000), /ended/)
  command(r, '2', { op: 'leave' }, 20100)
  assert.equal(r.tournament.final.length, 4)
})
test('short-stack tournament plays through to a single champion without rebuys', () => {
  const r = tour(6, { every: 1, increase: 100 })
  let now = 1300
  for (let i = 0; i < 600 && !r.tournament.final; i++) {
    if (r.phase === 'result') command(r, '1', { op: 'deal' }, now++)
    else if (r.actor) command(r, String(r.actor), { op: 'act', turn: r.turn, move: 'call' }, now++)
    else {
      now = r.due
      tick(r, now)
    }
    assert.ok(r.players.every((p) => !p.outHand || !p.stack))
  }
  assert.equal(r.tournament.final.length, 6)
  assert.equal(r.tournament.final[0].stack, 6000)
  assert.equal(r.players.filter((p) => p.outHand).length, 5)
})
test('an uncalled bot winner is visible only at hand end to the viewer who opted in', () => {
  const r = room(2)
  command(r, '1', { op: 'addBot', style: 'tight' }, 1000)
  const bot = r.players[2]
  const toggle = (value) => command(r, '1', { op: 'botWins', value }, 1250)
  toggle(true)
  deal(r)
  assert.deepEqual(view(r, '1', 1130).players[2].cards, ['?', '?'])
  act(r, 'call')
  act(r, 'call')
  command(r, bot.key, { op: 'act', move: 'call', turn: r.turn }, 1200)
  assert.equal(r.board.length, 3)
  act(r, 'fold')
  command(r, bot.key, { op: 'act', move: 'raise', amount: 30, turn: r.turn }, 1200)
  act(r, 'fold')
  assert.equal(r.phase, 'result')
  assert.equal(r.reveal, false)
  assert.ok(bot.won > 0)
  const one = view(r, '1', 1300),
    two = view(r, '2', 1300)
  assert.deepEqual(one.players[2].cards, bot.cards)
  assert.equal(one.players[2].best.length, 5)
  assert.deepEqual(one.players[1].cards, ['?', '?'])
  assert.deepEqual(two.players[2].cards, ['?', '?'])
  assert.deepEqual(two.players[2].best, [])
  assert.equal(two.players[2].rank, '')
  assert.equal(two.players[0].showBotWins, undefined)
  const replay = replayFor(r, '1', 1)
  assert.deepEqual(replay.seats[1].cards, ['?', '?'])
  assert.deepEqual(frameAt(replay, 0).players[2].cards, ['?', '?'])
  assert.deepEqual(frameAt(replay, 99).players[2].cards, bot.cards)
  assert.deepEqual(replayFor(r, '2', 1).seats[2].cards, ['?', '?'])
  toggle(false)
  assert.deepEqual(replayFor(r, '1', 1).seats[2].cards, ['?', '?'])
  assert.deepEqual(view(r, '1', 1300).players[2].cards, ['?', '?'])
})
test('the bot winner toggle cannot reveal a human who won by folds', () => {
  const r = room(2)
  command(r, '1', { op: 'addBot', style: 'tight' }, 1000)
  command(r, '1', { op: 'botWins', value: true }, 1000)
  deal(r)
  act(r, 'fold')
  act(r, 'raise', 40)
  command(r, r.players[2].key, { op: 'act', move: 'fold', turn: r.turn }, 1200)
  assert.ok(r.players[1].won)
  for (const index of [1, 2]) {
    assert.deepEqual(view(r, '1', 1300).players[index].cards, ['?', '?'])
    assert.deepEqual(replayFor(r, '1', 1).seats[index].cards, ['?', '?'])
  }
})
test('a reveal is opt-in per viewer, bot only and post-hand in the table and replay', () => {
  const r = room(3)
  command(r, '1', { op: 'addBot', style: 'tight' }, 1000)
  command(r, '1', { op: 'botFolds', value: true }, 1000)
  deal(r)
  const bot = r.players[3]
  command(r, bot.key, { op: 'act', move: 'fold', turn: r.turn }, 1150)
  assert.deepEqual(view(r, '1', 1150).players[3].cards, ['?', '?'])
  act(r, 'call')
  act(r, 'fold')
  act(r, 'call')
  while (r.phase === 'playing') act(r, 'call')
  const yes = view(r, '1', 1300),
    no = view(r, '3', 1300)
  assert.deepEqual(yes.players[3].cards, bot.cards)
  assert.deepEqual(no.players[3].cards, ['?', '?'])
  assert.deepEqual(yes.players[1].cards, ['?', '?'])
  const h = replayFor(r, '1', 1)
  assert.deepEqual(h.seats[1].cards, ['?', '?'])
  assert.deepEqual(h.seats[3].cards, bot.cards)
  assert.deepEqual(replayFor(r, '3', 1).seats[3].cards, ['?', '?'])
  assert.deepEqual(frameAt(h, h.events.length).players[3].cards, ['?', '?'])
  assert.deepEqual(frameAt(h, h.events.length + 1).players[3].cards, bot.cards)
  assert.deepEqual(review(h), [])
  assert.equal(yes.history[0].coach, false)
  command(r, '1', { op: 'botFolds', value: false }, 1400)
  assert.deepEqual(replayFor(r, '1', 1).seats[3].cards, ['?', '?'])
})
test('instant reveal is restricted to folded bots at a solo table, even if another human joins', () => {
  const r = create(
    'solo',
    {
      name: 'Human',
      settings,
      practice: true,
      botCount: 2,
      showBotFolds: true,
      instantFolds: true,
    },
    1000,
  )
  const [me, bot, other] = r.players
  const hidden = ['?', '?']
  command(r, me.key, { op: 'act', move: 'call', turn: r.turn }, 1050)
  assert.deepEqual(view(r, me.key, 1050).players[1].cards, hidden)
  command(r, bot.key, { op: 'act', move: 'fold', turn: r.turn }, 1100)
  assert.equal(r.phase, 'playing')
  assert.deepEqual(view(r, me.key, 1100).players[1].cards, bot.cards)
  assert.deepEqual(view(r, me.key, 1100).players[2].cards, hidden)
  command(r, 'guest', { op: 'join', name: 'Guest', bot: true }, 1101)
  command(r, 'guest', { op: 'botFolds', value: true, instant: true }, 1102)
  assert.deepEqual(view(r, me.key, 1103).players[1].cards, hidden)
  assert.deepEqual(view(r, 'guest', 1103).players[0].cards, hidden)
  assert.deepEqual(view(r, 'guest', 1103).players[1].cards, hidden)
  command(r, other.key, { op: 'act', move: 'fold', turn: r.turn }, 1200)
  assert.deepEqual(view(r, 'guest', 1201).players[0].cards, hidden)
  assert.deepEqual(view(r, 'guest', 1201).players[2].cards, other.cards)
})
test('coaching uses only cards available at decision time', () => {
  const r = create('user', { name: 'Guest', settings, practice: true, botCount: 1 }, 1000)
  const action = (move) =>
    command(r, r.players.find((p) => p.id === r.actor).key, { op: 'act', turn: r.turn, move }, 1100)
  while (r.phase === 'playing') action('call')
  const h = replayFor(r, 'user', 1)
  const steps = review(h)
  assert.deepEqual(
    steps.map((x) => x.board.length),
    [0, 3, 4, 5],
  )
  assert.equal(steps[0].need, '25%')
  h.seats[1].cards = ['?', '?']
  assert.deepEqual(review(h), steps)
  h.board.reverse()
  assert.deepEqual(review(h)[0], steps[0])
})
test('reactions are public, rate-limited and separate from chat', () => {
  const r = room()
  command(r, '1', { op: 'react', index: 4 }, 1200)
  assert.deepEqual(view(r, '2', 1200).players[0].reaction, { index: 4, at: 1200 })
  assert.throws(() => command(r, '1', { op: 'react', index: 0 }, 1400), /moment/)
  assert.throws(() => command(r, '2', { op: 'react', index: 99 }, 1400), /reaction/)
  assert.equal(r.chat.length, 0)
})
test('chat identifies senders and orders simultaneous messages in existing rooms', () => {
  const r = room()
  r.chat.push({ name: 'One', text: 'old', time: 1100 })
  const say = (key, message, now) => command(r, key, { op: 'chat', message }, now)
  say('1', 'Hi', 1100)
  say('2', 'Hi back', 1100)
  const messages = view(r, '2', 1100).chat
  assert.deepEqual(
    messages.map((m) => m.seq ?? m.time),
    [1100, 1101, 1102],
  )
  assert.deepEqual(
    messages.map((m) => m.seat),
    [undefined, 1, 2],
  )
  assert.throws(() => say('2', 'again', 1200), /moment/)
  for (let n = 0; n < 50; n++) say('1', 'Message ' + n, 2000 + 1000 * n)
  assert.equal(r.chat.length, 50)
  assert.equal(r.chat.at(-1).text, 'Message 49')
  assert.ok(r.chat.every((m) => !('key' in m)))
})
test('hand order, wheel, kickers and full houses', () => {
  const hands = [
    'As 2h 4h 7d 8c',
    'As Ah 3d 7c 5h',
    '3s 3d 4c 4h 8d',
    '5h 5d 5c 3h 2c',
    'As 2d 3c 4s 5d',
    '2s 3s 4s 5s 6d',
    '2c 4c 6c 8c Tc',
    '2s 2c 2h 3c 3h',
    'As Ac Ad Qs Qd Qh 2d',
    '2s 2c 2d 2h 3c',
    'As 2s 3s 4s 5s',
    'Ts Js Qs Ks As',
  ].map((h) => evaluate(h.split(' ')).score)
  assert.deepEqual(
    hands,
    [...new Set(hands)].sort((a, b) => a - b),
  )
  assert.ok(
    evaluate(['As', 'Kd', 'Js', 'Jd', '4c']).score > evaluate(['As', 'Qd', 'Js', 'Jd', '9c']).score,
  )
})
test('heads up, security boundaries, blinds and rotation', () => {
  const r = room()
  assert.throws(() => command(r, '2', { op: 'deal' }, 1100))
  deal(r)
  assert.equal(r.actor, 1)
  assert.equal(r.pot, 15)
  const v = view(r, '1', 1100)
  assert.deepEqual(v.players[1].cards, ['?', '?'])
  assert.ok(!('deck' in v) && v.players.every((p) => !('key' in p)))
  assert.throws(() => command(r, '2', { op: 'act', turn: 1, move: 'call' }, 1200))
  assert.throws(() => act(r, 'raise', 12))
  act(r, 'call')
  act(r, 'call')
  assert.equal(r.actor, 2)
  assert.equal(r.board.length, 3)
  act(r, 'raise', 25)
  act(r, 'fold')
  assert.equal(r.players[1].stack, 1010)
  assert.equal(r.pot, 20)
  assert.deepEqual(view(r, '1', 1200).players[1].cards, ['?', '?'])
  deal(r)
  assert.equal(r.button, 2)
})
test('short all-in does not reopen a raise', () => {
  const r = room(3)
  r.players[2].stack = 35
  deal(r)
  act(r, 'raise', 30)
  act(r, 'call')
  act(r, 'raise', 35)
  assert.equal(view(r, '1', 1100).options.canRaise, false)
  assert.throws(() => act(r, 'raise', 55))
  act(r, 'call')
  act(r, 'call')
  assert.equal(r.street, 'Flop')
})
test('side pots, uncalled return and odd chip left of dealer', () => {
  const r = room(3)
  deal(r)
  r.board = ['2c', '3h', '7d', '9d', 'Ks']
  r.players.forEach((p, i) =>
    Object.assign(p, {
      stack: 0,
      cards: [
        ['Ad', 'Ah'],
        ['Qs', 'Qd'],
        ['Jh', 'Jc'],
      ][i],
      total: [50, 100, 200][i],
    }),
  )
  r.pot = 350
  settle(r, 1100)
  assert.deepEqual(
    r.players.map((p) => p.stack),
    [150, 100, 100],
  )
  assert.equal(r.pot, 250)
  assert.deepEqual(
    r.players.map((p) => p.best.length),
    [5, 5, 0],
  )
  assert.deepEqual(r.players[0].best, ['7d', '9d', 'Ks', 'Ad', 'Ah'])
  assert.deepEqual(r.players[1].best, ['7d', '9d', 'Ks', 'Qs', 'Qd'])
  r.board = ['As', 'Ks', 'Qs', 'Js', 'Ts']
  r.players.forEach((p, i) => Object.assign(p, { total: 5, stack: 0, won: 0, fold: i === 2 }))
  settle(r, 1200)
  assert.deepEqual(
    r.players.map((p) => p.stack),
    [7, 8, 0],
  )
  assert.deepEqual(r.players[0].best, r.board)
  assert.deepEqual(r.players[1].best, r.board)
})
test('presets raise by a fraction of the pot after calling and respect legal limits', () => {
  const o = { price: 40, call: 30, min: 70, max: 150 }
  assert.deepEqual(
    [0.25, 0.5, 0.75, 1].map((n) => raiseTotal(90, o, n)),
    [70, 100, 130, 150],
  )
  assert.equal(raiseTotal(20, { ...o, min: 55, max: 55 }, 0.25), 55)
  assert.equal(raiseTotal(50, { price: 0, call: 0, min: 10, max: 70 }, 0.25), 13)
})
test('replays reconstruct each step, hide folded cards and protect private records', () => {
  const r = room(3)
  deal(r)
  assert.equal(replayFor(r, '1', 1), null)
  assert.ok(!('record' in view(r, '1', 1100)))
  act(r, 'fold')
  act(r, 'raise', 30)
  while (r.phase === 'playing') act(r, 'call')
  const live = view(r, '2', 1210)
  assert.ok(!('archive' in live) && !('record' in live))
  assert.equal(live.history.length, 1)
  assert.equal(replayFor(r, 'unseated', 1), null)
  const h = replayFor(r, '2', 1)
  assert.deepEqual(h.seats[0].cards, ['?', '?'])
  assert.deepEqual(replayFor(r, '1', 1).seats[0].cards, r.players[0].cards)
  assert.ok(h.seats.every((p) => !('key' in p) && !('reads' in p)))
  const first = frameAt(h, 0),
    last = frameAt(h, h.events.length + 1)
  assert.deepEqual(first.players[2].cards, ['?', '?'])
  assert.deepEqual(first.players[1].cards, r.players[1].cards)
  assert.equal(first.pot, 0)
  assert.deepEqual(last.board, r.board)
  assert.deepEqual(
    last.players.map((p) => p.stack),
    r.players.map((p) => p.stack),
  )
  assert.equal(last.pot, 60)
  assert.equal(frameAt(h, 2).pot, 15)
  assert.equal(frameAt(h, 3).players[0].fold, true)
  assert.equal(frameAt(h, 4).pot, 40)
  assert.equal(frameAt(h, 6).board.length, 3)
  assert.deepEqual(frameAt(h, 4).board, [])
  assert.equal(r.players[1].stats.raises, 1)
  assert.equal(
    r.players.reduce((n, p) => n + p.stats.net, 0),
    0,
  )
  assert.ok(last.players.filter((p) => p.won).every((p) => p.best.length === 5))
})
test('uncontested replay hides an unshown hand, stack resets never count as winnings', () => {
  const r = room()
  deal(r)
  act(r, 'raise', 150)
  act(r, 'fold')
  const h = replayFor(r, '2', 1)
  assert.equal(h.pot, 20)
  assert.deepEqual(h.seats[0].cards, ['?', '?'])
  assert.deepEqual(r.players[0].stats, {
    hands: 1,
    wins: 1,
    net: 10,
    biggest: 20,
    raises: 1,
    actions: 1,
  })
  assert.equal(r.players[0].best.length, 0)
  command(r, '1', { op: 'show' }, 1300)
  assert.deepEqual(replayFor(r, '2', 1).seats[0].cards, r.players[0].cards)
  command(r, '1', { op: 'chips', id: 1, amount: 5000 }, 1400)
  assert.equal(r.players[0].stats.net, 10)
  command(r, '1', { op: 'remove', id: 2 }, 1500)
  assert.equal(r.departed[0].stats.net, -10)
  assert.equal(replayFor(r, '2', 1), null)
  command(r, '2', { op: 'join', name: 'Back' }, 1600)
  assert.deepEqual(replayFor(r, '2', 1).seats[1].cards, ['?', '?'])
})
test('recorded runouts reveal at all-in, 25 replays retained independently of session totals', () => {
  const r = room()
  deal(r)
  act(r, 'raise', 1000)
  act(r, 'call')
  while (r.phase === 'playing') tick(r, r.due)
  const h = replayFor(r, '1', 1)
  assert.deepEqual(frameAt(h, 4).players[1].cards, ['?', '?'])
  assert.deepEqual(frameAt(h, 5).players[1].cards, r.players[1].cards)
  for (const p of r.players) p.stack = 1000
  for (let i = 0; i < 26; i++) {
    deal(r)
    act(r, 'fold')
  }
  assert.equal(r.archive.length, 25)
  assert.equal(r.players[0].stats.hands, 27)
  assert.equal(replayFor(r, '1', 1), null)
})
test('only hosts set shared designs, unknown choices rejected', () => {
  const r = room()
  const op = { op: 'appearance', style: { felt: 'wine', back: 'blue', chips: 'ice' } }
  assert.throws(() => command(r, '2', op, 1100), /Host/)
  command(r, '1', op, 1100)
  assert.deepEqual(view(r, '2', 1200).appearance, op.style)
  op.style.felt = 'invalid'
  assert.throws(() => command(r, '1', op, 1250), /design/)
})
test('pause freezes clock, timeout folds, locks, returns and transfers', () => {
  const r = room()
  command(r, '1', { op: 'lock' }, 1000)
  assert.throws(() => command(r, '3', { op: 'join', name: 'L' }, 1000))
  deal(r)
  command(r, '1', { op: 'pause' }, 1200)
  assert.equal(tick(r, 32000), false)
  command(r, '1', { op: 'pause' }, 32000)
  command(r, '2', { op: 'sync' }, 61000)
  assert.equal(r.actor, 1)
  command(r, '2', { op: 'sync' }, 62000)
  assert.equal(r.phase, 'result')
  assert.ok(r.players[0].away)
  command(r, '2', { op: 'claim' }, 80000)
  assert.equal(r.host, 2)
  command(r, '1', { op: 'join' }, 81000)
  assert.equal(r.players.length, 2)
})
test('800 simulated tables conserve chips through legal betting and all-in runouts', () => {
  let seed = 49373
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 800; i++) {
    const r = room(2 + (i % 8))
    for (const p of r.players) p.stack = 1 + Math.floor(rand() * 350)
    const chips = () => r.players.reduce((a, p) => a + p.stack, 0)
    const total = chips()
    deal(r)
    let n = 0
    while (r.phase === 'playing') {
      assert.ok(++n < 200)
      assert.equal(chips() + r.pot, total)
      if (!r.actor) {
        tick(r, r.due)
        continue
      }
      const o = view(r, String(r.actor), 1200).options
      if (o.canRaise && rand() < 0.27) act(r, 'raise', rand() < 0.35 ? o.max : o.min)
      else act(r, rand() < 0.18 ? 'fold' : 'call')
    }
    assert.equal(chips(), total)
    assert.ok(r.players.every((p) => p.stack >= 0))
    const cards = r.players.flatMap((p) => p.cards).concat(r.board)
    assert.equal(cards.length, new Set(cards).size)
  }
})
