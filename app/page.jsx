import { Avatar, AvatarEditor } from './avatar'
import { useState, useEffect, useRef } from 'react'
import { useTableAudio, useTableEffects } from './table-effects'
import { currentHand } from '../lib/hands.mjs'
import { Rankings, Rules } from './guide'
import { Groups } from './groups'
import { Dashboard } from './dashboard'
import { Voice } from './voice'
import { Safety } from './safety'
import { Shield, UserPlus, Mic, MicOff } from 'lucide-react'
import { TournamentFields, TournamentBadge, Standings, Reaction, Reactions } from './tournament'
import { GraduationCap, Trophy } from 'lucide-react'
import { Appearance, Card, HistoryPanel, designAttrs, useWinners } from './hand-tools'
import { raiseTotal, validFinish, original } from '../lib/table-tools.mjs'
import { Palette, ChartNoAxesColumn } from 'lucide-react'
import {
  Volume2,
  VolumeX,
  Moon,
  Sun,
  ListOrdered,
  PanelRightOpen,
  Maximize2,
  ArrowDown,
} from 'lucide-react'
import { difficulties, styles, levelLabel, styleLabel, defaultLevel } from '../lib/bot-options.mjs'
import {
  CircleHelp,
  UserRound,
  Plus,
  DoorOpen,
  X,
  UsersRound,
  LockKeyhole,
  Coins,
  Copy,
  Link2,
  Settings2,
  Pause,
  Play,
  LogOut,
  MessageCircle,
  History,
  BookOpen,
  Armchair,
  ChevronDown,
  Club,
  Spade,
  Heart,
  Diamond,
  Send,
  RotateCcw,
  Gamepad2,
  Trash2,
  Crown,
  Lock,
  LockOpen,
} from 'lucide-react'

const defaults = {
  small: 5,
  big: 10,
  stack: 1000,
  max: 9,
  timer: 30,
  auto: false,
  locked: false,
  botLevel: defaultLevel,
}
const fmt = (n) => n.toLocaleString('en-US')
const titles = {
  avatar: 'Edit avatar',
  safety: 'Player options',
  groups: 'Friends & groups',
  friend: 'Add friend',
  standings: 'Tournament standings',
  coach: 'Practice coach',
  stats: 'Session statistics',
  design: 'Customize table',
  create: 'Create a room',
  join: 'Join a room',
  rules: 'How to play',
  settings: 'Table settings',
  players: 'Players',
  chat: 'Table chat',
  log: 'Hand history',
  leave: 'Leave table?',
  invite: 'Invite friends',
  chips: 'Set chip stack',
  remove: 'Remove player?',
  pass: 'Transfer host?',
}
function Logo() {
  return (
    <div className="brand">
      <img src="/favicon.svg" alt="" />
      River Club
    </div>
  )
}
function Suits() {
  return (
    <div className="suits" aria-hidden="true">
      {[Spade, Heart, Club, Diamond].map((Icon, i) => (
        <Icon key={i} fill="currentColor" />
      ))}
    </div>
  )
}
function Modal({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="sheet">
        <div className="row between">
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function ThemeButton({ dark, toggle }) {
  return (
    <Button label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={toggle}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}
function LevelSelect({ value, change, inherit }) {
  return (
    <label className="wide">
      {inherit ? 'Difficulty' : 'Default bot difficulty'}
      <div className="select">
        <select value={value} onChange={(e) => change(e.target.value)}>
          {inherit && <option value="">Table default ({levelLabel(inherit)})</option>}
          {difficulties.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
        <ChevronDown />
      </div>
    </label>
  )
}
function Practice({ start, busy }) {
  const [level, choose] = useState(() => localStorage.getItem('river-level') || 'beginner')
  const [count, change] = useState(() => (level === 'beginner' ? 1 : 2))
  const [learning, learn] = useState(false)
  const [s, set] = useState({ ...defaults, timer: 0 }),
    [showFolds, show] = useState(false)
  const [wins, setWins] = useState(false)
  const [instant, changeInstant] = useState(false)
  if (learning) return <Rules back={() => learn(false)} />
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        start(level, count, s, showFolds, instant, wins)
      }}
    >
      <div className="learn-start">
        <div>
          <b>New to poker?</b>
          <small>Try one beginner bot with no timer.</small>
        </div>
        <button type="button" className="text" onClick={() => learn(true)}>
          <BookOpen />
          How to play
        </button>
      </div>
      <fieldset className="levels">
        <legend>Bot difficulty</legend>
        {difficulties.map((x) => (
          <label key={x.id}>
            <input
              type="radio"
              name="level"
              value={x.id}
              checked={level === x.id}
              onChange={() => choose(x.id)}
            />
            <span>
              {x.label}
              <small>{x.detail}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <label>
        Opponents
        <div className="select">
          <select value={count} onChange={(e) => change(+e.target.value)}>
            {Array.from({ length: 8 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1} {i ? 'bots' : 'bot (heads-up)'}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={wins} onChange={(e) => setWins(e.target.checked)} />
        Show winning bot cards
      </label>
      <label className="toggle">
        <input type="checkbox" checked={showFolds} onChange={(e) => show(e.target.checked)} />
        Show folded bot cards
      </label>
      {showFolds && (
        <label className="toggle">
          <input
            type="checkbox"
            checked={instant}
            onChange={(e) => changeInstant(e.target.checked)}
          />
          Show cards as soon as a bot folds
        </label>
      )}
      <TournamentFields s={s} set={set} />
      {s.tournament && <RoomFields s={s} set={set} practice />}
      <p className="fine">After each hand, open Coach to review how you played.</p>
      <button className="btn primary full" disabled={busy}>
        <Play />
        Start practice
      </button>
    </form>
  )
}
function BotForm({ player, r, save, busy }) {
  const [level, choose] = useState(player?.level || '')
  const [style, change] = useState(player?.style || 'balanced')
  const inherit = r.settings.botLevel || defaultLevel
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save({ level: level || null, style })
      }}
    >
      <LevelSelect value={level} change={choose} inherit={inherit} />
      <p>{difficulties.find((x) => x.id === (level || inherit)).detail}</p>
      <label>
        Playing style
        <div className="select">
          <select value={style} onChange={(e) => change(e.target.value)}>
            {styles.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
      </label>
      <p>{styles.find((x) => x.id === style).detail}</p>
      <button className="btn primary full" disabled={busy || r.phase === 'playing'}>
        {r.phase === 'playing' ? 'Wait for the hand to end' : player ? 'Save bot' : 'Add bot'}
      </button>
    </form>
  )
}
function RoomFields({ s, set, bots, practice, started }) {
  return (
    <div className="fields">
      {!practice && !started && <TournamentFields s={s} set={set} />}
      {[
        ['stack', 'Starting chips', 1, 1000000],
        ['max', 'Seats', 2, 9],
        ['small', 'Small blind', 1, 5000],
        ['big', 'Big blind', 2, 10000],
      ]
        .filter(([k]) => !practice || k !== 'max')
        .map(([k, label, min, max]) => (
          <label key={k}>
            {label}
            <input
              type="number"
              required
              min={min}
              max={max}
              value={s[k]}
              onChange={(e) =>
                set({ ...s, [k]: e.target.value === '' ? '' : Number(e.target.value) })
              }
            />
          </label>
        ))}
      <label className="wide">
        Turn timer
        <div className="select">
          <select value={s.timer} onChange={(e) => set({ ...s, timer: Number(e.target.value) })}>
            {[0, 15, 30, 45, 60, 90, 120, 180].map((n) => (
              <option value={n} key={n}>
                {n ? n + ' seconds' : 'Off'}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
      </label>
      {bots && (
        <LevelSelect
          value={s.botLevel || defaultLevel}
          change={(botLevel) => set({ ...s, botLevel })}
        />
      )}
      <label className="toggle wide">
        <input
          type="checkbox"
          checked={s.auto}
          onChange={(e) => set({ ...s, auto: e.target.checked })}
        />
        Deal the next hand automatically
      </label>
    </div>
  )
}
function Lobby({ open, theme, signed, busy, avatar }) {
  return (
    <div className="lobby">
      <header>
        <Logo />
        <nav>
          <button
            className="text stats-entry"
            aria-label="My stats"
            title="My stats"
            onClick={() => open('performance')}
          >
            <ChartNoAxesColumn />
            <span>My stats</span>
          </button>
          <ThemeButton {...theme} />
          <button className="text" aria-label="How to play" onClick={() => open('rules')}>
            <CircleHelp />
            <span>How to play</span>
          </button>
          <button
            className="avatar-button"
            aria-label="Edit avatar"
            title="Edit avatar"
            onClick={() => open('avatar')}
          >
            <Avatar value={avatar} />
          </button>
          <button className="btn outline" onClick={() => open('identity')}>
            <UserRound />
            {signed ? <span className="handle">@{signed}</span> : 'Sign in'}
          </button>
        </nav>
      </header>
      <main className="hero">
        <section>
          <Suits />
          <h1>
            Poker night
            <br />
            <em>with friends</em>
          </h1>
          <p>
            Start a private Texas Hold’em game or join with a room code. You can play as a guest.
          </p>
          <div className="row actions">
            <button className="btn primary" onClick={() => open('create')}>
              <Plus />
              Create room
            </button>
            <button className="btn secondary" onClick={() => open('join')}>
              <DoorOpen />
              Join room
            </button>
          </div>
          <div className="lobby-links row">
            <button className="practice text" disabled={busy} onClick={() => open('practice')}>
              <Gamepad2 />
              Practice with bots
            </button>
            <button className="practice text" disabled={busy} onClick={() => open('groups')}>
              <UsersRound />
              Friends &amp; groups
            </button>
          </div>
        </section>
      </main>
      <footer>
        <span>
          <UsersRound />2 to 9 players
        </span>
        <i />
        <span>
          <LockKeyhole />
          Private rooms
        </span>
        <i />
        <span>
          <Coins />
          Play chips only
        </span>
      </footer>
    </div>
  )
}
function BetBar({ o, act, busy, pot, learning }) {
  const [raise, set] = useState(false)
  const [n, amount] = useState(o.min)
  const [preset, pick] = useState(''),
    bar = useRef(null)
  function adjust(value, label = '') {
    amount(value)
    pick(label)
  }
  useEffect(() => {
    if (raise) bar.current?.scrollIntoView({ block: 'nearest' })
  }, [raise])
  return (
    <div className="betbar" ref={bar}>
      {learning && (
        <div className="move-hint">
          {raise
            ? o.price > o.call
              ? 'Choose your total for this round. You’ve already put in ' +
                fmt(o.price - o.call) +
                '.'
              : 'Choose how many chips to put in this round.'
            : o.call
              ? 'Call to put in ' + fmt(o.call) + ' more chips. Fold to give up this hand.'
              : 'Check to stay in for free.'}
        </div>
      )}
      {raise && (
        <>
          <div className="quick-bets">
            {[
              ['25%', 0.25],
              ['50%', 0.5],
              ['75%', 0.75],
              ['Pot', 1],
              ['All in', null],
            ].map(([label, fraction]) => {
              const total = fraction ? raiseTotal(pot, o, fraction) : o.max
              return (
                <button
                  key={label}
                  title={'Total ' + fmt(total)}
                  aria-pressed={preset === label}
                  onClick={() => adjust(total, label)}
                >
                  {label}
                </button>
              )
            })}
          </div>
          <div className="row sizing">
            <input
              aria-label="Bet slider"
              type="range"
              min={o.min}
              max={o.max}
              value={n}
              onChange={(e) => adjust(+e.target.value)}
            />
            <input
              type="number"
              aria-label="Bet total"
              min={o.min}
              max={o.max}
              value={n}
              onChange={(e) => adjust(e.target.value === '' ? '' : +e.target.value)}
            />
          </div>
        </>
      )}
      <div className="row">
        {raise ? (
          <button className="btn" onClick={() => set(false)}>
            Cancel
          </button>
        ) : (
          <>
            <button className="btn" disabled={busy} onClick={() => act('fold')}>
              Fold
            </button>
            <button className="btn" disabled={busy} onClick={() => act('call')}>
              {o.call ? 'Call ' + fmt(o.call) : 'Check'}
            </button>
          </>
        )}
        {o.canRaise && (
          <button
            className="btn primary"
            disabled={busy || (raise && (!Number.isSafeInteger(n) || n < o.min || n > o.max))}
            onClick={() => (raise ? act('raise', n) : set(true))}
          >
            {raise
              ? (n === o.max ? 'All in ' : o.price ? 'Raise to ' : 'Bet ') + fmt(n)
              : o.price
                ? 'Raise'
                : 'Bet'}
          </button>
        )}
      </div>
    </div>
  )
}
function Button({ label, children, onClick, active }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={'icon ' + (active ? 'active' : '')}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
function Timer({ r }) {
  const [time, set] = useState(r.now)
  useEffect(() => {
    const t = Date.now()
    set(r.now)
    const id = setInterval(() => set(r.now + Date.now() - t), 250)
    return () => clearInterval(id)
  }, [r.now])
  return r.due && !r.paused ? (
    <strong className="timer">{Math.max(0, Math.ceil((r.due - time) / 1000))}s</strong>
  ) : null
}
const sequence = (m) => m?.seq ?? m?.time ?? 0
const chatTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
function TableChat({ r, send, busy, message, write, mode, mark, covered, unread, pinned = false }) {
  const feed = useRef(null)
  const [following, follow] = useState(true)
  const latest = r.chat.at(-1)
  const last = sequence(latest)
  useEffect(() => {
    if (latest?.seat === r.me) follow(true)
  }, [last, latest?.seat, r.me])
  useEffect(() => {
    if (!following) return
    function catchUp() {
      if (document.hidden || covered || !feed.current) return
      feed.current.scrollTop = feed.current.scrollHeight
      const rect = feed.current.getBoundingClientRect()
      if (rect.bottom <= window.innerHeight + 1 && rect.bottom > 0) mark(last)
    }
    catchUp()
    const resize = new ResizeObserver(catchUp)
    resize.observe(feed.current)
    const visible = new IntersectionObserver(catchUp, { threshold: [0, 1] })
    visible.observe(feed.current)
    document.addEventListener('visibilitychange', catchUp)
    return () => {
      visible.disconnect()
      resize.disconnect()
      document.removeEventListener('visibilitychange', catchUp)
    }
  }, [last, following, covered, mark])
  return (
    <div className="conversation">
      {!pinned && (
        <button className="text pin" onClick={() => mode('side')}>
          <PanelRightOpen />
          Pin to side
        </button>
      )}
      <div className="chat-scroll">
        <div
          className="messages"
          role="log"
          aria-label="Table messages"
          ref={feed}
          onScroll={({ currentTarget: f }) =>
            follow(f.scrollHeight - f.clientHeight - f.scrollTop < 20)
          }
        >
          {!r.chat.length && (
            <div className="empty-chat">
              <MessageCircle />
              Say hello to the table.
            </div>
          )}
          {r.chat.map((m) => (
            <div key={sequence(m)} className={'entry' + (m.seat === r.me ? ' mine' : '')}>
              <div>
                <b>
                  {m.name}
                  {m.seat === r.me ? ' (you)' : ''}
                </b>
                <time>{chatTime.format(m.time)}</time>
              </div>
              <span dir="auto">{m.text}</span>
            </div>
          ))}
        </div>
        {!following && unread > 0 && (
          <button className="new-messages" onClick={() => follow(true)}>
            <ArrowDown />
            {unread} new
          </button>
        )}
      </div>
      <form
        className="row composer"
        onSubmit={(e) => {
          e.preventDefault()
          if (message.trim()) send('chat', { message })
        }}
      >
        <input
          autoFocus={!pinned}
          maxLength={200}
          required
          aria-label="Message the table"
          placeholder="Message the table"
          value={message}
          onChange={(e) => write(e.target.value)}
        />
        <button className="btn primary" aria-label="Send" disabled={busy || !message.trim()}>
          <Send />
        </button>
      </form>
    </div>
  )
}
function Table({
  r,
  open,
  send,
  busy,
  copy,
  offline,
  chat,
  panels,
  pin,
  sound,
  theme,
  style,
  voiceRequest,
}) {
  const guide = panels.includes('rankings'),
    pinned = panels.includes('chat')
  const toggleRef = useRef(null),
    chatRef = useRef(null)
  function closePanel(name) {
    pin(name, false)
    const button = name === 'rankings' ? toggleRef : chatRef
    button.current?.focus({ preventScroll: true })
  }
  function toggleChat() {
    if (pinned) closePanel('chat')
    else if (localStorage.getItem('river-chat-mode') === 'side') pin('chat', true)
    else open('chat')
  }
  useEffect(() => {
    if (!panels.length) return
    const escape = (e) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      const active = e.target.closest?.('.side-panel')
      closePanel(active ? (active.id === 'hand-guide' ? 'rankings' : 'chat') : panels.at(-1))
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [panels])
  const dock = useRef(null)
  const previousPins = useRef([])
  useEffect(() => {
    if (
      panels.length > previousPins.current.length &&
      window.matchMedia('(max-width: 839px)').matches
    )
      dock.current
        .querySelector(panels.at(-1) === 'chat' ? '.chat-panel' : '#hand-guide')
        ?.scrollIntoView({ block: 'nearest' })
    previousPins.current = panels
  }, [panels])
  const layer = useTableEffects(r)
  const me = r.players.find((p) => p.id === r.me),
    host = r.host === me.id
  const playing = r.phase === 'playing',
    waiting = !r.hand
  const holding = playing && !me.fold ? currentHand(me.cards, r.board) : null
  const actor = r.players.find((p) => p.id === r.actor)
  const i = r.players.indexOf(me),
    seats = r.players.slice(i).concat(r.players.slice(0, i))
  const final = r.tournament?.final
  const enough =
    seats.filter((p) => p.stack && (r.settings.tournament || (!p.away && p.online))).length >= 2
  const coach = r.history?.at(-1)?.coach
  const { best, choice } = useWinners(r.players, r.hand)
  return (
    <div className="room" {...designAttrs(style)}>
      <header>
        <Logo />
        <button className="roomcode" onClick={() => open('invite')}>
          {r.settings.locked ? <Lock /> : <Link2 />}
          {r.code}
        </button>
        <nav>
          <ThemeButton {...theme} />
          <Button label={sound.off ? 'Enable sounds' : 'Mute sounds'} onClick={sound.toggle}>
            {sound.off ? <VolumeX /> : <Volume2 />}
          </Button>
          <Voice key={r.code} r={r} request={voiceRequest} />
          <Button label="How to play" onClick={() => open('rules')}>
            <CircleHelp />
          </Button>
          <Button label="Hand history" onClick={() => open('log')}>
            <History />
          </Button>
          <Reactions send={send} busy={busy} />
          <span className="desktop-tool">
            <Button label="Session statistics" onClick={() => open('stats')}>
              <ChartNoAxesColumn />
            </Button>
          </span>
          <button
            ref={chatRef}
            className={'icon chat-toggle' + (chat.unread ? ' active' : '')}
            aria-label="Table chat"
            title={pinned ? 'Hide table chat' : 'Table chat'}
            aria-expanded={pinned}
            onClick={toggleChat}
          >
            <MessageCircle />
            {chat.unread > 0 && <span aria-hidden="true">{chat.unread}</span>}
          </button>
          <span className="sr-only" role="status">
            {chat.unread > 0
              ? chat.unread + ' unread table message' + (chat.unread === 1 ? '' : 's')
              : ''}
          </span>
          <button
            className="icon request-badge"
            aria-label="Players"
            title="Players"
            onClick={() => open('players')}
          >
            <UsersRound />
            {r.players.length}
            {!!r.visitors?.length && <b>{r.visitors.length}</b>}
          </button>
          <span className="desktop-tool">
            <Button label="Customize table" onClick={() => open('design')}>
              <Palette />
            </Button>
          </span>
          <Button label="Table settings" onClick={() => open('settings')}>
            <Settings2 />
          </Button>
          <Button label="Leave table" onClick={() => open('leave')}>
            <LogOut />
          </Button>
        </nav>
      </header>
      <div className={'play-area' + (pinned && guide ? ' both-pinned' : '')} ref={dock}>
        <div className="game">
          <div className="caption">
            <button
              className="text rank-toggle"
              ref={toggleRef}
              aria-label="Hand rankings"
              aria-expanded={guide}
              aria-controls="hand-guide"
              onClick={() => pin('rankings', !guide)}
            >
              <ListOrdered />
              Rankings
            </button>
            {r.settings.tournament ? (
              <TournamentBadge r={r} open={open} />
            ) : (
              <span>
                <span className="variant">Texas Hold’em </span>
                {r.settings.small}/{r.settings.big}
              </span>
            )}
            <b>
              {offline
                ? 'Reconnecting'
                : r.paused
                  ? 'Paused'
                  : waiting
                    ? 'Waiting for players'
                    : (r.settings.tournament ? '#' : 'Hand ') +
                      r.hand +
                      (r.street === 'Hand over' ? ' complete' : ', ' + r.street)}
            </b>
            {host && !waiting && !final && (
              <button className="text" onClick={() => send('pause')}>
                {r.paused ? <Play /> : <Pause />}
                {r.paused ? 'Resume' : 'Pause'}
              </button>
            )}
          </div>
          {final && (
            <button className="final-banner" onClick={() => open('standings')}>
              <Trophy />
              {final[0].name} wins. View standings
            </button>
          )}
          <div className="stage">
            <div className="felt">
              <div className="motion" ref={layer} aria-hidden="true" />
              <div className="center">
                {waiting ? (
                  <>
                    <Suits />
                    <h2>{enough ? 'Ready to play' : 'Invite friends'}</h2>
                    <button className="code" onClick={() => copy(r.code)}>
                      {r.code} <Copy />
                    </button>
                    <button className="text" onClick={() => open('invite')}>
                      <Link2 />
                      Share room
                    </button>
                  </>
                ) : (
                  <>
                    <div className="pot">
                      <span className="chips" aria-hidden="true" /> Pot {fmt(r.pot)}
                    </div>
                    <div className="cards board">
                      {Array.from({ length: 5 }, (_, i) => (
                        <Card key={i + '-' + r.board[i]} value={r.board[i]} best={best} />
                      ))}
                    </div>
                    <div className="status">
                      {r.paused
                        ? 'Game paused'
                        : choice ||
                          r.summary ||
                          (actor
                            ? actor === me
                              ? 'Your turn'
                              : actor.name + ' to act'
                            : 'All in')}{' '}
                      <Timer key={r.due} r={r} />
                    </div>
                  </>
                )}
              </div>
              {seats.map((p, j) => {
                const theta = (j * Math.PI * 2) / seats.length
                const folded = p.fold,
                  you = p.id === me.id
                return (
                  <div
                    key={p.id}
                    data-seat={p.id}
                    className={
                      'seat ' +
                      (you ? 'you ' : '') +
                      (p.id === r.actor ? 'turn ' : '') +
                      (p.won ? 'won ' : '') +
                      (folded ? 'folded' : '')
                    }
                    style={{
                      '--x': 50 - Math.sin(theta) * 49 + '%',
                      '--y': 50 + Math.cos(theta) * 49 + '%',
                      '--i': j,
                      '--n': seats.length,
                    }}
                  >
                    {p.reaction && <Reaction key={p.reaction.at} p={p} now={r.now} />}
                    {(!folded || (p.bot && r.showBotFolds && p.cards[0] !== '?')) &&
                      p.cards.length > 0 && (
                        <div className="cards pocket">
                          {p.cards.map((c, k) => (
                            <Card key={r.hand + '-' + k} value={c} best={best} />
                          ))}
                        </div>
                      )}
                    <div className="plate">
                      {you ? (
                        <button
                          className="avatar-button"
                          aria-label="Edit avatar"
                          title="Edit avatar"
                          onClick={() => open('avatar')}
                        >
                          <Avatar value={p.avatar} name={p.name} />
                        </button>
                      ) : (
                        <Avatar value={p.avatar} name={p.name} />
                      )}
                      <div>
                        <div className="name">
                          {p.id === r.host && <Crown />}
                          <b>{p.name}</b>
                          {you && ' (you)'}
                        </div>
                        <strong>{fmt(p.stack)}</strong>
                      </div>
                      {p.id === r.button && <span className="dealer">D</span>}
                      {p.role && <small>{p.role}</small>}
                    </div>
                    <span className="action">
                      {p.outHand
                        ? 'Out in #' + p.place
                        : p.place === 1
                          ? 'Champion'
                          : playing && p.cards.length && !p.stack && !p.fold
                            ? 'All in'
                            : !p.online
                              ? 'Offline'
                              : p.away
                                ? 'Sitting out'
                                : p.bot && waiting
                                  ? 'Bot'
                                  : p.won
                                    ? '+' + fmt(p.won)
                                    : p.rank ||
                                      p.action ||
                                      (p.bet
                                        ? fmt(p.bet)
                                        : playing && !p.cards.length
                                          ? 'Next hand'
                                          : !p.stack
                                            ? 'Out of chips'
                                            : '')}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
          {holding && (
            <div className="live-hand" role="status">
              <span>Your hand</span>
              <b>{holding.label}</b>
            </div>
          )}
          <div className="controls">
            {r.paused ? (
              <b>Waiting for the host to resume</b>
            ) : r.options ? (
              <BetBar
                learning={r.practice && r.settings.botLevel === 'beginner'}
                key={r.turn}
                o={r.options}
                pot={r.pot}
                busy={busy}
                act={(move, amount) => send('act', { move, amount, turn: r.turn })}
              />
            ) : (
              <div className="row">
                {!me.place &&
                  (me.away ? (
                    <button className="btn" onClick={() => send('away', { value: false })}>
                      Return
                    </button>
                  ) : (
                    !waiting && (
                      <button className="btn" onClick={() => send('away', { value: true })}>
                        <Armchair />
                        Sit out
                      </button>
                    )
                  ))}
                {!playing && coach && (
                  <button className="btn" onClick={() => open('coach')}>
                    <GraduationCap />
                    Coach
                  </button>
                )}
                {r.phase === 'result' && !r.reveal && seats.some((p) => p.bot && p.won > 0) && (
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => send('botWins', { value: !r.showBotWins })}
                  >
                    {r.showBotWins ? 'Hide winning cards' : 'Show winning cards'}
                  </button>
                )}
                {!playing && seats.some((p) => p.bot && p.fold) && (
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => send('botFolds', { value: !r.showBotFolds })}
                  >
                    {r.showBotFolds ? 'Hide bot folds' : 'Show bot folds'}
                  </button>
                )}
                {!playing && !!me.won && !r.reveal && !me.shown && (
                  <button className="btn" onClick={() => send('show')}>
                    Show cards
                  </button>
                )}
                {!playing && r.history?.at(-1)?.hand === r.hand && (
                  <button className="btn" onClick={() => open('log')}>
                    <History />
                    Replay
                  </button>
                )}
                {!playing && host && !final && (
                  <button
                    className="btn primary"
                    disabled={!enough || busy}
                    onClick={() => send('deal')}
                  >
                    <Play />
                    {waiting
                      ? r.settings.tournament
                        ? 'Start tournament'
                        : 'Deal first hand'
                      : 'Next hand'}
                  </button>
                )}
                {!host && !playing && !final && <b>Waiting for host</b>}
                {waiting && !enough && (
                  <button className="btn" onClick={() => open('invite')}>
                    <Plus />
                    Invite
                  </button>
                )}
                {!waiting && !playing && !enough && host && !final && (
                  <button className="btn" onClick={() => open('players')}>
                    Manage chips
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        {pinned && (
          <aside className="side-panel chat-panel" aria-label="Table chat">
            <div className="row between">
              <h2>Table chat</h2>
              <div className="row">
                <Button label="Open chat in a window" onClick={() => chat.mode('window')}>
                  <Maximize2 />
                </Button>
                <Button label="Close chat" onClick={() => closePanel('chat')}>
                  <X />
                </Button>
              </div>
            </div>
            <TableChat {...chat} pinned />
          </aside>
        )}
        {guide && (
          <aside id="hand-guide" className="side-panel" aria-label="Hand rankings">
            <div className="row between">
              <h2>Hand rankings</h2>
              <Button label="Close rankings" onClick={() => closePanel('rankings')}>
                <X />
              </Button>
            </div>
            <small>Strongest to weakest</small>
            <Rankings current={holding?.category} />
            <p>Gold marks the cards that make the hand. Kickers can break a tie.</p>
          </aside>
        )}
      </div>
    </div>
  )
}

function getToken() {
  let token = localStorage.getItem('river-key')
  if (!token) {
    token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('')
    localStorage.setItem('river-key', token)
  }
  return token
}
async function tableRequest(body) {
  const res = await fetch('/api/table', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: body.account || body.op.startsWith('auth') ? undefined : getToken(),
      ...body,
    }),
    keepalive: body.op === 'voiceLeave',
    signal: AbortSignal.timeout(12000),
  })
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status })
  return data
}
export default function App({ standalone }) {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  const theme = {
    dark,
    toggle() {
      const next = dark ? 'light' : 'dark'
      document.documentElement.dataset.theme = next
      document
        .querySelector('meta[name=theme-color]')
        ?.setAttribute('content', dark ? '#fcf5e5' : '#101916')
      localStorage.setItem('river-theme', next)
      setDark(!dark)
    },
  }
  const sound = useTableAudio()
  const request = (body) => tableRequest(body)
  const [r, setRoom] = useState(null),
    [modal, setModal] = useState(''),
    [name, setName] = useState(''),
    [code, setCode] = useState('')
  const [s, set] = useState(defaults),
    [signed, sign] = useState(standalone.username),
    [busy, setBusy] = useState(false)
  const [message, write] = useState(''),
    [toast, flash] = useState(''),
    [err, error] = useState(''),
    [offline, disconnect] = useState(false)
  const [target, pick] = useState(null),
    [amt, amount] = useState(0),
    [read, mark] = useState(0)
  const [avatar, setAvatar] = useState(null)
  useEffect(() => {
    let active = true
    tableRequest({ op: 'avatarGet', account: signed })
      .then((data) => {
        if (active) setAvatar((current) => current || data.avatar)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [signed])
  const [panels, setPanels] = useState([])
  function pin(name, visible) {
    setPanels((prev) =>
      visible ? [...prev.filter((p) => p !== name), name] : prev.filter((p) => p !== name),
    )
  }
  const [personal, setPersonal] = useState(null)
  const [club, setClub] = useState(null)
  const current = useRef(null),
    timer = useRef(null),
    sending = useRef(false),
    session = useRef(false)
  const host = r && r.host === r.me,
    playing = r?.phase === 'playing'
  const style = personal || r?.appearance || original
  function storeDesign(code, design) {
    const key = 'river-design-' + code
    if (design) localStorage.setItem(key, JSON.stringify(design))
    else localStorage.removeItem(key)
    setPersonal(design)
  }
  function saveDesign(scope, design) {
    if (scope === 'table') send('appearance', { style: design })
    else {
      storeDesign(r.code, design)
      open('')
    }
  }
  function notify(text) {
    clearTimeout(timer.current)
    flash(text)
    timer.current = setTimeout(() => flash(''), 3200)
  }
  function open(panel, p) {
    error('')
    if (panel === 'settings') set(r.settings)
    if (panel === 'create') {
      set(defaults)
      setClub(p || null)
    }
    if (panel === 'bot') pick(p || null)
    if (p && panel !== 'create') {
      pick(p)
      amount(p.stack)
    }
    setModal(panel)
  }
  function home() {
    current.current = null
    setRoom(null)
    setCode('')
    open('')
    setPanels([])
    mark(0)
    write('')
    disconnect(false)
    window.history.replaceState({}, '', '/')
  }
  function accept(data) {
    disconnect(false)
    if (data.left) {
      home()
      return
    }
    if (data.unchanged) return
    if (current.current && data.version < current.current.version) return
    if (!current.current)
      mark(Number(sessionStorage.getItem('river-read-' + data.code + '-' + data.me)) || 0)
    if (!current.current) {
      let stored
      try {
        stored = JSON.parse(localStorage.getItem('river-design-' + data.code))
      } catch {}
      setPersonal(validFinish(stored) ? stored : null)
    }
    const asked = data.visitors?.find(
      (x) => !current.current?.visitors?.some((old) => old.id === x.id),
    )
    if (asked) notify('@' + asked.username + ' wants to join. Open Players to respond.')
    current.current = data
    setRoom(data)
  }
  async function voiceRequest(payload) {
    const data = await request({ ...payload, code: r.code, account: signed })
    if (current.current?.code === r.code) accept(data)
    return current.current?.code === r.code
      ? { ...current.current, voiceTicket: data.voiceTicket }
      : data
  }
  async function send(op, extra = {}) {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    error('')
    try {
      const entering = op === 'create' || op === 'join' || op === 'friendEnter'
      if (entering) session.current = signed
      const data = await request({ op, code: r?.code || code, account: session.current, ...extra })
      if (op === 'avatarSet') {
        setAvatar(extra.avatar)
        if (!r) {
          open('')
          return
        }
      }
      if (op === 'socialFriend') {
        open('players')
        notify('Request sent. They can accept in Friends & groups.')
        return
      }
      if (entering) {
        if (!extra.practice) localStorage.setItem('river-name', extra.name || name)
        else localStorage.setItem('river-level', extra.settings.botLevel)
        window.history.replaceState({}, '', '/?room=' + data.code)
        setCode(data.code)
      }
      accept(data)
      if (op === 'appearance') storeDesign(r.code, null)
      if (op === 'chat') write((draft) => (draft === extra.message ? '' : draft))
      else if (['admit', 'deny', 'chips', 'pass', 'remove', 'addBot', 'configureBot'].includes(op))
        open('players')
      else if (!['lock', 'react', 'botFolds', 'botWins'].includes(op)) open('')
    } catch (e) {
      if (e.status === 401) sign('')
      const text = e.status ? e.message : 'Connection failed. Please try again.'
      if (modal) error(text)
      else notify(text)
    } finally {
      sending.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    let gone = false
    const room = new URLSearchParams(window.location.search).get('room')?.toUpperCase()
    setName(standalone.username || localStorage.getItem('river-name') || '')
    if (room && /^[A-Z0-9]{6}$/.test(room)) setCode(room)
    ;(async () => {
      try {
        const signed = standalone.username
        if (gone) return
        if (current.current) return
        sign(signed)
        session.current = signed
        if (!room || !/^[A-Z0-9]{6}$/.test(room)) return
        const data = await request({ op: 'sync', code: room, account: signed })
        if (!gone && !current.current) {
          if (data.left) open('join')
          else accept(data)
        }
      } catch {
        if (room && !gone) open('join')
      }
    })()
    return () => {
      gone = true
    }
  }, [])
  useEffect(() => {
    if (!r) return
    let stopped = false,
      id
    async function poll() {
      const old = current.current
      if (!old || stopped) return
      try {
        const data = await request({
          op: 'sync',
          account: session.current,
          code: old.code,
          version: old.version,
        })
        if (stopped || !current.current || old.code !== current.current.code) return
        accept(data)
        if (data.left) notify('Your seat was removed.')
      } catch (e) {
        if (stopped) return
        if (e.status === 401) sign('')
        if (e.status === 404 || e.status === 401) {
          home()
          notify(e.message)
          return
        }
        disconnect(true)
      }
      if (!stopped) {
        const table = current.current
        const interval =
          table?.phase === 'playing' ? Math.max(1000, (table.players.length || 1) * 180) : 2100
        id = setTimeout(poll, document.hidden ? 7000 : interval)
      }
    }
    id = setTimeout(poll, 800)
    return () => {
      stopped = true
      clearTimeout(id)
    }
  }, [r?.code])
  useEffect(() => {
    if (r && read) sessionStorage.setItem('river-read-' + r.code + '-' + r.me, String(read))
  }, [read, r?.code, r?.me])
  const chat = {
    r,
    send,
    busy,
    message,
    write,
    mark,
    covered: !!modal && modal !== 'chat',
    unread: r?.chat.filter((m) => m.seat !== r.me && sequence(m) > read).length || 0,
    mode(next) {
      localStorage.setItem('river-chat-mode', next)
      pin('chat', next === 'side')
      open(next === 'side' ? '' : 'chat')
    },
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value)
      notify('Copied to clipboard')
    } catch {
      window.prompt('Copy to share', value)
    }
  }
  const hostGone = r && !r.players.some((p) => p.id === r.host && p.online)
  const reserved = playing || !!(r?.tournament && !r.tournament.final)
  return (
    <>
      {!r ? (
        <Lobby {...{ open, theme, signed, busy, avatar }} />
      ) : (
        <Table
          {...{
            r,
            open,
            send,
            busy,
            copy,
            offline,
            sound,
            theme,
            chat,
            panels,
            pin,
            style,
            voiceRequest,
          }}
        />
      )}
      {modal && (
        <Modal
          key={modal}
          title={
            modal === 'performance'
              ? 'My stats'
              : modal === 'identity'
                ? signed
                  ? 'My account'
                  : 'Welcome to River Club'
                : modal === 'practice'
                  ? 'Practice with bots'
                  : modal === 'bot'
                    ? target
                      ? 'Edit ' + target.name
                      : 'Add a bot'
                    : titles[modal]
          }
          close={() => open(modal === 'bot' ? 'players' : '')}
        >
          {modal === 'performance' && (
            <Dashboard
              style={style}
              signed={signed}
              load={(filters) => request({ op: 'performance', account: signed, ...filters })}
              current={r?.history?.at(-1)?.hand}
              onTurn={!!r?.options && !r.paused}
              close={() => open('')}
              practice={!r ? () => open('practice') : null}
            />
          )}
          {modal === 'practice' && (
            <Practice
              busy={busy}
              start={(botLevel, botCount, config, showBotFolds, instantFolds, showBotWins) =>
                send('create', {
                  practice: true,
                  botCount,
                  showBotFolds,
                  instantFolds,
                  showBotWins,
                  name: 'Player',
                  settings: { ...config, botLevel },
                })
              }
            />
          )}
          {modal === 'standings' && r?.settings.tournament && <Standings r={r} />}
          {modal === 'bot' && r && (
            <BotForm
              player={target}
              r={r}
              busy={busy}
              save={(opts) => send(target ? 'configureBot' : 'addBot', { ...opts, id: target?.id })}
            />
          )}
          {modal === 'avatar' && (
            <AvatarEditor
              value={r?.players.find((p) => p.id === r.me)?.avatar || avatar}
              busy={busy}
              signed={signed}
              save={(avatar) => send('avatarSet', { avatar, code: r?.code, account: signed })}
            />
          )}
          {modal === 'identity' && <standalone.Identity signed={signed} api={request} />}
          {modal === 'groups' && (
            <Groups
              api={(body) => request({ ...body, account: signed })}
              {...{ open, copy, busy, signed }}
              enter={(id) => send('friendEnter', { id })}
              initial={r?.club?.id}
              inRoom={!!r}
              start={(g) => open('create', g)}
              join={(room, nickname) => send('join', { code: room, name: nickname })}
            />
          )}
          {modal === 'safety' && target && r && (
            <Safety
              player={{ seat: target.id, name: target.name, block: target.block }}
              api={(b) => request({ ...b, code: r.code, account: signed })}
              cancel={() => open('players')}
              done={async (message) => {
                try {
                  const fresh = await request({ op: 'sync', account: signed, code: r.code })
                  if (current.current?.code === r.code) accept(fresh)
                } catch {}
                if (current.current?.code === r.code) {
                  open('players')
                  notify(message)
                }
              }}
            />
          )}
          {modal === 'friend' && target && (
            <>
              <p>
                Send {target.name} a friend request in River Club? They can accept from Friends
                &amp; groups in the lobby.
              </p>
              <button
                className="btn primary full"
                disabled={busy}
                onClick={() => send('socialFriend', { seat: target.id })}
              >
                <UserPlus />
                Send friend request
              </button>
            </>
          )}
          {modal === 'rules' && <Rules />}
          {modal === 'design' && r && (
            <Appearance key={String(host)} {...{ host, style, personal, busy, save: saveDesign }} />
          )}
          {['create', 'join'].includes(modal) && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                send(modal, {
                  name: modal === 'create' && club ? club.nickname : name.trim(),
                  settings: s,
                  club: modal === 'create' ? club?.id : null,
                })
              }}
            >
              {modal === 'create' && club ? (
                <p>
                  <b>{club.title}</b> as {club.nickname}
                  <br />
                  Only group members can join. Results go to the group leaderboard.
                </p>
              ) : (
                <>
                  <p>
                    {signed ? (
                      'Signed in as @' + signed
                    ) : (
                      <>
                        Play as a guest or{' '}
                        <button type="button" className="signin" onClick={() => open('identity')}>
                          sign in
                        </button>{' '}
                        to switch devices.
                      </>
                    )}
                  </p>
                  <label>
                    Display name
                    <input
                      autoFocus
                      required
                      maxLength={16}
                      autoComplete="nickname"
                      placeholder="Your name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                </>
              )}
              {modal === 'join' ? (
                <label>
                  Room code
                  <input
                    required
                    className="codeInput"
                    minLength={6}
                    maxLength={6}
                    placeholder="ABC123"
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                  />
                </label>
              ) : (
                <RoomFields s={s} set={set} />
              )}
              <button className="btn primary full" disabled={busy}>
                {modal === 'create' ? 'Create room' : 'Join room'}
              </button>
            </form>
          )}
          {modal === 'invite' && r && (
            <>
              <p>
                {r.club
                  ? 'Only members of ' + r.club.title + ' can use this room code.'
                  : 'Share this code or a direct link. Anyone with it can take an open seat while the room is unlocked.'}
              </p>
              {r.club && (
                <button className="text" onClick={() => open('groups')}>
                  <UsersRound />
                  Open group
                </button>
              )}
              <button className="code" onClick={() => copy(r.code)}>
                {r.code}
                <Copy />
              </button>
              {r.settings.locked && (
                <p>
                  {r.tournament
                    ? 'Tournament in progress. Only seated players can reconnect.'
                    : 'Room locked. The host can unlock it in settings.'}
                </p>
              )}
              <button
                className="btn primary full"
                onClick={() => copy(window.location.origin + '/?room=' + r.code)}
              >
                <Link2 />
                Copy invite link
              </button>
            </>
          )}
          {modal === 'settings' && r && (
            <>
              <button className="text design-link" onClick={() => open('design')}>
                <Palette />
                Customize table
              </button>
              {r.players.some((p) => p.bot) && (
                <div className="fold-setting">
                  <label className="toggle">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={!!r.showBotWins}
                      onChange={(e) => send('botWins', { value: e.target.checked })}
                    />
                    Show winning bot cards
                  </label>
                  <p className="fine">See what a bot won with when everyone else folded.</p>
                  <label className="toggle">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={!!r.showBotFolds}
                      onChange={(e) => send('botFolds', { value: e.target.checked })}
                    />
                    Show folded bot cards
                  </label>
                  {r.solo && r.showBotFolds && (
                    <label className="toggle">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={r.instantFolds}
                        onChange={(e) =>
                          send('botFolds', { value: true, instant: e.target.checked })
                        }
                      />
                      Show cards as soon as a bot folds
                    </label>
                  )}
                  {r.showBotFolds && !r.instantFolds && (
                    <p className="fine">You’ll see folded bot cards at the end of the hand.</p>
                  )}
                </div>
              )}
              {r.tournament ? (
                <>
                  <button className="text" onClick={() => open('standings')}>
                    <Trophy />
                    Tournament standings
                  </button>
                  <p>
                    Seats and settings locked at the first deal. Sitting out still costs blinds.
                  </p>
                </>
              ) : (
                <>
                  <div className="row between">
                    <b>{r.settings.locked ? 'Room locked' : 'Room unlocked'}</b>
                    {host && (
                      <button className="btn small" onClick={() => send('lock')}>
                        {r.settings.locked ? <LockOpen /> : <Lock />}
                        {r.settings.locked ? 'Unlock' : 'Lock'}
                      </button>
                    )}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      send('settings', { settings: { ...s, locked: r.settings.locked } })
                    }}
                  >
                    <fieldset disabled={!host || playing}>
                      <RoomFields
                        s={host ? s : r.settings}
                        set={set}
                        started={r.hand > 0}
                        bots={r.players.some((p) => p.bot)}
                      />
                    </fieldset>
                    <p>
                      {!host
                        ? 'Only the host can change settings.'
                        : playing
                          ? 'Edit between hands.'
                          : r.hand
                            ? 'Starting chips apply to new seats. Change existing stacks in Players.'
                            : 'Changes apply to all seats.'}
                    </p>
                    {host && !playing && (
                      <button className="btn primary full" disabled={busy}>
                        Save settings
                      </button>
                    )}
                  </form>
                </>
              )}
              <button className="btn full" onClick={() => open('players')}>
                <UsersRound />
                Manage players
              </button>
              <button className="text sub" onClick={() => open('rules')}>
                <BookOpen />
                How to play
              </button>
            </>
          )}
          {modal === 'players' && r && (
            <>
              {host && !!r.visitors?.length && (
                <section className="join-queue">
                  <h3>Join requests</h3>
                  {r.visitors.map((v) => (
                    <div className="person" key={v.id}>
                      <div>
                        <b>@{v.username}</b>
                        <small>Friend of {v.via}</small>
                      </div>
                      <button
                        className="btn small"
                        disabled={busy}
                        onClick={() => send('admit', { id: v.id })}
                      >
                        Accept
                      </button>
                      <button
                        className="text"
                        disabled={busy}
                        onClick={() => send('deny', { id: v.id })}
                      >
                        Deny
                      </button>
                    </div>
                  ))}
                </section>
              )}
              {r.club && (
                <button className="text design-link" onClick={() => open('groups')}>
                  <Trophy />
                  {r.club.title} leaderboard
                </button>
              )}
              <button className="text design-link" onClick={() => open('stats')}>
                <ChartNoAxesColumn />
                Session statistics
              </button>
              <button className="text design-link" onClick={() => open('performance')}>
                <UserRound />
                My stats
              </button>
              <button className="text design-link" onClick={() => open('avatar')}>
                <Avatar value={r.players.find((p) => p.id === r.me)?.avatar || avatar} />
                Edit avatar
              </button>
              {r.players.map((p) => (
                <div className="person" key={p.id}>
                  <Avatar value={p.avatar} name={p.name} />
                  <div>
                    <b>
                      {p.name}
                      {p.id === r.host ? ' (host)' : p.bot ? ' (bot)' : ''}
                    </b>
                    <small>
                      {p.bot
                        ? levelLabel(p.level || r.settings.botLevel) + ', ' + styleLabel(p.style)
                        : !p.online
                          ? 'Offline'
                          : p.away
                            ? 'Sitting out'
                            : 'At table'}
                      <br />
                      {fmt(p.stack)} chips
                    </small>
                  </div>
                  {p.voice && (
                    <span title={p.voice.muted ? 'Listening' : 'Live mic'}>
                      {p.voice.muted ? <MicOff /> : <Mic />}
                    </span>
                  )}
                  {!p.bot && p.id !== r.me && (
                    <Button
                      label={(p.block ? 'Manage block for ' : 'Block or report ') + p.name}
                      onClick={() => open('safety', p)}
                    >
                      <Shield fill={p.block ? 'currentColor' : 'none'} />
                    </Button>
                  )}
                  {!p.bot && !p.silenced && p.id !== r.me && (
                    <Button
                      label={'Add ' + p.name + ' as a friend'}
                      onClick={() => open('friend', p)}
                    >
                      <UserPlus />
                    </Button>
                  )}
                  {host && (
                    <div className="row">
                      {p.bot && !playing && !r.tournament && (
                        <Button label={'Edit ' + p.name} onClick={() => open('bot', p)}>
                          <Settings2 />
                        </Button>
                      )}
                      {!playing && !r.settings.tournament && (
                        <Button label="Set chips" onClick={() => open('chips', p)}>
                          <Coins />
                        </Button>
                      )}
                      {p.id !== r.me && !p.bot && (
                        <Button label="Make host" onClick={() => open('pass', p)}>
                          <Crown />
                        </Button>
                      )}
                      {p.id !== r.me && !playing && !r.tournament && (
                        <Button label="Remove" onClick={() => open('remove', p)}>
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              ))}
              {host && !r.settings.tournament && (
                <p>
                  {playing
                    ? 'Edit bots, change stacks or remove players between hands.'
                    : 'Use the chips icon to adjust stacks or give a rebuy.'}
                </p>
              )}
              {host && !playing && !r.tournament && r.players.length < r.settings.max && (
                <button className="btn full" onClick={() => open('bot')}>
                  <Plus />
                  Add bot
                </button>
              )}
              {hostGone && (
                <button className="btn full" onClick={() => send('claim')}>
                  Take over as host
                </button>
              )}
              {!r.tournament && (
                <button className="btn full" onClick={() => open('invite')}>
                  Invite friends
                </button>
              )}
            </>
          )}
          {modal === 'chips' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                send('chips', { id: target.id, amount: amt })
              }}
            >
              <label>
                New chip total for {target.name}
                <input
                  type="number"
                  required
                  min="0"
                  max="10000000"
                  value={amt}
                  onChange={(e) => amount(e.target.value === '' ? '' : +e.target.value)}
                />
              </label>
              <button type="button" className="text" onClick={() => amount(r.settings.stack)}>
                <RotateCcw />
                Reset to {fmt(r.settings.stack)}
              </button>
              <button className="btn primary full">Set chips</button>
            </form>
          )}
          {['remove', 'pass'].includes(modal) && (
            <>
              <p>
                {modal === 'remove'
                  ? 'Remove ' + target.name + ' and their chips from this table?'
                  : 'Give ' + target.name + ' control of this table?'}
              </p>
              <button className="btn primary full" onClick={() => send(modal, { id: target.id })}>
                Confirm
              </button>
            </>
          )}
          {modal === 'leave' && r && (
            <>
              <p>
                {r.tournament && !r.tournament.final
                  ? 'You can rejoin with this code. Your seat stays in the tournament and keeps paying blinds.'
                  : playing
                    ? 'Your seat and chips are reserved during this hand. You can sit out now and rejoin with this code.'
                    : 'Leaving gives up your seat and chips. If you’re hosting, another player takes over.'}
              </p>
              <button
                className="btn primary full"
                onClick={async () => {
                  if (reserved) {
                    await send('away', { value: true })
                    if (current.current?.players.find((x) => x.id === r.me)?.away) home()
                  } else send('leave')
                }}
              >
                {reserved ? 'Sit out and leave' : 'Leave table'}
              </button>
            </>
          )}
          {(modal === 'log' || modal === 'stats' || modal === 'coach') && r && (
            <HistoryPanel
              initial={modal}
              r={r}
              style={style}
              close={() => open('')}
              save={(payload) => request({ ...payload, account: session.current })}
              load={(hand) =>
                request({ op: 'replay', code: r.code, hand, account: session.current })
              }
            >
              <div className="feed">
                {[...r.log].reverse().map((line, i) => (
                  <div key={i}>
                    <b>{line.hand ? '#' + line.hand : 'Lobby'}</b>{' '}
                    {line.text.replace(
                      /\b([2-9TJQKA])([schd])\b/g,
                      (_, a, b) => a + { s: '♠', h: '♥', c: '♣', d: '♦' }[b],
                    )}
                  </div>
                ))}
              </div>
            </HistoryPanel>
          )}
          {modal === 'chat' && r && <TableChat {...chat} />}
          {err && (
            <p className="error" role="alert">
              {err}
            </p>
          )}
          {toast && <p className="notice">{toast}</p>}
        </Modal>
      )}
      {!modal && toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}
