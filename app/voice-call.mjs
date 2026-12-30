// Single same-origin voice connection. Never negotiate a peer-to-peer fallback.
export function startCall(
  request,
  update,
  capture = (options) => navigator.mediaDevices.getUserMedia(options),
  monitor,
  mix = { levels: {}, quiet: false },
) {
  const session = crypto.randomUUID()
  let closed = false,
    joined = false,
    pending = false,
    error = '',
    peers = [],
    expiry,
    ws,
    ctx,
    stream,
    source,
    mic,
    worklet
  const until = new Map()
  const outputs = new Map()
  const level = (id) => mix.levels[id] || { volume: 100, muted: false }
  function setGain(id, node) {
    const { volume, muted } = level(id)
    const value = mix.quiet || muted || !peers.some((p) => p.id === id) ? 0 : volume / 100
    node.gain.setTargetAtTime(value, ctx.currentTime, 0.006)
  }
  function adjust(id, settings) {
    if (closed) return
    if (id === null) mix.quiet = settings
    else mix.levels[id] = { ...level(id), ...settings }
    outputs.forEach((node, key) => setGain(key, node))
    render()
  }
  const signal = (op, data = {}) => request({ op, session, ...data })
  function render() {
    if (!closed)
      update({
        joined,
        pending,
        error,
        muted: !stream,
        quiet: mix.quiet,
        peers: peers.map((p) => ({ ...p, ...level(p.id) })),
        blocked: ctx?.state !== 'running',
      })
  }
  function stop() {
    stream?.getTracks().forEach((t) => t.stop())
    stream = null
    if (mic) {
      mic.port.onmessage = null
      mic.disconnect()
      mic.port.close()
      mic = null
    }
    source?.disconnect()
    source = null
  }
  function leave(tell = true, message = '') {
    if (closed) return
    closed = true
    clearTimeout(expiry)
    stop()
    ws?.close()
    ctx?.close().catch(() => {})
    if (tell) signal('voiceLeave').catch(() => {})
    update({ joined: false, error: message, peers: [], muted: true })
  }
  function sync(r) {
    if (!joined || closed) return
    if (r.players.find((p) => p.id === r.me)?.voice?.id !== session) {
      leave(false, 'Voice ended. Join again to reconnect.')
      return
    }
    clearTimeout(expiry)
    expiry = setTimeout(() => leave(true, 'Lost contact with the table. Voice stopped.'), 42000)
    peers = r.players
      .filter((p) => p.id !== r.me && p.voice && p.online)
      .map((p) => ({ id: p.id, name: p.name, status: p.voice.muted ? 'Listening' : 'Mic on' }))
    outputs.forEach((node, id) => setGain(id, node))
    render()
  }
  function receive({ data }) {
    if (closed) return
    if (!joined && data === 'ready') {
      joined = true
      pending = false
      sync(initial)
      return
    }
    if (!(data instanceof ArrayBuffer) || data.byteLength !== 3204 || ctx.state !== 'running')
      return
    const id = new DataView(data).getUint32(0)
    if (!peers.some((p) => p.id === id)) return
    let at = until.get(id) || 0
    if (at > ctx.currentTime + 0.45) return
    if (at < ctx.currentTime) at = ctx.currentTime + 0.07
    const buffer = ctx.createBuffer(1, 1600, 16000),
      pcm = new Int16Array(data, 4)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < pcm.length; i++) samples[i] = pcm[i] / 32768
    const player = ctx.createBufferSource()
    player.buffer = buffer
    if (!outputs.has(id)) {
      const node = ctx.createGain()
      node.gain.value = 0
      setGain(id, node)
      if (monitor) monitor(node, ctx)
      else node.connect(ctx.destination)
      outputs.set(id, node)
    }
    player.connect(outputs.get(id))
    player.start(at)
    until.set(id, at + buffer.duration)
  }
  let initial
  async function join() {
    pending = true
    render()
    try {
      ctx = new AudioContext()
      ctx.onstatechange = render
      ctx.resume().catch(() => {})
      initial = await signal('voiceJoin', { relay: true })
      if (closed) {
        signal('voiceLeave').catch(() => {})
        return
      }
      if (!initial.voiceTicket) throw Error()
      const url = new URL('/api/voice/' + initial.code, location.href)
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      ws = new WebSocket(url)
      ws.binaryType = 'arraybuffer'
      ws.onopen = () => ws.send(initial.voiceTicket)
      ws.onmessage = receive
      ws.onclose = ws.onerror = () =>
        leave(true, 'Voice disconnected. Rejoin to retry. Poker still works.')
      expiry = setTimeout(() => leave(true, 'Could not connect to table voice.'), 12000)
    } catch {
      leave(true, 'Could not join voice. Check your connection.')
    }
  }
  async function mute() {
    if (closed || !joined || pending) return
    pending = true
    error = ''
    render()
    try {
      if (stream) {
        stop()
        await signal('voiceMute', { muted: true })
      } else {
        const local = await capture({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
          video: false,
        })
        if (closed) {
          local.getTracks().forEach((t) => t.stop())
          return
        }
        stream = local
        local.getAudioTracks()[0].onended = () => {
          if (!closed && stream === local) leave(true, 'Microphone disconnected.')
        }
        worklet ??= ctx.audioWorklet.addModule('/mic.js')
        await worklet
        if (closed) return
        source = ctx.createMediaStreamSource(local)
        mic = new AudioWorkletNode(ctx, 'table-mic', { numberOfOutputs: 0 })
        await signal('voiceMute', { muted: false })
        if (closed) return
        mic.port.onmessage = ({ data }) => {
          if (!closed && stream === local && ws.readyState === 1 && ws.bufferedAmount < 12800)
            ws.send(data)
        }
        source.connect(mic)
      }
    } catch (e) {
      if (stream) {
        leave(true, 'Voice interrupted. Join again.')
        return
      }
      error =
        e.name === 'NotAllowedError'
          ? 'Microphone blocked. Allow microphone access in your browser to speak.'
          : 'Microphone unavailable. You can still listen.'
    } finally {
      pending = false
      render()
    }
  }
  return { join, sync, leave, mute, adjust, resume: () => ctx.resume().then(render) }
}
