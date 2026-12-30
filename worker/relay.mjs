import { ticketHash } from './accounts.mjs'
// One relay per table. Only the Worker can reach this object.
// Ticket authentication happens inside the encrypted socket, never in the URL.
export class TableVoice {
  constructor(ctx, env) {
    this.env = env
    this.clients = new Map()
    this.tick = 0
  }
  async verify() {
    const iteration = ++this.tick
    const { results: players } = await this.env.DB.prepare(
      `SELECT json_extract(p.value,'$.id') AS id,
      json_extract(p.value,'$.key') AS person,
      (SELECT json_group_array(b.target) FROM player_blocks b WHERE b.owner=json_extract(p.value,'$.key')) AS blocks,
      json_extract(p.value,'$.voice.ticket') AS ticket,json_extract(p.value,'$.voice.muted') AS muted
      FROM rooms r,json_each(r.state,'$.players') p
      WHERE r.code=? AND json_extract(p.value,'$.seen')>? AND json_extract(p.value,'$.voice.ticket') IS NOT NULL
      AND (json_extract(p.value,'$.voice.sessionDigest') IS NULL OR EXISTS (
        SELECT 1 FROM sessions WHERE digest=json_extract(p.value,'$.voice.sessionDigest') AND expires>?))`,
    )
      .bind(this.code, Date.now() - 45000, Date.now())
      .all()
    if (iteration !== this.tick) return
    for (const [socket, c] of this.clients) {
      if (!c.ticket) continue
      const seat = players.find((p) => p.ticket === c.ticket)
      if (!seat) {
        this.drop(socket)
        continue
      }
      c.muted = seat.muted
      c.person = seat.person
      c.blocks = new Set(JSON.parse(seat.blocks))
      if (!c.id) {
        c.id = seat.id
        socket.send('ready')
      }
    }
  }
  drop(ws) {
    this.clients.delete(ws)
    try {
      ws.close(1000, 'Voice ended')
    } catch {}
    if (!this.clients.size) {
      clearInterval(this.timer)
      this.timer = null
    }
  }
  async fetch(req) {
    this.code = new URL(req.url).pathname.slice(1)
    if (req.method === 'POST') {
      if (this.clients.size) await this.verify()
      return new Response(null, { status: 204 })
    }
    if (this.clients.size >= 18) return new Response(null, { status: 429 })
    const [client, socket] = Object.values(new WebSocketPair())
    socket.binaryType = 'arraybuffer'
    socket.accept()
    const c = { time: Date.now(), count: 0 }
    this.clients.set(socket, c)
    const drop = () => this.drop(socket)
    socket.addEventListener('close', drop)
    socket.addEventListener('error', drop)
    const timeout = setTimeout(() => {
      if (!c.id) drop()
    }, 8000)
    socket.addEventListener('message', async (event) => {
      try {
        if (!c.ticket) {
          if (c.checking || typeof event.data !== 'string' || !/^[a-f0-9-]{36}$/.test(event.data))
            return drop()
          c.checking = true
          const ticket = await ticketHash(event.data)
          if ([...this.clients.values()].some((x) => x.ticket === ticket)) return drop()
          c.ticket = ticket
          await this.verify()
          if (c.id) clearTimeout(timeout)
          return
        }
        if (!c.id || !(event.data instanceof ArrayBuffer) || event.data.byteLength !== 3200)
          return drop()
        if (c.muted) return
        if (Date.now() - c.time >= 1000) {
          c.count = 0
          c.time = Date.now()
        }
        if (++c.count > 16) return drop()
        const frame = new ArrayBuffer(3204)
        new DataView(frame).setUint32(0, c.id)
        new Uint8Array(frame, 4).set(new Uint8Array(event.data))
        for (const [other, state] of this.clients) {
          if (
            other !== socket &&
            state.id &&
            other.readyState === 1 &&
            !c.blocks.has(state.person) &&
            !state.blocks.has(c.person)
          )
            other.send(frame)
        }
      } catch {
        drop()
      }
    })
    if (!this.timer)
      this.timer = setInterval(
        () =>
          this.verify().catch(() => {
            for (const ws of this.clients.keys()) this.drop(ws)
          }),
        5000,
      )
    return new Response(null, { status: 101, webSocket: client })
  }
}
export function relay(env, code, open = false) {
  const ns = env.VOICE
  return ns
    .get(ns.idFromName(code))
    .fetch(
      'https://internal/' + code,
      open ? { headers: { Upgrade: 'websocket' } } : { method: 'POST' },
    )
}
