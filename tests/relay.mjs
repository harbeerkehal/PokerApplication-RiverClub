import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import WebSocket from 'ws'
const url = new URL('/api/table', process.argv[2] || 'http://127.0.0.1:8792')
const token = () => randomBytes(32).toString('hex')
const name = 'rc' + token().slice(0, 12),
  password = token(),
  guests = [token(), token()]
let code,
  cookie,
  registered = false
const sessions = [randomUUID(), randomUUID()],
  sockets = []
async function api(i, op, extra = {}) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(!i && cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify({
      code,
      op,
      token: guests[i],
      session: sessions[i],
      ...(!i && cookie ? { account: name } : {}),
      ...extra,
    }),
    signal: AbortSignal.timeout(15000),
  })
  const body = await r.json()
  assert.equal(r.status, 200, op + ' ' + (body.error || r.status))
  if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
  return body
}
const wait = (ws, event) => once(ws, event, { signal: AbortSignal.timeout(14000) })
try {
  await api(0, 'authRegister', { username: name, password })
  registered = true
  code = (
    await api(0, 'create', {
      name: 'One',
      settings: { small: 5, big: 10, stack: 200, timer: 0, max: 2 },
    })
  ).code
  await api(1, 'join', { name: 'Two' })
  for (const i of [0, 1]) {
    const { voiceTicket } = await api(i, 'voiceJoin', { relay: true })
    const ws = new WebSocket(url.origin.replace('http', 'ws') + '/api/voice/' + code, {
      origin: url.origin,
      handshakeTimeout: 12000,
    })
    sockets.push(ws)
    await wait(ws, 'open')
    const ready = wait(ws, 'message')
    ws.send(voiceTicket)
    assert.equal(String((await ready)[0]), 'ready')
    await api(i, 'voiceMute', { muted: false })
  }
  for (const i of [0, 1]) {
    const got = wait(sockets[1 - i], 'message')
    const sample = Buffer.alloc(3200, i + 1)
    sockets[i].send(sample)
    const [frame] = await got
    assert.equal(frame.readUInt32BE(0), i + 1)
    assert.deepEqual(frame.subarray(4), sample)
  }
  await api(0, 'socialBlock', { seat: 2 })
  const view = await api(0, 'sync')
  assert.equal(view.players[1].voice, undefined)
  const pending = wait(sockets[0], 'message')
  sockets[1].send(Buffer.alloc(3200, 8))
  await new Promise((resolve) => setTimeout(resolve, 600))
  await api(0, 'socialUnblock', { block: view.players[1].block })
  sockets[1].send(Buffer.alloc(3200, 9))
  assert.equal((await pending)[0][4], 9)
  console.log('Passed relay block and unblock.')
  const stopped = wait(sockets[0], 'close')
  await api(0, 'authLogout')
  cookie = null
  await stopped
  console.log('Passed authenticated relay, two-way frame delivery and logout disconnection.')
} finally {
  for (const ws of sockets) ws.close()
  if (registered && !cookie) await api(0, 'authLogin', { username: name, password })
  if (code) for (const i of [1, 0]) await api(i, 'leave')
  if (registered) await api(0, 'authDelete', { password, confirm: true })
}
