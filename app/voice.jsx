import { useEffect, useRef, useState } from 'react'
import { Headphones, Mic, MicOff, PhoneOff, Volume2, VolumeX, X } from 'lucide-react'
import { startCall } from './voice-call.mjs'

export function Voice({ r, request }) {
  const [state, change] = useState({ peers: [], muted: true }),
    [open, toggle] = useState(false)
  const call = useRef(null),
    box = useRef(null)
  const mix = useRef({ levels: {}, quiet: false })
  const participants = r.players.filter((p) => p.voice && p.id !== r.me)
  useEffect(() => {
    call.current?.sync(r)
  }, [r])
  useEffect(() => {
    const close = () => call.current?.leave()
    window.addEventListener('pagehide', close)
    return () => {
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [])
  useEffect(() => {
    if (!open) return
    function close(e) {
      if (e.key === 'Escape' || !box.current?.contains(e.target)) toggle(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', close)
    }
  }, [open])

  const blocked = state.blocked
  const label = state.joined
    ? state.muted
      ? 'Voice chat, mic off'
      : 'Voice chat, mic on'
    : 'Voice chat'
  return (
    <div className="voice" ref={box}>
      <button
        className={
          'icon ' +
          (state.joined ? 'joined' : '') +
          (state.joined && !state.muted ? ' broadcasting' : '')
        }
        aria-label={label}
        title={label}
        onClick={() => toggle(!open)}
        aria-expanded={open}
      >
        {!state.joined ? <Headphones /> : state.muted ? <MicOff /> : <Mic />}
        {(blocked || state.error) && <i />}
      </button>
      {open && (
        <section aria-label="Voice chat" className="voice-box">
          <div className="row between">
            <h3>Table voice</h3>
            <button className="icon" aria-label="Close voice panel" onClick={() => toggle(false)}>
              <X />
            </button>
          </div>
          {!state.joined ? (
            <>
              <p>You’ll join with your mic off. Turn it on when you’re ready to talk.</p>
              {participants.length > 0 && (
                <p>
                  {participants.map((p) => p.name).join(', ')}{' '}
                  {participants.length === 1 ? 'is' : 'are'} in the call.
                </p>
              )}
              <details className="voice-info">
                <summary>How voice works</summary>Cloudflare relays the call so players can’t see
                each other’s IP addresses. Audio is encrypted in transit. River Club doesn’t record
                calls.
              </details>
              <button
                className="btn primary full"
                disabled={state.pending}
                onClick={() => {
                  call.current = startCall(request, change, undefined, undefined, mix.current)
                  call.current.join()
                }}
              >
                <Headphones />
                {state.pending ? 'Joining' : 'Join voice'}
              </button>
            </>
          ) : (
            <>
              <p>
                {state.muted ? 'Your microphone is off.' : 'Your microphone is live.'}{' '}
                {!state.peers.length && 'Waiting for someone to join.'}
              </p>
              {state.peers.length > 0 && (
                <div className="row between mix-head">
                  <b>What you hear</b>
                  <button
                    className="text"
                    aria-pressed={state.quiet}
                    onClick={() => call.current.adjust(null, !state.quiet)}
                  >
                    {state.quiet ? 'Restore sound' : 'Mute everyone'}
                  </button>
                </div>
              )}
              {state.peers.map((p) => (
                <div key={p.id} className="voice-peer">
                  <div className="row">
                    <b>{p.name}</b>
                    <small>{p.status}</small>
                    {participants.find((x) => x.id === p.id)?.voice.muted ? <MicOff /> : <Mic />}
                  </div>
                  <div className="row mix-controls">
                    <button
                      className="icon"
                      aria-label={(p.muted || !p.volume ? 'Unmute ' : 'Mute ') + p.name}
                      aria-pressed={p.muted || !p.volume}
                      disabled={state.quiet}
                      onClick={() =>
                        call.current.adjust(p.id, {
                          muted: !!p.volume && !p.muted,
                          volume: p.volume || 100,
                        })
                      }
                    >
                      {state.quiet || p.muted || !p.volume ? <VolumeX /> : <Volume2 />}
                    </button>
                    <input
                      type="range"
                      min="0"
                      max="150"
                      step="5"
                      aria-label={p.name + ' volume'}
                      aria-valuetext={p.volume + '%'}
                      value={p.volume}
                      disabled={state.quiet}
                      onChange={(e) =>
                        call.current.adjust(p.id, { volume: +e.target.value, muted: false })
                      }
                    />
                    <output>{state.quiet || p.muted ? 'Muted' : p.volume + '%'}</output>
                  </div>
                </div>
              ))}

              {blocked && (
                <button className="btn full" onClick={() => call.current.resume()}>
                  <Volume2 />
                  Enable playback
                </button>
              )}
              <button
                className="btn primary full"
                disabled={state.pending}
                onClick={() => call.current.mute()}
              >
                {state.muted ? <Mic /> : <MicOff />}
                {state.muted ? 'Turn on mic' : 'Mute mic'}
              </button>
              <button className="text sub" onClick={() => call.current.leave()}>
                <PhoneOff />
                Leave voice
              </button>
            </>
          )}
          {state.error && <p role="alert">{state.error}</p>}
        </section>
      )}
    </div>
  )
}
