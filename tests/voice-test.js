import { startCall } from './voice-call.mjs'
const button = document.querySelector('button'),
  log = (text) => (document.querySelector('pre').textContent += '\n' + text)
button.onclick = async () => {
  button.disabled = true
  const sound = new AudioContext()
  await sound.resume()
  const output = sound.createMediaStreamDestination(),
    tone = sound.createOscillator()
  tone.connect(output)
  tone.start()
  const keys = [crypto.randomUUID(), crypto.randomUUID()].map(() =>
    [...crypto.getRandomValues(new Uint8Array(32))]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join(''),
  )
  const levels = []
  function monitor(i) {
    let analyser
    return (player, ctx) => {
      if (!analyser) {
        analyser = ctx.createAnalyser()
        const silence = ctx.createGain()
        silence.gain.value = 0
        analyser.connect(silence).connect(ctx.destination)
        // Measure the current waveform. Frequency averaging retains the last loud tone after mute.
        const data = new Float32Array(analyser.fftSize)
        levels[i] = () => {
          analyser.getFloatTimeDomainData(data)
          return Math.round(100 * Math.max(...data))
        }
      }
      player.connect(analyser)
    }
  }
  let code,
    calls = [],
    states = [],
    rooms = [],
    captures = []
  async function api(i, b) {
    const r = await fetch('/api/table', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: keys[i], code, ...b }),
    })
    const data = await r.json()
    if (!r.ok) throw Error(data.error)
    if (!rooms[i] || data.version > rooms[i].version) rooms[i] = data
    return rooms[i]
  }
  const poll = async () => {
    for (let i = 0; i < 2; i++) calls[i].sync(await api(i, { op: 'sync' }))
    await new Promise((ok) => setTimeout(ok, 300))
  }
  try {
    code = (
      await api(0, {
        op: 'create',
        name: 'One',
        settings: { stack: 100, small: 5, big: 10, max: 2, timer: 0 },
      })
    ).code
    await api(1, { op: 'join', name: 'Two' })
    for (let i = 0; i < 2; i++) {
      calls[i] = startCall(
        (b) => api(i, b),
        (s) => (states[i] = s),
        async () => {
          const stream = output.stream.clone()
          captures.push(...stream.getTracks())
          return stream
        },
        monitor(i),
      )
      await calls[i].join()
    }
    const deadline = Date.now() + 15000
    while (!states.every((s) => s.joined && s.peers.length === 1) && Date.now() < deadline)
      await poll()
    if (!states.every((s) => s.joined && s.muted && s.peers.length === 1))
      throw Error('Not connected: ' + JSON.stringify(states))
    log('Both relay clients connected and muted')
    await Promise.all(calls.map((c) => c.mute()))
    let heard = false
    for (let i = 0; i < 18 && !heard; i++) {
      await poll()
      heard = [0, 1].every((i) => levels[i]?.() > 40)
    }
    if (!heard) throw Error('No remote tone ' + JSON.stringify(states))
    log('Remote audio received in both directions')
    const peer = states[0].peers[0].id
    calls[0].adjust(peer, { volume: 45 })
    if (states[0].peers[0].volume !== 45) throw Error('Level did not update')
    await poll()
    await poll()
    if (Math.abs(levels[0]() - 45) > 3 || levels[1]() < 95)
      throw Error('Wrong gain ' + levels.map((get) => get()))
    calls[0].adjust(peer, { muted: true })
    for (let i = 0; i < 5; i++) await poll()
    if (levels[0]() > 1 || levels[1]() < 95)
      throw Error('Mute did not isolate one listener ' + levels.map((get) => get()))
    calls[0].adjust(peer, { muted: false })
    await poll()
    await poll()
    if (levels[0]() < 40 || states[0].peers[0].volume !== 45) throw Error('Could not restore level')
    calls[0].adjust(null, true)
    for (let i = 0; i < 5; i++) await poll()
    if (levels[0]() > 1 || levels[1]() < 95)
      throw Error('Mute everyone failed ' + levels.map((get) => get()))
    calls[0].adjust(null, false)
    log('Volume, individual mute and mute everyone passed')
    await Promise.all(calls.map((c) => c.mute()))
    if (!states.every((s) => s.muted) || captures.some((t) => t.readyState !== 'ended'))
      throw Error('Capture still live')
    log('Muted and released capture')
    calls[0].leave()
    await poll()
    await poll()
    if (states[1].peers.length) throw Error('Peer not removed')
    log('PASS · leave disconnected the peer')
  } catch (e) {
    log('FAIL · ' + e.message)
  } finally {
    calls.forEach((c) => c.leave())
    tone.stop()
    await sound.close()
    if (code) for (const i of [1, 0]) await api(i, { op: 'leave' }).catch(() => {})
    log('Cleanup complete')
  }
}
