import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from '../app/page.jsx'
import { SharedReplay } from '../app/hand-tools.jsx'
import '../app/globals.css'
import '../app/hand-tools.css'
import '../app/tournament.css'
import '../app/social.css'
import '../app/dashboard.css'
import '../app/guide.css'
import '../app/profile.css'

function Identity({ signed, api }) {
  const [mode, select] = useState(signed ? 'profile' : 'login')
  const [busy, wait] = useState(false),
    [error, fail] = useState('')
  const register = mode === 'register',
    change = mode === 'change',
    remove = mode === 'delete'
  function tab(value) {
    fail('')
    select(value)
  }
  async function send(op, fields = {}) {
    if (busy) return
    wait(true)
    fail('')
    try {
      await api({ op, ...fields })
      if (op === 'authLogout' || op === 'authDelete') localStorage.removeItem('river-name')
      location.reload()
    } catch (e) {
      fail(e.status ? e.message : 'Check your connection and try again.')
      wait(false)
    }
  }
  function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    if ((register || change) && data.repeat !== (change ? data.next : data.password)) {
      fail('The passwords don’t match.')
      return
    }
    delete data.repeat
    if (remove) data.confirm = true
    send(
      register ? 'authRegister' : change ? 'authChange' : remove ? 'authDelete' : 'authLogin',
      data,
    )
  }
  return (
    <div className="account-form">
      {!signed ? (
        <div className="tool-tabs">
          <button aria-pressed={!register} onClick={() => tab('login')}>
            Sign in
          </button>
          <button aria-pressed={register} onClick={() => tab('register')}>
            Create account
          </button>
        </div>
      ) : (
        <h3>@{signed}</h3>
      )}
      {mode === 'profile' ? (
        <>
          <p>
            Your friends, groups and results follow your account. Set who sees you at a table in
            Friends &amp; groups.
          </p>
          <button disabled={busy} className="btn full" onClick={() => tab('change')}>
            Change password
          </button>
          <button disabled={busy} className="btn primary full" onClick={() => send('authLogout')}>
            Sign out
          </button>
          <button disabled={busy} className="text sub" onClick={() => tab('delete')}>
            Delete account
          </button>
        </>
      ) : (
        <form key={mode} onSubmit={submit}>
          {register && (
            <p>Your friends can see when you’re playing. You can hide your status in Friends.</p>
          )}
          {remove && (
            <p>
              This permanently removes your account, friendships, group memberships, scores and
              saved replays. Enter your password to confirm.
            </p>
          )}
          {!signed && (
            <label>
              Username
              <input
                name="username"
                required
                pattern="[a-zA-Z0-9_]{3,16}"
                title="3 to 16 letters, numbers or underscores"
                maxLength={16}
                autoCapitalize="none"
                spellCheck={false}
                autoComplete="username"
              />
            </label>
          )}
          {register && (
            <p className="fine">
              3 to 16 letters, numbers or underscores. Friends can add you by this name.
            </p>
          )}
          <label>
            {register ? 'Choose a password' : change ? 'Current password' : 'Password'}
            <input
              name="password"
              type="password"
              required
              minLength={register ? 15 : 1}
              maxLength={256}
              autoComplete={register ? 'new-password' : 'current-password'}
            />
          </label>
          {change && (
            <label>
              New password
              <input
                name="next"
                type="password"
                required
                minLength={15}
                maxLength={256}
                autoComplete="new-password"
              />
            </label>
          )}
          {(register || change) && (
            <>
              <p className="fine">
                Use at least 15 characters. Save your password somewhere safe. We can’t reset it by
                email.
              </p>
              <label>
                Confirm password
                <input
                  name="repeat"
                  type="password"
                  required
                  maxLength={256}
                  autoComplete="new-password"
                />
              </label>
            </>
          )}
          <button className="btn primary full" disabled={busy}>
            {busy
              ? 'Please wait'
              : register
                ? 'Create account'
                : change
                  ? 'Change password and sign out other devices'
                  : remove
                    ? 'Permanently delete account'
                    : 'Sign in'}
          </button>
          {signed && (
            <button
              disabled={busy}
              type="button"
              className="text sub"
              onClick={() => tab('profile')}
            >
              Cancel
            </button>
          )}
        </form>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  )
}
if (localStorage.getItem('river-theme') === 'dark') {
  document.documentElement.dataset.theme = 'dark'
  document.querySelector('meta[name=theme-color]').content = '#101916'
}
const root = createRoot(document.getElementById('root'))
window.addEventListener('hashchange', (e) => {
  if ([e.oldURL, e.newURL].some((url) => new URL(url).hash.startsWith('#replay=')))
    location.reload()
})
async function start() {
  if (location.hash.startsWith('#replay=')) {
    root.render(<SharedReplay link={location.hash.slice(8)} />)
    return
  }
  try {
    const res = await fetch('/api/table', { cache: 'no-store' })
    if (!res.ok) throw Error()
    const { username } = await res.json()
    root.render(<App standalone={{ username: username || '', Identity }} />)
  } catch {
    root.render(
      <button className="btn primary" onClick={start}>
        Reconnect to River Club
      </button>,
    )
  }
}
start()
