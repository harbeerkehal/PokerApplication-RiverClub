import { useEffect, useRef, useState } from 'react'
import { Trophy, Smile, ChevronDown } from 'lucide-react'
import { defaultTournament, blinds, reactions, standings, levelFor } from '../lib/tournament.mjs'

export function TournamentFields({ s, set }) {
  const plan = s.tournament
  const change = (patch) => set({ ...s, tournament: { ...plan, ...patch } })
  return (
    <div className="wide tournament-config">
      <label className="toggle">
        <input
          type="checkbox"
          checked={!!plan}
          onChange={(e) => set({ ...s, tournament: e.target.checked ? defaultTournament : null })}
        />
        <Trophy />
        Tournament mode
      </label>
      {plan && (
        <>
          <div className="schedule">
            <label>
              Increase every
              <input
                type="number"
                required
                min="1"
                max="120"
                value={plan.every}
                onChange={(e) => change({ every: e.target.value === '' ? '' : +e.target.value })}
              />
            </label>
            <label>
              Unit
              <div className="select">
                <select value={plan.unit} onChange={(e) => change({ unit: e.target.value })}>
                  <option value="hands">Hands</option>
                  <option value="minutes">Minutes</option>
                </select>
                <ChevronDown />
              </div>
            </label>
            <label>
              Raise by %
              <input
                type="number"
                required
                min="10"
                max="200"
                value={plan.increase}
                onChange={(e) => change({ increase: e.target.value === '' ? '' : +e.target.value })}
              />
            </label>
          </div>
          <p className="fine">
            First deal locks seats and settings. No rebuys. Blinds still apply while sitting out.
            The last player with chips wins.
          </p>
        </>
      )}
    </div>
  )
}
function useClock(r) {
  const [time, set] = useState(r.now)
  useEffect(() => {
    const start = Date.now()
    set(r.now)
    if (r.paused || r.tournament?.final || r.settings.tournament.unit !== 'minutes') return
    const id = setInterval(() => set(r.now + Date.now() - start), 1000)
    return () => clearInterval(id)
  }, [r.now, r.paused, r.tournament?.final, r.settings.tournament.unit])
  return r.paused || time
}
function nextLevel(r, now) {
  const t = r.tournament,
    s = r.settings.tournament
  if (!t || t.final) return ''
  if (r.settings.big >= t.total) return 'Maximum blinds'
  const completed = r.hand - Number(r.phase === 'playing')
  if (levelFor(t, s, completed, now) > t.level) return 'Up next deal'
  if (s.unit === 'hands') {
    const left = t.level * s.every - completed
    return left + (left === 1 ? ' hand left' : ' hands left')
  }
  const seconds = Math.max(0, Math.ceil((t.started + t.level * s.every * 60000 - now) / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
export function TournamentBadge({ r, open }) {
  const t = r.tournament,
    now = useClock(r)
  return (
    <button
      className="tourney-badge text"
      aria-label={t?.final ? 'Final standings' : 'Tournament standings'}
      onClick={() => open('standings')}
    >
      <Trophy />
      {t?.final ? 'Final' : t ? 'L' + t.level : 'Tournament'} {r.settings.small}/{r.settings.big}
      {t && !t.final && <span> {nextLevel(r, now)}</span>}
    </button>
  )
}
export function Standings({ r }) {
  const t = r.tournament,
    plan = r.settings.tournament,
    now = useClock(r)
  const seats = t?.final || standings(r.players)
  const next = t && blinds(t, plan, Math.max(t.level + 1, levelFor(t, plan, r.hand, now)))
  return (
    <>
      {t?.final ? (
        <div className="champion">
          <Trophy />
          <b>{seats[0].name} wins</b>
          <span>
            {r.hand} {r.hand === 1 ? 'hand' : 'hands'} with {t.total.toLocaleString()} chips
          </span>
        </div>
      ) : (
        <div className="level-box">
          <b>
            {t ? 'Level ' + t.level : 'Starting blinds'} {r.settings.small} / {r.settings.big}
          </b>
          {t && (
            <div>
              {nextLevel(r, now)}
              {r.settings.big < t.total ? ', then ' + next.small + ' / ' + next.big : ''}
            </div>
          )}
          <p className="fine">
            Blinds rise by {plan.increase}% every {plan.every}{' '}
            {plan.every === 1 ? plan.unit.slice(0, -1) : plan.unit}. New levels begin on the next
            deal.
          </p>
        </div>
      )}
      {seats.map((p, i) => (
        <div className="placing" key={p.id}>
          <b>{p.place ? '#' + p.place : i + 1}</b>
          <span>
            {p.name}
            {p.id === r.me ? ' (you)' : ''}
          </span>
          <strong>
            {p.outHand ? 'Out on hand ' + p.outHand : p.stack.toLocaleString() + ' chips'}
          </strong>
        </div>
      ))}
      <p className="fine">
        If two players go out together, the larger starting stack for that hand places higher. Equal
        stacks tie.
      </p>
    </>
  )
}
export function Reactions({ send, busy }) {
  const [open, toggle] = useState(false),
    box = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (e.key === 'Escape' || !box.current?.contains(e.target)) toggle(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div className="reactions" ref={box}>
      <button
        aria-label="Quick reactions"
        title="Quick reactions"
        className="icon"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Smile />
      </button>
      {open && (
        <div className="emoji-list">
          {reactions.map(([emoji, label], index) => (
            <button
              key={emoji}
              title={label}
              aria-label={label}
              disabled={busy}
              onClick={() => {
                toggle(false)
                send('react', { index })
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function Reaction({ p, now }) {
  const { at, index } = p.reaction
  const [visible, show] = useState(now - at < 4000)
  useEffect(() => {
    const id = setTimeout(() => show(false), Math.max(0, 4000 - (now - at)))
    return () => clearTimeout(id)
  }, [at, now])
  if (!visible) return null
  const [emoji, label] = reactions[index]
  return (
    <span className="reaction-bubble" role="status">
      <span className="sr-only">
        {p.name} {label}
      </span>
      <span aria-hidden="true">{emoji}</span>
    </span>
  )
}
