// Disposable accounts and a guest host. No real usernames, credentials or tables.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
const url = new URL('/api/table', process.argv[2] || 'http://127.0.0.1:8792')
const random = () => randomBytes(32).toString('hex')
const seats = [0, 1, 2].map(() => ({
  username: 'rc' + random().slice(0, 12),
  password: random(),
  token: random(),
}))
const settings = { small: 5, big: 10, stack: 200, timer: 0, max: 8 }
let code, club
async function api(i, op, extra = {}, expected = 200, cookie = seats[i].cookie) {
  const p = seats[i]
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({
      op,
      code,
      ...(cookie ? { account: p.username } : { token: p.token }),
      ...extra,
    }),
    signal: AbortSignal.timeout(20000),
  })
  const data = await res.json()
  assert.equal(res.status, expected, op + ' ' + (data.error || res.status))
  const set = res.headers.get('set-cookie')
  if (set) {
    p.cookie = set.split(';')[0].split('=')[1] ? set.split(';')[0] : null
    assert.ok(set.includes('HttpOnly') && set.includes('SameSite=Strict'))
    if (url.protocol === 'https:') assert.ok(set.includes('Secure') && set.startsWith('__Host-'))
  }
  return data
}
async function publicHand(link, status = 200) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'sharedHand', link }),
  })
  assert.equal(res.status, status)
  assert.match(res.headers.get('cache-control'), /no-store/)
  return res.json()
}
const list = async (i) => (await api(i, 'socialList')).friends
const friend = async () => (await list(1))[0]
const login = (i) =>
  api(i, 'authLogin', { username: seats[i].username.toUpperCase(), password: seats[i].password })
const close = async () => {
  for (const i of [1, 0, 2]) await api(i, 'leave').catch(() => {})
  code = null
}
try {
  for (const i of [0, 1]) {
    const { username, password } = seats[i]
    await api(i, 'authRegister', { username, password: 'short' }, 400)
    await api(i, 'authRegister', { username, password })
    seats[i].registered = true
    assert.ok(seats[i].cookie)
    assert.equal((await api(i, 'socialList', {}, 200, null)).groups.length, 0)
  }
  club = (await api(0, 'socialCreate', { title: 'QA', name: 'Seat' })).id
  assert.equal((await api(0, 'socialList', {}, 200, null)).groups.length, 0)
  const prior = seats[1].cookie
  await api(1, 'avatarSet', { avatar: 'Cat.Fake.Classic' }, 400)
  await api(1, 'avatarSet', { avatar: 'Cat.Honey.Shades' })
  await api(1, 'authLogout')
  await api(1, 'socialList', {}, 401, prior)
  await api(1, 'authLogin', { username: seats[1].username, password: random() }, 400)
  await login(1)
  assert.equal((await api(1, 'avatarGet')).avatar, 'Cat.Honey.Shades')
  const earlier = seats[1].cookie
  await api(1, 'authChange', { password: seats[1].password, next: (seats[1].password = random()) })
  await api(1, 'socialList', {}, 401, earlier)
  console.log('Passed guest isolation, password login, cookie flags and session revocation.')
  await api(0, 'socialAdd', { username: seats[1].username })
  const { id } = await friend()
  code = (await api(2, 'create', { name: 'Host', settings })).code
  await api(0, 'join', { name: 'Friend' })
  assert.ok(!(await friend()).atTable)
  await api(1, 'friendRequest', { id }, 400)
  await api(1, 'socialAccept', { id })
  await api(0, 'socialVisibility', { visible: false })
  assert.ok(!(await friend()).atTable)
  await api(0, 'socialVisibility', { visible: true })
  assert.equal((await friend()).status, 'open')
  assert.ok(!JSON.stringify(await friend()).includes(code))
  await api(1, 'friendEnter', { id }, 400)
  await api(1, 'friendRequest', { id })
  assert.equal((await friend()).status, 'pending')
  assert.equal((await api(0, 'sync')).visitors.length, 0)
  const req = (await api(2, 'sync')).visitors[0]
  assert.equal(req.username, seats[1].username)
  await api(0, 'admit', { id: req.id }, 400)
  await api(2, 'deny', { id: req.id })
  assert.equal((await friend()).status, 'denied')
  await api(1, 'friendEnter', { id }, 400)
  await close()
  assert.ok(!(await friend()).atTable)
  code = (await api(0, 'create', { settings, club })).code
  assert.equal((await friend()).status, 'members')
  await api(1, 'friendRequest', { id }, 400)
  await close()
  code = (await api(2, 'create', { name: 'Host', settings })).code
  await api(0, 'join', { name: 'Friend' })
  await api(1, 'friendRequest', { id })
  await api(2, 'admit', { id: (await api(2, 'sync')).visitors[0].id })
  assert.equal((await friend()).status, 'accepted')
  await api(2, 'lock')
  await api(1, 'friendEnter', { id }, 400)
  await api(2, 'lock')
  const joined = await api(1, 'friendEnter', { id })
  assert.equal(joined.code, code)
  assert.equal(joined.players[2].name, seats[1].username)
  await api(1, 'chat', { message: 'Before blocking' })
  await api(1, 'react', { index: 1 })
  const blockTarget = { seat: joined.me }
  await api(0, 'socialBlock', { friend: id })
  const hidden = await api(0, 'sync')
  assert.equal(hidden.chat.length, 0)
  assert.equal(hidden.players[2].reaction, undefined)
  assert.equal((await api(2, 'sync')).chat.length, 1)
  assert.equal((await api(0, 'socialList')).blocks.length, 1)
  assert.equal((await api(1, 'socialList')).blocks.length, 0)
  await api(1, 'socialAdd', { username: seats[0].username }, 400)
  await api(0, 'socialFriend', blockTarget, 400)
  await api(1, 'socialUnblock', { block: hidden.players[2].block }, 400)
  await api(0, 'socialReport', { seat: 2, reason: 'Spam', details: '' }, 400)
  if (url.hostname === '127.0.0.1') {
    const report = { ...blockTarget, reason: 'Spam', details: 'Disposable local test' }
    await api(0, 'socialReport', report)
    await api(0, 'socialReport', report, 400)
  }
  await api(1, 'leave')
  assert.equal((await api(0, 'sync')).chat.length, 0)
  assert.ok(!('departedAuthor' in (await api(2, 'sync')).chat[0]))
  await api(1, 'join', { name: 'Return' })
  await api(0, 'socialUnblock', { block: hidden.players[2].block })
  assert.equal((await api(0, 'sync')).chat.length, 1)
  console.log('Passed blocks, private reports and contact filters.')
  assert.equal((await list(1)).length, 0)
  await close()
  code = (await api(0, 'create', { name: 'A', settings })).code
  await api(1, 'join', { name: 'B' })
  assert.equal((await api(0, 'sync')).players[1].avatar, 'Cat.Honey.Shades')
  await api(1, 'avatarSet', { id: 1, avatar: 'Owl.Sky.Bow' })
  assert.equal((await api(0, 'sync')).players[1].avatar, 'Owl.Sky.Bow')
  assert.equal((await api(1, 'avatarGet')).avatar, 'Owl.Sky.Bow')
  console.log('Passed avatar validation, persistence and live seat changes.')
  const hand = await api(0, 'deal')
  const finished = await api(0, 'act', { turn: hand.turn, move: 'fold' })
  assert.ok(!('gameId' in finished) && !('profileCommit' in finished))
  const live = await api(0, 'replay', { hand: 1 })
  assert.equal(live.favorite, false)
  const ref = { game: live.game, hand: 1 }
  await api(0, 'shareHand', { ...ref, value: true }, 404)
  assert.equal((await api(0, 'favoriteHand', { ...ref, value: true })).favorite, true)
  const { link } = await api(0, 'shareHand', { ...ref, value: true })
  assert.ok(link)
  assert.equal((await api(0, 'shareHand', { ...ref, value: true })).link, link)
  assert.equal((await api(0, 'replay', { hand: 1 })).link, link)
  await api(2, 'shareHand', { ...ref, value: true }, 404)
  await api(2, 'shareHand', { ...ref, value: false }, 404)
  assert.equal((await api(0, 'replay', { hand: 1 })).favorite, true)
  assert.equal((await api(1, 'replay', { hand: 1 })).favorite, false)
  await close()
  const a = await api(0, 'performance'),
    b = await api(1, 'performance', { mode: 'shared', days: 7 })
  assert.equal(a.trend[0].game, ref.game)
  assert.equal(a.trend[0].hand, 1)
  assert.equal(a.trend[0].favorite, 1)
  assert.equal(b.trend[0].favorite, 0)
  await api(0, 'authLogout')
  await login(0)
  const first = await api(0, 'savedReplay', ref),
    second = await api(1, 'savedReplay', ref)
  assert.equal(first.link, link)
  assert.equal(second.link, null)
  const shared = await publicHand(link)
  assert.deepEqual(shared.seats[0].cards, first.seats[0].cards)
  assert.deepEqual(shared.seats[1].cards, ['?', '?'])
  assert.ok(!('game' in shared) && !('link' in shared))
  await api(0, 'shareHand', { ...ref, value: false })
  await publicHand(link, 404)
  const renewed = await api(0, 'shareHand', { ...ref, value: true })
  assert.notEqual(renewed.link, link)
  await publicHand(renewed.link)
  assert.deepEqual(first.seats[0].cards, live.seats[0].cards)
  assert.deepEqual(first.seats[1].cards, ['?', '?'])
  assert.deepEqual(second.seats[0].cards, ['?', '?'])
  assert.ok(!second.seats[1].cards.includes('?'))
  assert.equal(first.favorite, true)
  assert.deepEqual(first.events, live.events)
  assert.equal(first.summary, 'Seat 2 +10')
  assert.ok(!JSON.stringify(first).includes(seats[1].username))
  await api(2, 'savedReplay', ref, 404)
  await api(2, 'favoriteHand', { ...ref, value: false }, 404)
  assert.equal((await api(2, 'handLibrary')).hands.length, 0)
  const saved = await api(0, 'handLibrary', { favorites: true })
  assert.equal(saved.hands[0].shared, 1)
  assert.equal(saved.hands.length, 1)
  assert.deepEqual(saved.hands[0].cards, live.seats[0].cards)
  assert.equal((await api(1, 'handLibrary', { favorites: true })).hands.length, 0)
  await api(0, 'favoriteHand', { ...ref, value: false })
  await publicHand(renewed.link, 404)
  console.log('Passed anonymous replay access, card privacy, revocation and link rotation.')
  assert.equal((await api(0, 'handLibrary', { favorites: true })).hands.length, 0)
  assert.equal((await api(0, 'handLibrary')).hands.length, 1)
  assert.equal((await api(0, 'savedReplay', ref)).favorite, false)
  console.log(
    'Passed live favorites, post-room replay, private cards, library isolation and removing favorites.',
  )
  assert.equal(a.totals.net, -5)
  assert.equal(b.totals.net, 5)
  assert.equal(b.totals.wins, 1)
  assert.equal(a.totals.hands, 1)
  assert.equal(a.totals.folds, 1)
  assert.equal((await api(2, 'performance', { game: a.games[0].game })).totals.hands, 0)
  assert.equal((await api(0, 'performance', { mode: 'solo' })).totals.hands, 0)
  assert.equal((await api(0, 'performance', { game: a.games[0].game })).trend[0].net, -5)
  if (url.hostname === '127.0.0.1') {
    code = (await api(0, 'create', { name: 'A', settings })).code
    await api(1, 'join', { name: 'B' })
    for (let i = 1; i <= 102; i++) {
      const round = await api(0, 'deal')
      await api(round.actor - 1, 'act', { turn: round.turn, move: 'fold' })
    }
    await api(0, 'replay', { hand: 1 }, 404)
    await close()
    assert.equal((await api(0, 'performance')).trend.length, 100)
    const page = await api(0, 'handLibrary', { page: 5 })
    assert.equal(page.hands.length, 3)
    assert.equal(page.more, false)
    assert.equal(page.hands.at(-1).game, ref.game)
    await api(0, 'favoriteHand', { ...ref, value: true })
    assert.equal((await api(0, 'handLibrary', { favorites: true })).hands[0].game, ref.game)
    assert.deepEqual((await api(0, 'savedReplay', ref)).events, live.events)
    console.log('Passed replay paging beyond the room and graph limits.')
  }
  console.log('Passed private stats, persistence after leaving and game filters.')
  code = (await api(0, 'create', { name: 'A', settings })).code
  await api(1, 'join', { name: 'B' })
  let round = await api(0, 'deal')
  for (let i = 0; i < 8 && round.phase === 'playing'; i++) {
    round = await api(round.actor - 1, 'act', { turn: round.turn, move: 'call' })
  }
  const show = await api(0, 'replay', { hand: 1 })
  assert.equal(show.showdown, true)
  assert.ok(!show.seats[1].cards.includes('?'))
  const option = { game: show.game, hand: 1, value: true }
  await api(0, 'favoriteHand', option)
  const showdownLink = (await api(0, 'shareHand', option)).link
  const visible = await publicHand(showdownLink)
  assert.deepEqual(visible.seats[1].cards, show.seats[1].cards)
  await api(0, 'shareHand', { ...option, value: false })
  await close()
  console.log('Passed two-player showdown sharing.')
  console.log(
    'Passed presence opt-out, private groups, host-only admission, denial, lock recheck and successful entry.',
  )
} finally {
  if (code) await close()
  if (club) await api(0, 'socialLeave', { id: club, confirm: true })
  for (const i of [0, 1])
    if (seats[i].registered) {
      if (!seats[i].cookie) await login(i)
      await api(i, 'authDelete', { password: seats[i].password, confirm: true })
    }
  console.log('Cleaned up test seats, group and accounts.')
}
