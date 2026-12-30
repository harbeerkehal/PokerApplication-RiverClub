// No peer addresses or session tickets are shared with other players.
export function voiceAction(r, p, b, now, check) {
  check(
    !p.bot && typeof b.session === 'string' && /^[a-f0-9-]{36}$/.test(b.session),
    'Invalid voice session.',
  )
  if (b.op === 'voiceJoin') {
    check(b.relay === true, 'Refresh the page to use private voice.')
    p.voice = { id: b.session, muted: true, ticket: crypto.randomUUID() }
  } else {
    check(p.voice?.ticket && p.voice.id === b.session, 'Voice session ended.')
    if (b.op === 'voiceLeave') delete p.voice
    else {
      check(
        b.op === 'voiceMute' && typeof b.muted === 'boolean',
        'Refresh the page to use private voice.',
      )
      p.voice.muted = b.muted
    }
  }
}
