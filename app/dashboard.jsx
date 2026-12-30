import { useState, useEffect, useRef } from 'react'
import { Card, HandReview } from './hand-tools'
import { Link2 } from 'lucide-react'
import {
  Play,
  History,
  Star,
  ArrowLeft,
  ChartNoAxesCombined,
  ChevronRight,
  Club,
  Coins,
  Diamond,
  Gamepad2,
  Heart,
  RefreshCw,
  Spade,
  Trophy,
  UsersRound,
} from 'lucide-react'
import { sampleResults, trendPoints } from '../lib/performance.mjs'

const fmt = (n) => n.toLocaleString('en-US')
const signedValue = (n) => (n > 0 ? '+' : '') + fmt(n)
const pct = (n, total) => (total ? Math.round((100 * n) / total) + '%' : 'N/A')
const date = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const gameName = (g) =>
  g.tournament
    ? g.solo
      ? 'Bot tournament'
      : 'Tournament'
    : g.solo
      ? 'Against bots'
      : 'Multiplayer'

function Graph({ data, metric, setMetric, open }) {
  const drag = useRef(null)
  const [position, select] = useState(null)
  const points = trendPoints(data.totals, data.trend)
  const last = points.length - 1,
    index = Math.min(position ?? last, last),
    point = points[index]
  const net = metric === 'net'
  const values = points.map((p) => p[metric])
  // Zoom in on small changes when the graph starts partway through a longer history.
  const zoom = !net && points[0].hands > 0
  const bottom = net
    ? Math.min(0, ...values)
    : zoom
      ? Math.max(0, Math.floor((Math.min(...values) - 1) / 5) * 5)
      : 0
  const top = net
    ? Math.max(0, ...values)
    : zoom
      ? Math.min(100, Math.ceil((Math.max(...values) + 1) / 5) * 5)
      : 100
  const min = bottom === top ? -1 : bottom,
    max = bottom === top ? 1 : top
  const y = (v) => (100 * (max - v)) / (max - min)
  const x = (i) => (100 * i) / last
  const line = values.map((v, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v)).join(' ')
  const ticks = [
    max,
    net && min < 0 && max > 0 && y(0) > 13 && y(0) < 87 ? 0 : (max + min) / 2,
    min,
  ]
  const label = net ? signedValue(point.net) + ' chips' : point.rate.toFixed(1) + '%'
  const context = point.played
    ? 'Hand ' + fmt(point.hands) + ' (' + signedValue(point.change) + ')'
    : 'Starting value'
  const item = data.trend[index - 1]
  const available = item?.favorite != null
  function nearest(e) {
    const rect = e.currentTarget.parentElement.getBoundingClientRect()
    return Math.max(0, Math.min(last, Math.round((last * (e.clientX - rect.left)) / rect.width)))
  }
  function watch(i) {
    select(i)
    const h = data.trend[i - 1]
    if (open && h?.favorite != null) open(h)
  }
  return (
    <section className="trend">
      <div className="row between">
        <h3>Performance</h3>
        <div className="graph-tabs">
          {[
            ['net', 'Net chips'],
            ['rate', 'Win rate'],
          ].map(([key, name]) => (
            <button
              key={key}
              aria-pressed={metric === key}
              onClick={() => {
                setMetric(key)
                select(null)
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div className="graph-value">
        <strong>{label}</strong>
        <span>{context}</span>
      </div>
      <div className={'plot' + (open ? ' playable' : '')}>
        {ticks.map((n, i) => (
          <div
            key={i}
            style={{ top: y(n) + '%' }}
            className={'grid-rule' + (n === 0 ? ' baseline' : '')}
          >
            <span>{net ? short.format(n) : n + '%'}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="poker-fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".24" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
            </linearGradient>
          </defs>
          <path d={line + ' L100 100 L0 100 Z'} fill="url(#poker-fill)" />
          <path
            d={line}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.7"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {open &&
          values.map(
            (v, i) =>
              i > 0 &&
              data.trend[i - 1].favorite != null && (
                <i
                  key={i}
                  className={'hand-point' + (data.trend[i - 1].favorite ? ' saved' : '')}
                  style={{ left: x(i) + '%', top: y(v) + '%' }}
                />
              ),
          )}
        <div className="graph-cross" style={{ left: x(index) + '%' }}>
          <i style={{ top: y(values[index]) + '%' }} />
        </div>
        <input
          type="range"
          min="0"
          max={last}
          step="1"
          value={index}
          aria-label="Inspect hand"
          aria-valuetext={context + ', ' + label}
          onChange={(e) => select(+e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              watch(index)
            }
          }}
        />
        <div
          className="plot-hit"
          aria-hidden="true"
          onPointerDown={(e) => {
            drag.current = e.clientX
            select(nearest(e))
          }}
          onPointerCancel={() => {
            drag.current = null
          }}
          onPointerMove={(e) => {
            if (e.pointerType === 'mouse' || e.buttons) select(nearest(e))
          }}
          onClick={(e) => {
            if (drag.current != null && Math.abs(e.clientX - drag.current) < 6) watch(nearest(e))
            drag.current = null
          }}
        />
        <div className="axis-caption">
          <span>{points[0].hands ? 'Hand ' + fmt(points[0].hands) : 'Start'}</span>
          <span>{point.played ? date.format(point.played) : ''}</span>
          <span>Hand {fmt(points[last].hands)}</span>
        </div>
      </div>
      {open && (
        <div className="watch-hand">
          {available ? (
            <>
              <span>
                {item.favorite ? <Star className="starred" fill="currentColor" /> : null}Select a
                point to replay
              </span>
              <button className="text" onClick={() => watch(index)}>
                <Play />
                Replay this hand
              </button>
            </>
          ) : (
            <span>
              {index
                ? 'This hand was played before replays were saved.'
                : 'Choose a hand on the graph to replay it.'}
            </span>
          )}
        </div>
      )}
    </section>
  )
}

function Habits({ totals: t }) {
  const items = [
    ['Hands won', t.wins, t.hands],
    ['Hands folded', t.folds, t.hands],
    ['Bets and raises', t.raises, t.actions],
  ]
  return (
    <section className="habits">
      <h3>Playing style</h3>
      {items.map(([label, n, total]) => (
        <div className="rate-line" key={label}>
          <div className="row between">
            <span>{label}</span>
            <b>{pct(n, total)}</b>
          </div>
          <div>
            <i style={{ width: total ? (n / total) * 100 + '%' : '0%' }} />
          </div>
        </div>
      ))}
      <p>
        Betting frequency counts bets and raises as a share of your decisions. Blinds and automatic
        actions are excluded.
      </p>
    </section>
  )
}

function Summary({ data, game, focus, metric, setMetric, open }) {
  const t = data.totals
  const largest = Math.max(1, ...data.games.map((g) => Math.abs(g.net)))
  return (
    <>
      <div className="stat-band">
        {[
          [Spade, 'Net chips', signedValue(t.net)],
          [Heart, 'Hands played', fmt(t.hands)],
          [Club, 'Hands won', fmt(t.wins)],
          [Diamond, 'Biggest payout', fmt(t.biggest)],
        ].map(([Icon, label, value]) => (
          <div key={label}>
            <span>
              <Icon />
              {label}
            </span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <div className="graph-pair">
        <Graph data={data} open={open} metric={metric} setMetric={setMetric} />
        <Habits totals={t} />
      </div>
      {!game && (
        <section className="game-list">
          <div className="row between">
            <h3>Recent games</h3>
            <span>
              {fmt(t.games)} {t.games === 1 ? 'game' : 'games'} in total
            </span>
          </div>
          {data.games.map((g) => {
            const Icon = g.tournament ? Trophy : g.solo ? Gamepad2 : UsersRound
            return (
              <button key={g.game} onClick={() => focus(g)}>
                <Icon />
                <span>
                  <b>{gameName(g)}</b>
                  <small>{date.format(g.played)}</small>
                </span>
                <span>
                  {fmt(g.hands)} {g.hands === 1 ? 'hand' : 'hands'}
                </span>
                <span className={'net-bar' + (g.net < 0 ? ' loss' : '')}>
                  <i style={{ width: (50 * Math.abs(g.net)) / largest + '%' }} />
                </span>
                <strong className={g.net < 0 ? 'loss' : ''}>{signedValue(g.net)}</strong>
                <ChevronRight />
              </button>
            )
          })}
        </section>
      )}
      <details className="stats-notes">
        <summary>How these stats work</summary>
        <p>
          Each room counts as one game. Net chips track what you gained or lost during hands. Rebuys
          and host adjustments don’t count. A split pot or side pot counts as a win.
        </p>
        <p>
          The line shows running totals for up to 100 recent hands. Select a game to see its results
          within the chosen filters. Only hands finished since tracking began are included.
        </p>
      </details>
    </>
  )
}

function Library({ load, favorites, open, current, revision }) {
  const [page, go] = useState(0),
    [list, show] = useState(null),
    [retry, again] = useState(0)
  useEffect(() => {
    let active = true
    show(null)
    load({ op: 'handLibrary', page, favorites })
      .then((data) => {
        if (!active) return
        if (!data.hands.length && page) go(page - 1)
        else show(data)
      })
      .catch(() => {
        if (active) show(false)
      })
    return () => {
      active = false
    }
  }, [favorites, page, retry, current, revision])
  if (list === false)
    return (
      <button className="btn full" onClick={() => again(retry + 1)}>
        Retry hand history
      </button>
    )
  if (!list) return <p role="status">Loading hands</p>
  if (!list.hands.length)
    return (
      <section className="stats-empty">
        {favorites ? <Star /> : <History />}
        <h3>{favorites ? 'No favorites yet' : 'Your replays will appear here'}</h3>
        <p>
          {favorites
            ? 'Open a replay and tap the star to save it here.'
            : 'Finish a hand to watch it here, even after you leave the table.'}
        </p>
      </section>
    )
  return (
    <section className="hand-library">
      {list.hands.map((h) => (
        <button key={h.game + h.hand} onClick={() => open(h)}>
          <span className="cards">
            {h.cards.map((c) => (
              <Card key={c} value={c} />
            ))}
          </span>
          <span>
            <b>
              Hand {h.hand}{' '}
              {!!h.favorite && (
                <Star className="starred" aria-label="Favorite" fill="currentColor" />
              )}
              {!!h.shared && <Link2 aria-label="Shared" color="var(--green)" />}
            </b>
            <small>{date.format(h.played)}</small>
          </span>
          <span className="kind">{gameName(h)}</span>
          <span>
            <strong className={h.net < 0 ? 'loss' : ''}>{signedValue(h.net)}</strong>
            <small>Pot {fmt(h.pot)}</small>
          </span>
          <Play aria-label="Replay" />
        </button>
      ))}
      {(page > 0 || list.more) && (
        <div className="row between">
          <button className="text" disabled={!page} onClick={() => go(page - 1)}>
            Newer
          </button>
          <span>Page {page + 1}</span>
          <button className="text" disabled={!list.more} onClick={() => go(page + 1)}>
            Older
          </button>
        </div>
      )}
    </section>
  )
}

function SavedHand({ load, selected, back, style, save }) {
  const [record, show] = useState(null),
    [retry, again] = useState(0)
  useEffect(() => {
    let active = true
    show(null)
    load({ op: 'savedReplay', game: selected.game, hand: selected.hand })
      .then((data) => {
        if (active) show(data)
      })
      .catch(() => {
        if (active) show(false)
      })
    return () => {
      active = false
    }
  }, [selected, retry])
  return (
    <section className="saved-hand">
      <div className="row between">
        <button className="text" onClick={back}>
          <ArrowLeft />
          Back
        </button>
        <div>
          <b>Table hand {selected.hand}</b>
          <small>{date.format(selected.played)}</small>
        </div>
        <b className={selected.net < 0 ? 'loss' : ''}>{signedValue(selected.net)} chips</b>
      </div>
      {record === false ? (
        <button className="btn full" onClick={() => again(retry + 1)}>
          Retry replay
        </button>
      ) : record ? (
        <HandReview record={record} save={save} style={style} autoplay />
      ) : (
        <p role="status">Loading replay</p>
      )}
    </section>
  )
}

export function Dashboard({ signed, load, current, onTurn, close, practice, style }) {
  const [tab, setTab] = useState('stats'),
    [selected, setSelected] = useState(null)
  const [libraryVersion, updateLibrary] = useState(0)
  const previous = useRef(null)
  function open(h) {
    const dialog = body.current.closest('dialog')
    previous.current = { top: dialog.scrollTop, focus: document.activeElement }
    setSelected(h)
    dialog.scrollTop = 0
  }
  function back() {
    setSelected(null)
    requestAnimationFrame(() => {
      if (!body.current) return
      previous.current.focus?.focus({ preventScroll: true })
      body.current.closest('dialog').scrollTop = previous.current.top
    })
  }
  async function save(payload) {
    const value = await load(payload)
    if (payload.op !== 'favoriteHand') {
      updateLibrary((n) => n + 1)
      return value
    }
    setResult((old) =>
      old?.data
        ? {
            ...old,
            data: {
              ...old.data,
              trend: old.data.trend.map((h) =>
                h.hand === payload.hand && h.game === payload.game
                  ? { ...h, favorite: Number(value.favorite) }
                  : h,
              ),
            },
          }
        : old,
    )
    updateLibrary((n) => n + 1)
    return value
  }
  const [metric, setMetric] = useState('net')
  const [mode, type] = useState('all'),
    [days, range] = useState(0),
    [game, select] = useState(null)
  const [demo, preview] = useState(false),
    [revision, refresh] = useState(0),
    [result, setResult] = useState(null)
  const body = useRef(null),
    [now] = useState(Date.now)
  const query = { days, mode, game: game?.game }
  const key = JSON.stringify([query, current, revision, signed])
  const data = demo ? sampleResults(query, now) : result?.key === key ? result.data : null
  useEffect(() => {
    if (demo) return
    let active = true
    load(query)
      .then((data) => {
        if (active) setResult({ key, data })
      })
      .catch(() => {
        if (active) setResult({ key, data: false })
      })
    return () => {
      active = false
    }
  }, [key, demo])
  function focus(g) {
    select(g)
    body.current.closest('dialog').scrollTop = 0
  }
  function reset() {
    select(null)
    type('all')
    range(0)
  }
  const filtered = mode !== 'all' || days > 0
  return (
    <div className="dashboard" ref={body}>
      {onTurn && (
        <button className="btn primary full turn-link" onClick={close}>
          Your turn. Return to the table
        </button>
      )}
      {selected && (
        <SavedHand selected={selected} back={back} style={style} load={load} save={save} />
      )}
      <div hidden={!!selected}>
        <div className={demo ? 'stats-tools stats-preview' : 'stats-tools'}>
          <span>{demo ? 'Sample data only' : signed ? '@' + signed : 'Guest on this browser'}</span>
          {tab === 'stats' && (demo || filtered || !!data?.totals?.hands) && (
            <button
              className="text"
              onClick={() => {
                reset()
                preview(!demo)
              }}
            >
              {demo ? 'Back to my stats' : 'View sample'}
            </button>
          )}
          {!demo && (
            <button
              className="icon"
              title="Refresh"
              aria-label="Refresh my stats"
              onClick={() => {
                refresh(revision + 1)
                updateLibrary((n) => n + 1)
              }}
            >
              <RefreshCw />
            </button>
          )}
        </div>
        {!demo && (
          <div className="tool-tabs stats-nav">
            {[
              ['stats', 'Overview'],
              ['hands', 'All hands'],
              ['favorites', 'Favorites'],
            ].map(([id, name]) => (
              <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
                {id === 'favorites' && <Star />}
                {name}
              </button>
            ))}
          </div>
        )}
        {tab !== 'stats' ? (
          <Library
            key={tab}
            load={load}
            favorites={tab === 'favorites'}
            open={open}
            revision={libraryVersion}
            current={current}
          />
        ) : (
          <>
            {game ? (
              <div className="row between stats-filters">
                <button className="text" onClick={() => focus(null)}>
                  <ArrowLeft />
                  All games
                </button>
                <b>
                  {gameName(game)}
                  <small>{date.format(game.played)}</small>
                </b>
              </div>
            ) : (
              <div className="stats-filters">
                <select aria-label="Game type" value={mode} onChange={(e) => type(e.target.value)}>
                  <option value="all">All games</option>
                  <option value="solo">Against bots</option>
                  <option value="shared">Multiplayer</option>
                  <option value="tournament">Tournaments</option>
                </select>
                <select
                  aria-label="Date range"
                  value={days}
                  onChange={(e) => range(+e.target.value)}
                >
                  <option value={0}>All time</option>
                  {[7, 30, 90].map((n) => (
                    <option key={n} value={n}>
                      Last {n} days
                    </option>
                  ))}
                </select>
              </div>
            )}
            {data === false ? (
              <p role="alert">
                Couldn’t load your stats.{' '}
                <button className="signin" onClick={() => refresh(revision + 1)}>
                  Try again
                </button>
              </p>
            ) : !data ? (
              <p role="status">Loading stats</p>
            ) : data.totals.hands ? (
              <Summary
                key={key + demo}
                data={data}
                game={game}
                open={demo ? null : open}
                focus={focus}
                metric={metric}
                setMetric={setMetric}
              />
            ) : (
              <section className="stats-empty">
                <ChartNoAxesCombined />
                <h3>{filtered ? 'No matching hands' : 'Your first hand starts the graph'}</h3>
                <p>
                  {filtered
                    ? 'Try another date range or game type.'
                    : 'Play a hand to track your chips, win rate and playing style across games.'}
                </p>
                {filtered ? (
                  <button className="btn" onClick={reset}>
                    Clear filters
                  </button>
                ) : (
                  <div className="row">
                    {practice && (
                      <button className="btn primary" onClick={practice}>
                        <Gamepad2 />
                        Practice with bots
                      </button>
                    )}
                    <button className="btn" onClick={() => preview(true)}>
                      <Coins />
                      Explore sample data
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}
