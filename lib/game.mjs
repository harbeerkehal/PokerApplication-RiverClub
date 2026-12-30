// Server-only Texas Hold'em state machine. All chip amounts are integers.
import { botState, decide, observe } from './bots.mjs'
import { original, validFinish, describeAction } from './table-tools.mjs'
import { startRecord, finishRecord, botWinner } from './records.mjs'
import { validSchedule, startLevel, finishLevel, reactions } from './tournament.mjs'
import { voiceAction } from './voice.mjs'
import { defaultLevel, difficulties, styles, levelLabel, styleLabel } from './bot-options.mjs'
import { evaluate, ranks } from './hands.mjs'
import { validAvatar } from './avatars.mjs'
export { evaluate, hands } from './hands.mjs'

function random(n) {
  let x
  do {
    x = crypto.getRandomValues(new Uint32Array(1))[0]
  } while (x >= Math.floor(2 ** 32 / n) * n)
  return x % n
}
export const roomCode = () =>
  Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[random(32)]).join('')
function shuffle() {
  const cards = [...ranks].flatMap((r) => [...'schd'].map((s) => r + s))
  for (let i = 51; i > 0; i--) {
    const j = random(i + 1)
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}
export class GameError extends Error {}
function check(ok, message = 'Invalid request.') {
  if (!ok) throw new GameError(message)
}
function number(x, min, max) {
  check(
    Number.isSafeInteger(x) && x >= min && x <= max,
    'Enter a whole number between ' + min + ' and ' + max + '.',
  )
  return x
}
function clean(value, max) {
  check(typeof value === 'string')
  const s = value.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '').trim()
  check(s.length > 0 && s.length <= max, 'Enter 1 to ' + max + ' characters.')
  return s
}
function choice(list, id) {
  check(
    list.some((x) => x.id === id),
    'Choose a valid bot setting.',
  )
  return id
}
function settings(s) {
  const t = s?.tournament
  check(t == null || validSchedule(t), 'Choose a valid blind schedule.')
  const small = number(s?.small, 1, 5000)
  const big = number(s.big, small + 1, 10000)
  return {
    small,
    big,
    stack: number(s.stack, big * 2, 1000000),
    max: number(s.max, 2, 9),
    timer: number(s.timer, 0, 180),
    auto: !!s.auto,
    locked: !!s.locked,
    tournament: t ? { unit: t.unit, every: t.every, increase: t.increase } : null,
    botLevel: choice(difficulties, s.botLevel ?? defaultLevel),
  }
}
function note(r, text) {
  r.log.push({ hand: r.hand, text })
  if (r.log.length > 100) r.log.shift()
}
const live = (p) => p.cards.length && !p.fold
const ready = (p) => !p.away && p.stack > 0
const online = (p, now) => p.bot || now - p.seen < 45000
const after = (r, i, test) => {
  for (let j = 1; j <= r.players.length; j++) {
    const p = r.players[(i + j) % r.players.length]
    if (test(p)) return p
  }
}
function join(r, key, name, now, bot = false) {
  check(!r.tournament, 'The tournament has already started.')
  check(!r.settings.locked || bot, 'The host has locked this table.')
  check(r.players.length < r.settings.max, 'This table is full.')
  name = clean(name, 16)
  check(
    !r.players.some((p) => p.name.toLowerCase() === name.toLowerCase()),
    'That name is taken. Choose another.',
  )
  const p = {
    id: ++r.serial,
    key,
    name,
    seen: now,
    bot,
    stack: r.settings.stack,
    away: false,
    cards: [],
    bet: 0,
    total: 0,
    fold: false,
    action: '',
    won: 0,
  }
  r.players.push(p)
  note(r, name + ' joined.')
  return p
}
function configure(r, p, level, style) {
  check(p?.bot, 'Choose a bot.')
  const selected = level == null ? null : choice(difficulties, level)
  p.style = choice(styles, style)
  p.level = selected
  note(
    r,
    p.name +
      ' plays ' +
      levelLabel(p.level || r.settings.botLevel) +
      ' (' +
      styleLabel(p.style) +
      ')',
  )
}
function addBot(r, now, level, style) {
  const name = ['Pip', 'Scout', 'Remy', 'Fern', 'Lou', 'Kit', 'Ace', 'Jo', 'Rory'].find(
    (n) => !r.players.some((x) => x.name.toLowerCase() === n.toLowerCase()),
  )
  const p = join(r, 'bot-' + (r.serial + 1), name, now, true)
  configure(r, p, level, style)
}
export function create(key, b, now) {
  const r = {
    code: roomCode(),
    settings: settings(b.settings),
    players: [],
    host: 1,
    serial: 0,
    hand: 0,
    button: 0,
    phase: 'waiting',
    street: '',
    board: [],
    actor: 0,
    due: 0,
    paused: 0,
    chat: [],
    log: [],
    turn: 0,
    pot: 0,
    summary: '',
    reveal: false,
    deck: [],
  }
  // Lock only takes effect after the host takes their seat.
  const locked = r.settings.locked
  r.settings.locked = false
  const creator = join(r, key, b.name, now)
  creator.showBotFolds = b.showBotFolds === true
  creator.showBotWins = b.showBotWins === true
  creator.instantFolds = creator.showBotFolds && b.instantFolds === true
  r.settings.locked = locked
  if (b.practice) {
    r.practice = true
    const count = number(b.botCount ?? Math.min(2, r.settings.max - 1), 1, r.settings.max - 1)
    for (let i = 0; i < count; i++)
      addBot(r, now, null, ['tight', 'aggressive', 'balanced', 'tricky'][i % 4])
    deal(r, now)
  }
  return r
}
// A short public event list preserves fast actions across polls and betting rounds.
// Never include hole cards, deck state or seat credentials in this list.
function cue(r, now, kind, seat = 0, amount = 0) {
  r.cues ??= []
  r.cues.push({ seq: (r.cues.at(-1)?.seq ?? 0) + 1, at: now, kind, seat, amount })
  if (r.cues.length > 24) r.cues.shift()
}
function pay(r, p, n, now) {
  n = Math.min(n, p.stack)
  p.stack -= n
  p.bet += n
  p.total += n
  r.pot += n
  cue(r, now, n ? 'bet' : 'check', p.id, n)
  return n
}
function deal(r, now) {
  check(r.phase !== 'playing', 'This hand is still in progress.')
  check(!r.tournament?.final, 'The tournament has ended.')
  const tournament = r.settings.tournament
  const seats = r.players.filter((p) => (tournament ? p.stack > 0 : ready(p) && online(p, now)))
  check(seats.length >= 2, 'You need two active players with chips.')
  const newLevel = tournament && startLevel(r, now)
  const old = r.players.findIndex((p) => p.id === r.button)
  const btn = after(r, old, (p) => seats.includes(p))
  Object.assign(r, {
    hand: r.hand + 1,
    deck: shuffle(),
    phase: 'playing',
    street: 'Pre-flop',
    pot: 0,
    board: [],
    button: btn.id,
    paused: 0,
    summary: '',
    reveal: false,
    price: r.settings.big,
    step: r.settings.big,
  })
  for (const p of r.players) {
    if (!online(p, now)) p.away = true
    Object.assign(p, {
      cards: [],
      bet: 0,
      total: 0,
      action: '',
      fold: false,
      won: 0,
      acted: null,
      role: '',
      rank: '',
      shown: false,
      line: null,
      best: [],
    })
  }
  for (let i = 0; i < 2; i++) for (const p of seats) p.cards.push(r.deck.pop())
  const small = seats.length === 2 ? btn : after(r, r.players.indexOf(btn), live)
  const big = after(r, r.players.indexOf(small), live)
  r.cues = []
  if (newLevel)
    note(r, 'Level ' + r.tournament.level + ' blinds ' + r.settings.small + ' / ' + r.settings.big)
  startRecord(r, seats)
  note(r, btn.name + ' is the dealer')
  for (const [p, label, n] of [
    [small, 'SB', r.settings.small],
    [big, 'BB', r.settings.big],
  ]) {
    p.role = label
    const paid = pay(r, p, n, now)
    r.record.events.push([p.id, label + ' ' + paid, paid])
    note(r, p.name + ' posts ' + label + ' ' + paid)
  }
  cue(r, now, 'deal', btn.id)
  progress(r, big, now)
}
export function settle(r, now) {
  const active = r.players.filter(live)
  r.reveal = active.length > 1
  const scores = new Map()
  const bestFive = new Map()
  for (const p of r.players) p.best = []
  if (r.reveal)
    for (const p of active) {
      const hand = evaluate([...r.board, ...p.cards])
      bestFive.set(p, hand.best)
      scores.set(p, hand.score)
      p.rank = hand.name
    }
  // Slice contributions at every all-in level. Odd chips start left of dealer.
  const start = r.players.findIndex((p) => p.id === r.button) + 1
  const order = r.players.slice(start).concat(r.players.slice(0, start))
  const levels = [...new Set(order.map((p) => p.total))].filter(Boolean).sort((a, b) => a - b)
  let prev = 0
  for (const level of levels) {
    const contributors = order.filter((p) => p.total >= level)
    const amount = (level - prev) * contributors.length
    prev = level
    if (contributors.length === 1) {
      contributors[0].stack += amount
      r.pot -= amount
      continue
    }
    let eligible = contributors.filter(live)
    if (!eligible.length) eligible = active
    const best = Math.max(...eligible.map((p) => scores.get(p) || 0))
    const winners = eligible.filter((p) => (scores.get(p) || 0) === best)
    winners.forEach((p, i) => {
      const chips = Math.floor(amount / winners.length) + Number(i < amount % winners.length)
      p.stack += chips
      p.won += chips
    })
  }
  for (const p of order) {
    p.bet = 0
    p.total = 0
  }
  r.summary = order
    .filter((p) => p.won)
    .map((p) => p.name + ' +' + p.won + (p.rank ? ' with ' + p.rank : ''))
    .join(' / ')
  for (const p of active) if (p.won && r.reveal) p.best = bestFive.get(p)
  if (!r.reveal && r.board.length >= 3)
    for (const p of active)
      if (p.bot === true && p.won > 0) {
        const hand = evaluate([...r.board, ...p.cards])
        p.best = hand.best
        p.rank = hand.name
      }
  if (r.tournament) finishLevel(r, note)
  finishRecord(r)
  note(r, r.summary)
  for (const p of order) if (p.won) cue(r, now, 'collect', p.id, p.won)
  Object.assign(r, {
    phase: 'result',
    street: r.reveal ? 'Showdown' : 'Hand over',
    actor: 0,
    due: r.settings.auto && !r.tournament?.final ? now + 8500 : 0,
    deck: [],
  })
}
function progress(r, last, now) {
  const contenders = r.players.filter(live)
  if (contenders.length === 1) return settle(r, now)
  const able = contenders.filter((p) => p.stack)
  if (able.length === 1) {
    r.price = Math.min(
      r.price,
      Math.max(...contenders.filter((p) => p !== able[0]).map((p) => p.bet)),
    )
  }
  const next = after(
    r,
    r.players.indexOf(last),
    (p) => live(p) && p.stack && (p.bet < r.price || (p.acted === null && able.length > 1)),
  )
  if (next) {
    r.actor = next.id
    r.turn++
    const ms = next.bot ? 1250 : next.away ? 1200 : r.settings.timer * 1000
    r.due = ms ? now + ms : 0
    return
  }
  if (r.board.length === 5) return settle(r, now)
  if (able.length < 2) {
    if (!r.reveal) r.record?.events.push([0, 'Reveal'])
    Object.assign(r, { actor: 0, reveal: true, due: now + 1500 })
    return
  }
  street(r, now)
}
function street(r, now) {
  for (const p of r.players) {
    p.bet = 0
    p.acted = null
    if (!p.fold) p.action = ''
  }
  r.deck.pop()
  const count = r.board.length ? 1 : 3
  for (let i = 0; i < count; i++) r.board.push(r.deck.pop())
  cue(r, now, 'board', 0, r.board.length)
  r.street = { 3: 'Flop', 4: 'Turn', 5: 'River' }[r.board.length]
  r.record?.events.push([0, r.street, r.board.length])
  note(r, r.street + ' ' + r.board.join(' '))
  r.price = 0
  r.step = r.settings.big
  progress(
    r,
    r.players.find((p) => p.id === r.button),
    now,
  )
}
function options(r, p) {
  const call = Math.min(p.stack, Math.max(0, r.price - p.bet))
  const max = p.stack + p.bet
  const canRaise =
    max > r.price &&
    (p.acted === null || r.price - p.acted >= r.step) &&
    r.players.some((o) => o !== p && live(o) && o.stack > 0)
  return { call, max, min: Math.min(max, r.price + r.step), canRaise, price: r.price }
}
function act(r, p, move, amount, now) {
  check(!r.paused && r.phase === 'playing' && p.id === r.actor, 'It’s not your turn.')
  const o = options(r, p)
  const pot = r.pot
  const eligible = r.players.reduce((sum, x) => sum + Math.min(x.total, p.total + o.call), 0)
  if (move === 'fold') {
    p.fold = true
    p.action = 'Fold'
    cue(r, now, 'fold', p.id)
  } else if (move === 'call') {
    pay(r, p, o.call, now)
    p.action = o.call ? 'Call ' + o.call : 'Check'
  } else {
    check(move === 'raise' && o.canRaise, 'Raising is unavailable.')
    number(amount, o.min, o.max)
    pay(r, p, amount - p.bet, now)
    p.action = (r.price ? 'Raise to ' : 'Bet ') + amount
    r.step = Math.max(r.step, amount - r.price)
    r.price = amount
  }
  observe(p, move, o.call, r.pot - pot, pot, !r.board.length)
  if (!p.stack) p.action = 'All in ' + p.bet
  r.record?.events.push([
    p.id,
    p.action,
    r.pot - pot,
    Number(move === 'raise'),
    o.call,
    eligible,
    p.away ? 1 : 0,
  ])
  p.acted = r.price
  note(r, describeAction(p.name, p.action))
  progress(r, p, now)
}
export function tick(r, now) {
  if (r.paused) return false
  const p = r.players.find((x) => x.id === r.actor)
  const expired = r.due && now >= r.due
  if (r.phase === 'result' && expired) {
    r.due = 0
    if (
      r.tournament
        ? !r.tournament.final
        : r.players.filter((x) => ready(x) && online(x, now)).length >= 2
    )
      deal(r, now)
  } else if (r.phase === 'playing' && !p && expired) street(r, now)
  else if (p && (expired || !online(p, now))) {
    const o = options(r, p)
    if (p.bot) {
      const { move, amount } = decide(botState(r, p, o))
      act(r, p, move, amount, now)
    } else {
      p.away = true
      act(r, p, o.call ? 'fold' : 'call', 0, now)
    }
  } else return false
  return true
}
export function command(r, key, b, now) {
  let p = r.players.find((x) => x.key === key)
  if (b.op === 'join' && !p) p = join(r, key, b.name, now)
  check(p, 'Your seat is no longer available. Join again.')
  const changed = now - p.seen > 15000
  if (!online(p, now)) delete p.voice
  if (changed) p.seen = now
  delete r.signals
  if (r.requests)
    r.requests = r.requests.filter(
      (x) => x.until > now && r.players.some((p) => p.key === x.friend && online(p, now)),
    )
  const advanced = tick(r, now)
  if (b.op === 'sync') return changed || advanced
  if (b.op === 'join') {
    if (r.requests) r.requests = r.requests.filter((x) => x.key !== key)
    return true
  }
  if (b.op === 'act') {
    check(b.turn === r.turn, 'The action has moved on.')
    act(r, p, b.move, b.amount, now)
  } else if (b.op === 'avatarSet') {
    check(validAvatar(b.avatar), 'Choose a valid avatar.')
    p.avatar = b.avatar
  } else if (b.op === 'show') {
    check(
      r.phase === 'result' && p.won && !r.reveal && !p.shown,
      'Only an uncalled winner can show here.',
    )
    p.shown = true
    const seat = r.archive?.find((h) => h.hand === r.hand)?.seats.find((s) => s.id === p.id)
    if (seat) seat.shown = true
    note(r, p.name + ' shows ' + p.cards.join(' '))
  } else if (['voiceJoin', 'voiceLeave', 'voiceMute', 'voiceSignal'].includes(b.op)) {
    voiceAction(r, p, b, now, check)
  } else if (b.op === 'botWins') {
    check(typeof b.value === 'boolean')
    p.showBotWins = b.value
  } else if (b.op === 'botFolds') {
    check(typeof b.value === 'boolean')
    p.showBotFolds = b.value
    p.instantFolds = b.value && b.instant === true
  } else if (b.op === 'react') {
    check(
      Number.isInteger(b.index) && b.index >= 0 && b.index < reactions.length,
      'Choose a reaction.',
    )
    check(!p.reaction || now - p.reaction.at >= 1500, 'Give it a moment.')
    p.reaction = { index: b.index, at: now }
  } else if (b.op === 'chat') {
    check(!p.sent || now - p.sent > 600, 'Give it a moment.')
    p.sent = now
    // A retry can arrive after another seat sent a message in the same millisecond.
    const last = r.chat.at(-1)
    const seq = Math.max(now, (last?.seq ?? last?.time ?? 0) + 1)
    r.chat.push({ name: p.name, seat: p.id, text: clean(b.message, 200), time: now, seq })
    if (r.chat.length > 50) r.chat.shift()
  } else if (b.op === 'away') {
    p.away = !!b.value
    if (p.away && p.id === r.actor && !r.paused)
      act(r, p, options(r, p).call ? 'fold' : 'call', 0, now)
    note(r, p.name + (p.away ? ' sits out.' : ' is back.'))
  } else if (b.op === 'claim') {
    check(!r.players.some((x) => x.id === r.host && online(x, now)), 'The host is connected.')
    r.host = p.id
    note(r, p.name + ' is now host.')
  } else {
    if (b.op !== 'leave') check(p.id === r.host, 'Host only.')
    if (r.tournament) {
      check(
        !['settings', 'chips', 'remove', 'addBot', 'configureBot', 'lock'].includes(b.op),
        'The tournament lineup and settings are fixed.',
      )
      check(b.op !== 'leave' || r.tournament.final, 'Sit out to leave during the tournament.')
      check(b.op !== 'pause' || !r.tournament.final, 'The tournament has ended.')
    }
    const target = r.players.find((x) => x.id === b.id)
    if (b.op === 'admit' || b.op === 'deny') {
      const request = r.requests?.find((x) => x.id === b.id && x.state === 'pending')
      check(request, 'That request has expired.')
      if (b.op === 'admit')
        check(
          !r.tournament && !r.settings.locked && r.players.length < r.settings.max,
          'The table is locked or full.',
        )
      request.state = b.op === 'admit' ? 'accepted' : 'denied'
      request.until = now + 120000
    } else if (b.op === 'deal') {
      check(!r.paused, 'Resume before dealing.')
      deal(r, now)
    } else if (b.op === 'pass') {
      check(target && !target.bot)
      r.host = target.id
      note(r, target.name + ' is now host.')
    } else if (b.op === 'pause') {
      check(r.phase !== 'waiting')
      if (!r.paused) r.paused = now
      else {
        if (r.due) r.due += now - r.paused
        if (r.tournament) r.tournament.started += now - r.paused
        r.paused = 0
      }
      note(r, r.paused ? 'Game paused.' : 'Game resumed.')
    } else if (b.op === 'appearance') {
      check(validFinish(b.style), 'Choose a valid table design.')
      const { felt, back, chips } = b.style
      r.appearance = { felt, back, chips }
    } else if (b.op === 'lock') r.settings.locked = !r.settings.locked
    else {
      check(r.phase !== 'playing', 'Wait for this hand to finish. You can sit out now.')
      if (b.op === 'settings') {
        const s = settings({ botLevel: r.settings.botLevel, ...b.settings })
        check(!s.tournament || !r.hand, 'Start a new room for a tournament.')
        check(s.max >= r.players.length, 'Remove players before reducing seats.')
        r.settings = s
        if (!r.hand) for (const x of r.players) x.stack = s.stack
        r.due = r.hand && s.auto ? (r.paused || now) + 8500 : 0
        note(r, 'Blinds set to ' + s.small + ' / ' + s.big)
      } else if (b.op === 'addBot') {
        addBot(r, now, b.level, b.style)
      } else if (b.op === 'configureBot') {
        configure(r, target, b.level, b.style)
      } else if (b.op === 'chips') {
        check(!r.settings.tournament, 'All tournament seats start with the same chips.')
        check(target)
        target.stack = number(b.amount, 0, 10000000)
        note(r, 'Host set ' + target.name + ' to ' + b.amount + ' chips.')
      } else if (b.op === 'remove' || b.op === 'leave') {
        const x = b.op === 'leave' ? p : target
        check(x && (b.op === 'leave' || x !== p))
        const index = r.players.indexOf(x)
        if (x.stats) {
          r.departed ??= []
          r.departed.push({ id: x.id, name: x.name, stats: x.stats })
          if (r.departed.length > 50) r.departed.shift()
        }
        if (r.button === x.id)
          r.button = r.players[(index + r.players.length - 1) % r.players.length].id
        r.players.splice(index, 1)
        for (const message of r.chat) if (message.seat === x.id) message.departedAuthor = x.key
        if (r.requests) r.requests = r.requests.filter((v) => v.friend !== x.key)
        if (r.host === x.id)
          r.host =
            r.players.find((y) => !y.bot && online(y, now))?.id || r.players.find((y) => !y.bot)?.id
        note(r, x.name + ' left.')
      } else check(false)
    }
  }
  return true
}
export function view(r, key, now) {
  const me = r.players.find((p) => p.key === key)
  if (!me) return { left: true }
  const {
    deck,
    serial,
    price,
    step,
    archive,
    record,
    scoreCommit,
    profileCommit,
    gameId,
    signals,
    requests,
    ...safe
  } = r
  const visitors =
    me.id === r.host
      ? (requests || [])
          .filter(
            (x) =>
              x.state === 'pending' &&
              x.until > now &&
              r.players.some((p) => p.key === x.friend && online(p, now)),
          )
          .map(({ id, username, via }) => ({ id, username, via }))
      : []
  const history =
    archive?.map(({ hand, summary, pot, trainee }) => ({
      hand,
      summary,
      pot,
      coach: trainee === me.id,
    })) || []
  const solo = r.players.every((p) => p === me || p.bot === true)
  const instant = solo && me.instantFolds === true
  const showFolds =
    me.showBotFolds === true && (r.phase === 'result' || (instant && record?.trainee === me.id))
  const showWin = (p) => r.phase === 'result' && botWinner(me, p)
  return {
    ...safe,
    history,
    visitors,
    showBotWins: me.showBotWins === true,
    showBotFolds: me.showBotFolds === true,
    instantFolds: instant,
    solo,
    chat: r.chat.map(({ departedAuthor, ...message }) => message),
    appearance: r.appearance || original,
    me: me.id,
    now,
    options: r.actor === me.id ? options(r, me) : null,
    players: r.players.map(
      ({
        key: secret,
        seen,
        sent,
        acted,
        reads,
        line,
        showBotWins,
        showBotFolds,
        instantFolds,
        ...p
      }) => ({
        ...p,
        best: r.reveal || showWin(p) ? p.best : [],
        rank: r.reveal || showWin(p) ? p.rank : '',
        voice:
          now - seen < 45000 && p.voice?.ticket
            ? { id: p.voice.id, muted: p.voice.muted }
            : undefined,
        online: online({ ...p, seen }, now),
        cards:
          p.id === me.id ||
          p.shown ||
          (r.reveal && !p.fold) ||
          showWin(p) ||
          (showFolds && p.bot === true && p.fold)
            ? p.cards
            : p.cards.map(() => '?'),
      }),
    ),
  }
}
