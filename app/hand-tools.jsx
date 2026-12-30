import { useEffect, useState, useRef } from 'react'
import { Share2, Copy } from 'lucide-react'
import {
  Star,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Check,
  RotateCcw,
} from 'lucide-react'
import { frameAt, finishes, original } from '../lib/table-tools.mjs'
import { review } from '../lib/coach.mjs'
import { useMemo } from 'react'

const fmt = (n) => n.toLocaleString('en-US')
export function Card({ value, best }) {
  if (!value) return <span className="card empty" />
  if (value === '?') return <span className="card back" aria-label="Face down" />
  const [rank, suit] = value
  const winner = best?.includes(value)
  return (
    <span className={'card ' + suit + (winner ? ' winning' : best?.length ? ' unused' : '')}>
      <b>{rank === 'T' ? '10' : rank}</b>
      <span>{{ s: '♠', h: '♥', c: '♣', d: '♦' }[suit]}</span>
      {winner && <span className="sr-only">Winning card</span>}
    </span>
  )
}
export function useWinners(players, hand) {
  const [selection, select] = useState({})
  const winners = players.filter((p) => p.won && p.best?.length === 5)
  const i = selection.hand === hand && selection.index < winners.length ? selection.index : 0
  const winner = winners[i]
  return {
    best: winner?.best,
    choice: winners.length > 1 && (
      <button
        type="button"
        className="winner-select"
        title="Highlight the next winner’s five cards"
        onClick={() => select({ hand, index: (i + 1) % winners.length })}
      >
        {winner.name} +{fmt(winner.won)} with {winner.rank}{' '}
        <strong>
          {i + 1}/{winners.length}
        </strong>
      </button>
    ),
  }
}
function Stats({ r }) {
  const seats = [...r.players, ...(r.departed || []).map((p) => ({ ...p, left: true }))]
  const [seat, setSeat] = useState(r.me)
  const focus = seats.find((p) => p.id === seat) || seats[0]
  const s = focus.stats || {}
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : 'N/A')
  const signed = (n) => (n > 0 ? '+' : '') + fmt(n || 0)
  return (
    <>
      <div className="stat-detail">
        <div className="row between">
          <h3>{focus.name}</h3>
          <b>
            {focus.left ? 'Left table' : focus.bot ? 'Bot' : focus.id === r.me ? 'You' : 'Player'}
          </b>
        </div>
        <dl>
          {[
            ['Hands', s.hands || 0],
            ['Wins', s.wins || 0],
            ['Win rate', pct(s.wins, s.hands)],
            ['Net chips', signed(s.net)],
            ['Biggest win', fmt(s.biggest || 0)],
            ['Aggression', pct(s.raises, s.actions)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="scoreboard">
        <div>
          <span>Player</span>
          <span>Hands</span>
          <span>Wins</span>
          <span>Net</span>
        </div>
        {seats.map((p) => (
          <button key={p.id} aria-pressed={focus.id === p.id} onClick={() => setSeat(p.id)}>
            <b>
              {p.name}
              {p.left ? ' (left)' : p.id === r.me ? ' (you)' : ''}
            </b>
            <span>{p.stats?.hands || 0}</span>
            <span>{p.stats?.wins || 0}</span>
            <span>{signed(p.stats?.net)}</span>
          </button>
        ))}
      </div>
      <p className="fine">
        Choose a seat for details. Net chips exclude stack adjustments. A split counts as a win.
        Biggest win is the largest payout. Aggression is the percentage of actions that were bets or
        raises. Only completed hands count.
      </p>
    </>
  )
}
function Replay({ record, style, autoplay, shared = false }) {
  const [index, seek] = useState(0),
    [running, run] = useState(!!autoplay),
    [fast, speed] = useState(false)
  const f = frameAt(record, index)
  const { best, choice } = useWinners(f.players, record.hand)
  useEffect(() => {
    if (!running) return
    if (f.done) {
      run(false)
      return
    }
    const id = setTimeout(() => seek(index + 1), fast ? 650 : 1450)
    return () => clearTimeout(id)
  }, [running, index, f.done, fast])
  function jump(n) {
    run(false)
    seek(n)
  }
  return (
    <div className="replayer" {...designAttrs(style)}>
      <div className="replay-felt">
        <div className="row between">
          <b>{f.street}</b>
          <span className="pot">
            <span className="chips" />
            Pot {fmt(f.pot)}
          </span>
        </div>
        <div className="cards">
          {Array.from({ length: 5 }, (_, i) => (
            <Card key={i} value={f.board[i]} best={best} />
          ))}
        </div>
        <div className="play-action">{choice || f.text}</div>
      </div>
      <div className="row scrub">
        <input
          type="range"
          aria-label="Replay position"
          min={0}
          max={f.end}
          value={index}
          onChange={(e) => jump(+e.target.value)}
        />
        <span>
          {index} / {f.end}
        </span>
      </div>
      <div className="row playback">
        <button aria-label="First action" disabled={!index} onClick={() => jump(0)}>
          <SkipBack />
        </button>
        <button aria-label="Previous action" disabled={!index} onClick={() => jump(index - 1)}>
          <ChevronLeft />
        </button>
        <button
          className="play"
          aria-label={running ? 'Pause replay' : 'Play replay'}
          onClick={() => {
            if (f.done) seek(0)
            run(!running)
          }}
        >
          {running ? <Pause /> : <Play />}
        </button>
        <button aria-label="Next action" disabled={f.done} onClick={() => jump(index + 1)}>
          <ChevronRight />
        </button>
        <button aria-label="Show result" disabled={f.done} onClick={() => jump(f.end)}>
          <SkipForward />
        </button>
        <button aria-label="Change replay speed" onClick={() => speed(!fast)}>
          {fast ? '2×' : '1×'}
        </button>
      </div>
      <div className="replay-seats">
        {f.players.map((p) => (
          <div
            className={
              'replay-seat' +
              (p.id === f.actor || p.won ? ' selected' : '') +
              (p.fold ? ' folded' : '')
            }
            key={p.id}
          >
            <div className="cards">
              {p.cards.map((value, i) => (
                <Card key={i} value={value} best={best} />
              ))}
            </div>
            <div>
              <b>
                {p.name}
                {p.own && !shared ? ' (you)' : ''}
              </b>
              {record.button === p.id && <small> D</small>}
              <div>{fmt(p.stack)}</div>
            </div>
            <span>{p.action}</span>
          </div>
        ))}
      </div>
      {f.done && choice && <p className="fine">{f.text}</p>}
    </div>
  )
}
export function SharedReplay({ link }) {
  const [record, setRecord] = useState(null),
    [error, fail] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/table', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'sharedHand', link }),
    })
      .then(async (res) => {
        if (res.status === 404)
          return fail('This link is invalid or the player stopped sharing this hand.')
        if (!res.ok) throw Error()
        setRecord(await res.json())
      })
      .catch(() => {
        if (!controller.signal.aborted) fail('Couldn’t load the replay. Refresh to try again.')
      })
    return () => controller.abort()
  }, [link])
  return (
    <main className="shared-view">
      <header>
        <a className="brand" href="/">
          <img src="/favicon.svg" alt="" />
          River Club
        </a>
        <a className="btn small" href="/">
          Play poker
        </a>
      </header>
      <section>
        <h2>Shared replay{record ? ' · Hand ' + record.hand : ''}</h2>
        {error ? (
          <p role="alert">{error}</p>
        ) : record ? (
          <>
            <p className="fine">
              You’re watching from the sharer’s seat. Other cards only appear if they were shown at
              showdown.
            </p>
            <Replay record={record} shared />
          </>
        ) : (
          <p role="status">Loading hand…</p>
        )}
      </section>
    </main>
  )
}
function Coach({ record }) {
  const steps = useMemo(() => review(record), [record])
  const hero = record.seats.find((p) => p.own)
  return (
    <div className="coaching">
      <div className="row">
        <div className="cards">
          {hero.cards.map((c) => (
            <Card key={c} value={c} />
          ))}
        </div>
        <b>
          {steps.length} {steps.length === 1 ? 'decision' : 'decisions'} in hand {record.hand}
        </b>
      </div>
      <p className="fine">
        Equity estimates your share of the pot against random hands. Each estimate uses only your
        cards and the board at the time. Future bets and opponent tendencies can change the
        decision.
      </p>
      {!steps.length && <p>No manual decisions in this hand.</p>}
      {steps.map((d, i) => (
        <section key={i}>
          <div className="row between">
            <b>
              {d.street}, {d.action}
            </b>
            <small>{d.made}</small>
          </div>
          {!!d.board.length && (
            <div className="cards">
              {d.board.map((c) => (
                <Card key={c} value={c} />
              ))}
            </div>
          )}
          <div className="coach-numbers">
            Estimated equity of {d.share} against {d.opponents} {d.opponents === 1 ? 'bot' : 'bots'}
            .{' '}
            {d.call
              ? 'Calling ' + fmt(d.call) + ' into ' + fmt(d.pot) + ' needs ' + d.need + ' equity.'
              : 'You could check for free.'}
          </div>
          <p>{d.tip}</p>
        </section>
      ))}
    </div>
  )
}
export function HandReview({ record, style, coach = false, save, autoplay = false }) {
  const canReview = record.seats.some((p) => p.own && p.id === record.trainee)
  const [reviewing, setReview] = useState(coach && canReview)
  const [favorite, mark] = useState(!!record.favorite)
  const [pending, wait] = useState(false),
    [error, fail] = useState('')
  const [link, setLink] = useState(record.link),
    [sharing, expand] = useState(false),
    [notice, notify] = useState('')
  const field = useRef(null)
  const url = link ? location.origin + '/#replay=' + link : ''
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      notify('Link copied.')
    } catch {
      field.current?.select()
      notify('Select and copy the link above.')
    }
  }
  async function update(op, value) {
    if (pending) return
    wait(true)
    fail('')
    notify('')
    try {
      const result = await save({ op, game: record.game, hand: record.hand, value })
      if (op === 'favoriteHand') {
        mark(result.favorite)
        if (!result.favorite) {
          if (link) notify('Sharing stopped.')
          setLink(null)
          expand(false)
        }
      } else {
        setLink(result.link)
        if (!result.link) notify('Sharing stopped. The old link no longer works.')
      }
    } catch {
      fail('Couldn’t save that change. Please try again.')
    } finally {
      wait(false)
    }
  }
  return (
    <>
      {(canReview || record.game) && (
        <div className="review-actions">
          {canReview && (
            <button className="text" onClick={() => setReview(!reviewing)}>
              {reviewing ? 'Watch replay' : 'Review with Coach'}
            </button>
          )}
          {record.game && (
            <div className="row share-actions">
              {favorite && (
                <button
                  className="text"
                  aria-expanded={sharing}
                  onClick={() => {
                    expand(!sharing)
                    notify('')
                  }}
                >
                  <Share2 />
                  {link ? 'Manage link' : 'Share'}
                </button>
              )}
              <button
                className="favorite-toggle"
                disabled={pending}
                aria-pressed={favorite}
                title={favorite ? 'Remove from favorites' : 'Add to favorites'}
                onClick={() => update('favoriteHand', !favorite)}
              >
                <Star fill={favorite ? 'currentColor' : 'none'} />
                {favorite ? 'Favorited' : 'Favorite'}
              </button>
            </div>
          )}
        </div>
      )}
      {sharing && favorite && (
        <section className="share-panel">
          <p>
            Anyone with the link can see <b>your cards, even if you folded.</b> Other players’ cards
            only appear if shown at showdown. Names stay private.
          </p>
          {link ? (
            <>
              <div className="row">
                <input
                  aria-label="Replay link"
                  ref={field}
                  readOnly
                  value={url}
                  onFocus={(e) => e.target.select()}
                />
                <button className="btn small" onClick={copy}>
                  <Copy />
                  Copy link
                </button>
              </div>
              <div className="row between">
                <a href={url} target="_blank" rel="noreferrer">
                  Preview replay
                </a>
                <button
                  className="text"
                  disabled={pending}
                  onClick={() => update('shareHand', false)}
                >
                  Stop sharing
                </button>
              </div>
            </>
          ) : (
            <button
              className="btn primary small"
              disabled={pending}
              onClick={() => update('shareHand', true)}
            >
              Create link
            </button>
          )}
          <small>Removing this favorite also turns off the link.</small>
        </section>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {reviewing ? (
        <Coach record={record} />
      ) : (
        <Replay record={record} style={style} autoplay={autoplay} />
      )}
    </>
  )
}
function Replays({ r, load, style, coach, save }) {
  const list = r.history || []
  const [hand, choose] = useState(() => list.at(-1)?.hand)
  const [record, show] = useState(null),
    [retry, again] = useState(0)
  const selected = list.find((x) => x.hand === hand) || list.at(-1)
  const number = selected?.hand
  useEffect(() => {
    if (!number) return
    let stale = false
    show(null)
    load(number)
      .then((data) => {
        if (!stale) show(data)
      })
      .catch(() => {
        if (!stale) show(false)
      })
    return () => {
      stale = true
    }
  }, [number, retry])
  if (!number)
    return (
      <p>Finish a hand to watch it here. The last 25 completed hands are saved for this room.</p>
    )
  return (
    <>
      <label className="replay-picker">
        <span className="sr-only">Choose a hand</span>
        <select value={number} onChange={(e) => choose(+e.target.value)}>
          {list
            .slice()
            .reverse()
            .map((h) => (
              <option key={h.hand} value={h.hand}>
                Hand {h.hand} ({fmt(h.pot)} chips) {h.summary}
              </option>
            ))}
        </select>
        <ChevronRight />
      </label>
      {record === false ? (
        <button className="btn full" onClick={() => again(retry + 1)}>
          Retry replay
        </button>
      ) : record?.hand === number ? (
        <HandReview key={number} record={record} style={style} coach={coach} save={save} />
      ) : (
        <p>Loading hand</p>
      )}
    </>
  )
}
export function HistoryPanel({ r, initial, load, style, close, children, save }) {
  const [tab, select] = useState(initial === 'coach' ? 'log' : initial)
  return (
    <div className="hand-tools">
      <div className="tool-tabs">
        {[
          ['log', 'Replays'],
          ['stats', 'Statistics'],
          ['events', 'Table log'],
        ].map(([key, name]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => select(key)}>
            {name}
          </button>
        ))}
      </div>
      {r.options && !r.paused && (
        <button onClick={close} className="return-turn">
          Your turn. Return to the table
        </button>
      )}
      {tab === 'log' ? (
        <Replays r={r} load={load} save={save} style={style} coach={initial === 'coach'} />
      ) : tab === 'stats' ? (
        <Stats r={r} />
      ) : (
        children
      )}
    </div>
  )
}
export function designAttrs(style = original) {
  return { 'data-felt': style.felt, 'data-back': style.back, 'data-chips': style.chips }
}
export function Appearance({ host, style, personal, save, busy }) {
  const [scope, setScope] = useState(host && !personal ? 'table' : 'me')
  const [draft, change] = useState(style)
  return (
    <>
      <div className="preview-felt" {...designAttrs(draft)}>
        <div className="cards">
          <Card value="?" />
          <Card value="?" />
        </div>
        <div className="pot">
          <span className="chips" />
          Pot 150
        </div>
        <div className="cards">
          <Card value="As" />
          <Card value="Kh" />
        </div>
      </div>
      {host && (
        <div className="tool-tabs">
          {[
            ['table', 'Whole table'],
            ['me', 'Just me'],
          ].map(([key, label]) => (
            <button key={key} aria-pressed={scope === key} onClick={() => setScope(key)}>
              {label}
            </button>
          ))}
        </div>
      )}
      {Object.entries(finishes).map(([k, items]) => (
        <fieldset className="swatches" key={k}>
          <legend>{{ felt: 'Felt', back: 'Card backs', chips: 'Chips' }[k]}</legend>
          <div>
            {Object.entries(items).map(([id, name]) => (
              <button
                key={id}
                {...designAttrs({ ...draft, [k]: id })}
                aria-pressed={draft[k] === id}
                onClick={() => change({ ...draft, [k]: id })}
              >
                <i className={'sample ' + k + '-sample'}>{draft[k] === id && <Check />}</i>
                {name}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <p className="fine">
        {scope === 'table'
          ? 'Sets the room design. Personal choices stay in effect for other players.'
          : 'Only on this browser for this room.'}
      </p>
      <button className="btn primary full" disabled={busy} onClick={() => save(scope, draft)}>
        Apply design
      </button>
      <button
        className="text sub"
        disabled={busy}
        onClick={() => (scope === 'me' ? save('me', null) : change(original))}
      >
        <RotateCcw />
        {scope === 'me' ? 'Use room design' : 'Restore classic colors'}
      </button>
    </>
  )
}
