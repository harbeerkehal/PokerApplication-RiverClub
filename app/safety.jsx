import { useState } from 'react'
import { Ban, Flag, ShieldCheck } from 'lucide-react'

export function Safety({ player, api, done, cancel }) {
  const [step, choose] = useState(''),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const { name, block, friend, seat } = player
  async function submit(op, extra = {}) {
    if (busy) return
    wait(true)
    fail('')
    try {
      await api({ op, seat, friend, block, ...extra })
      await done(
        op === 'socialReport'
          ? 'Report submitted for review.'
          : block
            ? 'Player unblocked.'
            : 'Player blocked.',
      )
    } catch (e) {
      fail(e.status ? e.message : 'Check your connection and try again.')
    } finally {
      wait(false)
    }
  }
  return (
    <section className="safety">
      <h3>{name}</h3>
      {step === 'report' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit('socialReport', Object.fromEntries(new FormData(e.currentTarget)))
          }}
        >
          <label>
            Reason
            <select name="reason" required defaultValue="">
              <option value="" disabled>
                Choose a reason
              </option>
              {['Harassment', 'Spam', 'Cheating', 'Offensive name', 'Other'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            What happened? (optional)
            <textarea rows={3} name="details" maxLength={400} />
          </label>
          <p className="fine">
            The site owner can review this report. It won’t appear in chat. Please leave out
            personal information.
          </p>
          <button className="btn primary full" disabled={busy}>
            Submit report
          </button>
        </form>
      ) : step === 'block' ? (
        <>
          <p>
            {block
              ? 'You’ll be able to contact each other again. You’ll need to send a new friend request to reconnect.'
              : 'Blocking removes this friendship and stops new requests and invites. You won’t hear each other or see each other’s chat or reactions. You can still finish the game.'}
          </p>
          <button
            className="btn primary full"
            disabled={busy}
            onClick={() => submit(block ? 'socialUnblock' : 'socialBlock')}
          >
            {block ? 'Unblock player' : 'Block player'}
          </button>
        </>
      ) : (
        <>
          <button className="btn full" onClick={() => choose('block')}>
            {block ? <ShieldCheck /> : <Ban />}
            {block ? 'Unblock player' : 'Block player'}
          </button>
          <button className="btn full" onClick={() => choose('report')}>
            <Flag />
            Report player
          </button>
        </>
      )}
      <button
        className="text sub"
        disabled={busy}
        onClick={() => {
          fail('')
          if (step) choose('')
          else cancel()
        }}
      >
        {step ? 'Back' : 'Cancel'}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
