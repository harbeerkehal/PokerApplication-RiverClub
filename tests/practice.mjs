import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
const url = new URL('/api/table', process.argv[2] || 'http://127.0.0.1:8792')
async function play(botLevel) {
  const token = randomBytes(32).toString('hex')
  let room
  async function api(op, extra = {}) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, code: room?.code, op, ...extra }),
      signal: AbortSignal.timeout(15000),
    })
    assert.equal(response.status, 200, op + ' ' + botLevel)
    room = await response.json()
  }
  await api('create', {
    name: 'Tester',
    practice: true,
    botCount: 1,
    settings: { small: 5, big: 10, max: 9, stack: 500, timer: 0, botLevel },
  })
  assert.equal(room.settings.botLevel, botLevel)
  assert.equal(room.players.length, 2)
  assert.deepEqual(room.players[1].cards, ['?', '?'])
  for (let i = 0; room.phase === 'playing' && i < 30; i++) {
    if (room.options) await api('act', { turn: room.turn, move: 'call' })
    else {
      await wait(1350)
      await api('sync')
    }
  }
  assert.equal(room.phase, 'result')
  assert.equal(room.history[0].coach, true)
  await api('botFolds', { value: true })
  assert.equal(room.showBotFolds, true)
  assert.equal(
    room.players.reduce((sum, x) => sum + x.stack, 0),
    1000,
  )
  assert.ok(!('reads' in room.players[1]))
  await api('configureBot', { id: room.players[1].id, level: 'expert', style: 'tricky' })
  await api('addBot', { level: 'beginner', style: 'tight' })
  await api('sync')
  assert.equal(room.players[1].style, 'tricky')
  assert.equal(room.players[1].level, 'expert')
  assert.equal(room.players[2].level, 'beginner')
  await api('leave')
  assert.ok(room.left)
  if (botLevel === 'beginner') {
    await api('create', {
      name: 'Viewer',
      practice: true,
      botCount: 1,
      settings: { small: 5, big: 10, max: 2, stack: 500, timer: 0, botLevel },
    })
    assert.deepEqual(room.players[1].cards, ['?', '?'])
    await api('act', { turn: room.turn, move: 'fold' })
    assert.equal(room.phase, 'result')
    assert.ok(room.players[1].bot && room.players[1].won > 0)
    assert.deepEqual(room.players[1].cards, ['?', '?'])
    await api('botWins', { value: true })
    const cards = room.players[1].cards
    assert.equal(cards.length, 2)
    assert.ok(!cards.includes('?'))
    const code = room.code
    await api('replay', { hand: 1 })
    assert.deepEqual(room.seats[1].cards, cards)
    await api('botWins', { code, value: false })
    assert.deepEqual(room.players[1].cards, ['?', '?'])
    await api('leave')
    await api('performance', { mode: 'solo' })
    assert.equal(room.totals.games, 2)
    assert.equal(room.totals.hands, 2)
    assert.equal(room.trend.at(-1).net, -5)
    const { game, hand } = room.trend.at(-1)
    await api('favoriteHand', { game, hand, value: true })
    await api('savedReplay', { game, hand })
    assert.equal(room.favorite, true)
    assert.deepEqual(room.seats[1].cards, ['?', '?'])
    await api('handLibrary', { favorites: true })
    assert.equal(room.hands.length, 1)
    assert.equal(room.hands[0].game, game)
    console.log('Passed guest practice stats and private favorites.')
    console.log('Passed hidden bot win, reveal, replay and hide.')
    await api('create', {
      name: 'Viewer',
      practice: true,
      showBotWins: true,
      botCount: 1,
      settings: { small: 5, big: 10, max: 2, stack: 500, timer: 0, botLevel },
    })
    await api('act', { turn: room.turn, move: 'fold' })
    await api('leave')
    await api('performance', { mode: 'solo' })
    const latest = room.trend.at(-1)
    const ref = { game: latest.game, hand: latest.hand }
    await api('savedReplay', ref)
    assert.ok(!room.seats[1].cards.includes('?'))
    await api('favoriteHand', { ...ref, value: true })
    await api('shareHand', { ...ref, value: true })
    await api('sharedHand', { link: room.link })
    assert.deepEqual(room.seats[1].cards, ['?', '?'])
    assert.equal(room.seats[1].rank, '')
    assert.deepEqual(room.seats[1].best, [])
    await api('favoriteHand', { ...ref, value: false })
    console.log('Passed private bot reveals staying out of shared replays.')
  }
  console.log(botLevel + ' practice, bot edits and cleanup passed')
}
await Promise.all(['beginner', 'intermediate', 'expert'].map(play))
