import { table } from '../worker/table'
import { relay } from '../worker/relay.mjs'
export { TableVoice } from '../worker/relay.mjs'
export { PasswordHasher } from '../worker/accounts.mjs'

export default {
  fetch(
    req: Request,
    env: { DB: D1Database; VOICE: DurableObjectNamespace; PASSWORDS: DurableObjectNamespace },
  ) {
    const url = new URL(req.url),
      origin = req.headers.get('Origin')
    const voice = url.pathname.match(/^\/api\/voice\/([A-Z2-9]{6})$/)
    if (origin && origin !== url.origin) return new Response('Invalid origin', { status: 403 })
    if (voice && origin === url.origin && req.headers.get('Upgrade')?.toLowerCase() === 'websocket')
      return relay(env, voice[1], true)
    if (url.pathname !== '/api/table') return new Response('Not found', { status: 404 })
    return table(req, env)
  },
}
