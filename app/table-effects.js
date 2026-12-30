import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const effects = ['slide', 'bet', 'clink', 'collect', 'tap']
const clips = new Map()
const playing = new Set()
let context,
  loading,
  muted = false,
  generation = 0

// Browsers require a gesture to start the audio context. A silent failure here
// must never keep a player from joining a table or acting on a hand.
function unlock() {
  if (muted) return
  try {
    context ??= new (window.AudioContext || window.webkitAudioContext)()
    if (context.state !== 'running') context.resume().catch(() => {})
    loading ??= Promise.allSettled(
      effects.map(async (name) => {
        const res = await fetch('/audio/' + name + '.wav')
        if (res.ok) clips.set(name, await context.decodeAudioData(await res.arrayBuffer()))
      }),
    )
  } catch {}
}
function play(name, delay, level = 1, pan = 0, speed = 1) {
  if (muted || document.hidden || !context) return
  if (!clips.has(name)) {
    // A quick first click can deal a practice hand before decoding finishes.
    const due = performance.now() + delay,
      batch = generation
    loading?.then(() => {
      const left = due - performance.now()
      if (batch === generation && clips.has(name) && left > -45)
        play(name, Math.max(0, left), level, pan, speed)
    })
    return
  }
  if (context.state !== 'running') return
  const source = context.createBufferSource(),
    gain = context.createGain()
  source.buffer = clips.get(name)
  source.playbackRate.value = speed * (0.96 + Math.random() * 0.08)
  gain.gain.value = level
  source.connect(gain)
  if (context.createStereoPanner) {
    const pos = context.createStereoPanner()
    pos.pan.value = pan
    gain.connect(pos).connect(context.destination)
  } else gain.connect(context.destination)
  playing.add(source)
  source.onended = () => playing.delete(source)
  source.start(context.currentTime + delay / 1000)
}
function quiet() {
  generation++
  for (const source of playing) source.stop()
  playing.clear()
}
export function useTableAudio() {
  const [off, setOff] = useState(false)
  useEffect(() => {
    muted = localStorage.getItem('river-muted') === 'yes'
    setOff(muted)
    const events = ['pointerdown', 'touchend', 'keydown', 'click']
    const visibility = () => {
      if (document.hidden) quiet()
    }
    for (const event of events) window.addEventListener(event, unlock, { passive: true })
    document.addEventListener('visibilitychange', visibility)
    return () => {
      for (const event of events) window.removeEventListener(event, unlock)
      document.removeEventListener('visibilitychange', visibility)
      quiet()
    }
  }, [])
  return {
    off,
    toggle() {
      muted = !muted
      setOff(muted)
      localStorage.setItem('river-muted', muted ? 'yes' : 'no')
      if (muted) quiet()
      else {
        unlock()
        loading?.then(() => play('clink', 0, 0.65))
      }
    },
  }
}
function center(el, origin) {
  const rect = el.getBoundingClientRect()
  return { x: rect.left + rect.width / 2 - origin.left, y: rect.top + rect.height / 2 - origin.top }
}
const lerp = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })
const transform = (p, r, s = 1) =>
  'translate(' +
  p.x +
  'px,' +
  p.y +
  'px) translate(-50%,-50%) rotate(' +
  r +
  'deg) scale(' +
  s +
  ')'

export function useTableEffects(room) {
  const layer = useRef(null),
    seen = useRef(null)
  useEffect(() => () => quiet(), [])
  useLayoutEffect(() => {
    const overlay = layer.current
    const prior = seen.current
    seen.current = room
    if (!overlay || !room.hand || document.hidden) return
    const newHand = prior?.hand !== room.hand
    const events = (room.cues || []).filter(
      (e) =>
        (newHand || e.seq > (prior?.cues?.at(-1)?.seq || 0)) &&
        room.now - e.at < (prior ? 4200 : 1400),
    )
    const revealed =
      prior && !newHand
        ? room.players.filter(
            (p) =>
              !p.fold &&
              p.cards[0] &&
              p.cards[0] !== '?' &&
              prior.players.find((x) => x.id === p.id)?.cards[0] === '?',
          )
        : []
    if (!events.length && !revealed.length) return

    if (newHand) {
      quiet()
      overlay.replaceChildren()
    }
    const felt = overlay.parentNode
    const origin = overlay.getBoundingClientRect()
    const pot = felt.querySelector('.chips')
    if (!pot) return
    const middle = center(pot, origin)
    const seat = (id) => felt.querySelector('[data-seat="' + id + '"]')
    const anchor = (id) => seat(id)?.querySelector('.plate')
    const position = (id) => (anchor(id) ? center(anchor(id), origin) : middle)
    const dealer = lerp(middle, position(room.button), 0.47)
    const pan = (p) => Math.max(-0.5, Math.min(0.5, p.x / origin.width - 0.5))
    const motion =
      !!overlay.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const animate = (el, frames, delay, duration, fill = 'none') => {
      if (motion && el) return el.animate(frames, { duration, delay, fill, easing: 'ease-out' })
    }
    function prop(className, frames, delay, duration) {
      if (!motion) return
      const obj = document.createElement('i')
      obj.className = className
      overlay.appendChild(obj)
      const a = animate(obj, frames, delay, duration)
      a.onfinish = a.oncancel = () => obj.remove()
    }
    function card(el, from, delay, angle, faceUp) {
      if (!el) return
      const dest = center(el, origin)
      const mid = lerp(from, dest, 0.52)
      mid.y -= 16
      const angle0 = dest.x < from.x ? -38 : 33
      const flight = faceUp ? 260 : 220
      prop(
        'flying-card',
        [
          { transform: transform(from, -12, 0.73), opacity: 0.8 },
          { transform: transform(mid, angle0, 1.07), opacity: 1, offset: 0.48 },
          {
            transform: transform(dest, angle, 1) + ' rotateY(' + (faceUp ? 90 : 0) + 'deg)',
            opacity: 1,
          },
        ],
        delay,
        flight,
      )
      animate(
        el,
        [
          { opacity: 0, transform: 'rotate(' + angle + 'deg) rotateY(90deg)' },
          { opacity: 1, transform: 'rotate(' + angle + 'deg) rotateY(0deg)' },
        ],
        delay + flight - 14,
        faceUp ? 125 : 40,
        'backwards',
      )
      play('slide', delay + flight - 105, faceUp ? 0.78 : 0.57, pan(dest))
    }
    function moveChips(id, amount, collect, delay) {
      const p = position(id)
      const from = collect ? middle : p,
        to = collect ? p : middle
      const count = collect ? 9 : Math.min(6, 2 + Math.floor(amount / room.settings.big))
      const duration = collect ? 535 : 365
      for (let i = 0; i < count; i++) {
        const mid = lerp(from, to, 0.57)
        mid.x += Math.sin(i * 4) * 13
        mid.y -= 14 + (i % 3) * 5
        const end = { x: to.x + ((i % 3) - 1) * 6, y: to.y - (i % 4) * 3 }
        prop(
          'moving-chip color' + (i % 3),
          [
            { transform: transform(from, 0, 0.64), opacity: 0 },
            { transform: transform(lerp(from, mid, 0.3), 18, 0.95), opacity: 1, offset: 0.16 },
            { transform: transform(mid, i * 51, 1.08), opacity: 1, offset: 0.6 },
            { transform: transform(end, i * 93, 0.85), opacity: 1, offset: 0.94 },
            { transform: transform(end, i * 93, 0.72), opacity: 0 },
          ],
          delay + i * 32,
          duration,
        )
      }
      animate(
        collect ? anchor(id) : pot,
        [{ scale: '1' }, { scale: collect ? '1.08' : '1.36' }, { scale: '1' }],
        delay + duration - 50,
        275,
      )
      if (collect) {
        if (!paid) play('collect', delay + 70, 0.78, pan(p))
      } else
        play(
          amount <= room.settings.big ? 'clink' : 'bet',
          delay + duration - 35,
          0.77,
          pan(p) * 0.4,
        )
    }
    let offset = 0,
      paid = false
    for (const e of events) {
      const start = Math.min(offset, 600)
      const point = position(e.seat)
      if (e.kind === 'deal') {
        const players = room.players.filter((p) => p.cards.length)
        const first = players.findIndex((p) => p.id === room.button) + 1
        const order = players.slice(first).concat(players.slice(0, first))
        const interval = Math.min(132, 1250 / (2 * players.length))
        prop(
          'flying-card pack',
          [
            { transform: transform(dealer, -12, 0.8), opacity: 0 },
            { transform: transform(dealer, -12), opacity: 1, offset: 0.1 },
            { transform: transform(dealer, -12), opacity: 1, offset: 0.84 },
            { transform: transform(dealer, -12, 0.8), opacity: 0 },
          ],
          start,
          interval * players.length * 2 + 95,
        )
        for (let pass = 0; pass < 2; pass++)
          order.forEach((p, i) => {
            const el = seat(p.id)?.querySelectorAll('.pocket .card')[pass]
            card(
              el,
              dealer,
              start + (pass * players.length + i) * interval,
              pass ? 8 : -8,
              p.id === room.me,
            )
          })
      } else if (e.kind === 'board') {
        const board = felt.querySelectorAll('.board .card')
        const count = e.amount === 3 ? 3 : 1
        for (let i = 0; i < count; i++)
          card(board[e.amount - count + i], dealer, start + i * 120, 0, true)
        offset = start + count * 120 + 260
      } else if (e.kind === 'bet') {
        moveChips(e.seat, e.amount, false, start)
        offset = start + 125
      } else if (e.kind === 'collect') {
        moveChips(e.seat, e.amount, true, start + (room.reveal ? 490 : 180))
        paid = true
      } else if (e.kind === 'fold') {
        const into = lerp(point, middle, 0.75)
        for (let i = 0; i < 2; i++)
          prop(
            'flying-card',
            [
              { transform: transform(point, i ? 14 : -14), opacity: 1 },
              { transform: transform(into, i ? 34 : 55, 0.62), opacity: 0 },
            ],
            start + i * 30,
            260,
          )
        play('slide', start, 0.6, pan(point), 0.79)
        offset = start + 95
      } else if (e.kind === 'check') {
        play('tap', start, 0.68, pan(point))
        animate(
          anchor(e.seat),
          [{ translate: '0 0' }, { translate: '0 3px' }, { translate: '0 0' }],
          start,
          145,
        )
        offset = start + 100
      }
    }
    if (revealed.length) {
      const start = paid ? Math.min(offset, 600) : 0
      for (const p of revealed)
        seat(p.id)
          ?.querySelectorAll('.pocket .card')
          .forEach((el, i) => {
            animate(
              el,
              [
                { rotate: 'y 90deg', opacity: 0 },
                { rotate: 'y 0deg', opacity: 1 },
              ],
              start + i * 84,
              235,
              'backwards',
            )
          })
      play('slide', start, 0.67, 0, 0.94)
    }
  }, [room])
  return layer
}
