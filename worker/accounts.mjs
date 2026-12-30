import { argon2id } from '@noble/hashes/argon2.js'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'
import { GameError } from '../lib/game.mjs'

const day = 86400000
const random = () => bytesToHex(crypto.getRandomValues(new Uint8Array(32)))
const digest = async (value) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
export const ticketHash = async (value) => bytesToHex(await digest('voice/' + value))
export const username = (s) =>
  typeof s === 'string' && /^[a-zA-Z0-9_]{3,16}$/.test(s) ? s.toLowerCase() : ''
const fail = (msg) => {
  throw new GameError(msg)
}
const local = (req) =>
  ['127.0.0.1', 'localhost'].includes(new URL(req.url).hostname) &&
  new URL(req.url).protocol === 'http:'
const cookie = (req) => (local(req) ? 'river-local' : '__Host-river')
function response(req, data, session) {
  const headers = { 'Cache-Control': 'no-store' }
  if (session !== undefined)
    headers['Set-Cookie'] =
      cookie(req) +
      '=' +
      session +
      '; Path=/; Max-Age=' +
      (session ? 14 * 86400 : 0) +
      '; HttpOnly; SameSite=Strict' +
      (local(req) ? '' : '; Secure')
  return Response.json(data, { headers })
}
// A private Durable Object gives the memory-hard KDF its own CPU budget.
// The login object serializes the synchronous hashes and stores nothing.
export class PasswordHasher {
  async fetch(request) {
    const { password, salt } = await request.json()
    const hash = argon2id(password, hexToBytes(salt), { m: 19456, t: 2, p: 1, dkLen: 32 })
    return new Response(bytesToHex(hash))
  }
}
async function derive(env, password, salt) {
  const ns = env.PASSWORDS
  const result = await ns.get(ns.idFromName('passwords')).fetch('https://internal/derive', {
    method: 'POST',
    body: JSON.stringify({ password, salt }),
  })
  const hash = await result.text()
  if (!result.ok || !/^[a-f0-9]{64}$/.test(hash)) throw Error('Password service unavailable')
  return hash
}
export async function limit(db, bucket, n, now) {
  const row = await db
    .prepare(
      `INSERT INTO throttles VALUES (?,?,1)
    ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN until_ms<=? THEN 1 ELSE attempts+1 END,
    until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END RETURNING attempts`,
    )
    .bind(bucket, now + 600000, now, now)
    .first()
  if (row.attempts > n) fail('Too many attempts. Try again in 10 minutes.')
}
async function guest(db, token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) fail('Invalid guest session.')
  const id = Array.from(await digest('guest/' + token)).join('.')
  if (await db.prepare('SELECT 1 FROM converted_guests WHERE person=?').bind(id).first())
    fail('This profile now has a password. Please sign in.')
  return id
}
export async function identity(req, env, b, now) {
  const db = env.DB,
    q = (sql, ...args) => db.prepare(sql).bind(...args)
  const sid = (req.headers.get('Cookie') || '')
    .split(/;\s*/)
    .find((x) => x.startsWith(cookie(req) + '='))
    ?.slice(cookie(req).length + 1)
  const tokenHash = sid && /^[0-9a-f]{64}$/.test(sid) ? bytesToHex(await digest(sid)) : null
  const user = tokenHash
    ? await q(
        `SELECT a.person,a.username,a.visible FROM sessions s
    JOIN accounts a ON a.person=s.person WHERE s.digest=? AND s.expires>?`,
        tokenHash,
        now,
      ).first()
    : null
  const { op } = b
  if (op === 'authStatus')
    return response(req, { username: user?.username || '', visible: !!user?.visible })
  if (op === 'authLogout') {
    if (tokenHash) await q('DELETE FROM sessions WHERE digest=?', tokenHash).run()
    return response(req, { ok: true }, '')
  }
  if (op === 'authRegister' || op === 'authLogin' || op === 'authChange' || op === 'authDelete') {
    const register = op === 'authRegister',
      manage = op === 'authChange' || op === 'authDelete'
    if (manage && !user) fail('Sign in again.')
    if (!manage && user) fail('Sign out first.')
    const name = manage ? user.username : username(b.username)
    if (!name) fail('Use 3 to 16 letters, numbers or underscores for your username.')
    const pass = b.password
    if (typeof pass !== 'string' || pass.length > 256 || !pass)
      fail('Enter a password up to 256 characters.')
    const next = register ? pass : b.next
    if (register || op === 'authChange') {
      if (typeof next !== 'string' || [...next].length < 15 || next.length > 256 || !next.trim())
        fail('Use a password with 15 to 256 characters.')
    }
    const ip = bytesToHex(await digest(req.headers.get('CF-Connecting-IP') || 'local'))
    await limit(db, 'source/' + ip, 40, now)
    await limit(db, 'name/' + name, 10, now)
    await db.batch([
      q('DELETE FROM sessions WHERE expires<=?', now),
      q('DELETE FROM throttles WHERE until_ms<=?', now),
    ])
    let key, salt, hash
    const tasks = []
    if (register) {
      key = 'user/' + random()
      salt = random()
      hash = await derive(env, pass, salt)
      if (await q('SELECT 1 FROM accounts WHERE username=?', name).first())
        fail('Choose a different username.')
      tasks.push(
        q(
          'INSERT INTO accounts(person,username,salt,verifier) VALUES(?,?,?,?)',
          key,
          name,
          salt,
          hash,
        ),
      )
    } else {
      const row = await q(
        'SELECT person,salt,verifier FROM accounts WHERE username=?',
        name,
      ).first()
      const test = await derive(env, pass, row?.salt || random())
      if (!row || !crypto.subtle.timingSafeEqual(hexToBytes(test), hexToBytes(row.verifier)))
        fail('Incorrect username or password.')
      key = row.person
      if (manage && user.person !== key) fail('Sign in again.')
      if (op === 'authDelete') {
        if (b.confirm !== true) fail('Confirm account deletion.')
        if (await q('SELECT 1 FROM poker_clubs WHERE owner=?', key).first())
          fail('Close your groups before deleting this account.')
        if (await q('SELECT 1 FROM presence WHERE person=? AND seen>?', key, now - 45000).first())
          fail('Leave your table before deleting your account.')
        await db.batch([
          q('DELETE FROM player_blocks WHERE owner=? OR target=?', key, key),
          q('DELETE FROM personal_results WHERE person=?', key),
          q('DELETE FROM player_avatars WHERE person=?', key),
          q('DELETE FROM poker_friends WHERE sender=? OR recipient=?', key, key),
          q('DELETE FROM club_invites WHERE recipient=?', key),
          q('DELETE FROM club_members WHERE person=?', key),
          q('DELETE FROM night_scores WHERE person=?', key),
          q('DELETE FROM accounts WHERE person=?', key),
        ])
        return response(req, { ok: true }, '')
      }
      hash = row.verifier
      if (op === 'authChange') {
        salt = random()
        hash = await derive(env, next, salt)
        tasks.push(
          q(
            'UPDATE accounts SET salt=?,verifier=? WHERE person=? AND verifier=?',
            salt,
            hash,
            key,
            row.verifier,
          ),
          q('DELETE FROM sessions WHERE person=?', key),
        )
      }
    }
    const session = random()
    tasks.push(
      q(
        'INSERT INTO sessions SELECT ?,person,? FROM accounts WHERE person=? AND verifier=?',
        bytesToHex(await digest(session)),
        now + 14 * day,
        key,
        hash,
      ),
      q('DELETE FROM throttles WHERE bucket=?', 'name/' + name),
    )
    const result = await db.batch(tasks)
    if (!result.at(-2).meta.changes) fail('Please sign in again.')
    return response(req, { username: name }, session)
  }
  if (b.account) {
    if (!user || user.username !== b.account)
      return Response.json(
        { error: 'Sign in again to use your account.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      )
    return { ...user, sessionDigest: tokenHash }
  }
  return { person: await guest(db, b.token) }
}
