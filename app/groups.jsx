import { Avatar } from './avatar'
import { Safety } from './safety'
import { useEffect, useState } from 'react'
import {
  Crown,
  UserMinus,
  Shield,
  ChevronLeft,
  Copy,
  DoorOpen,
  Plus,
  RefreshCw,
  Trophy,
  UserPlus,
  UsersRound,
} from 'lucide-react'
const fmt = (n) => n.toLocaleString('en-US')
const metrics = {
  wins: 'Hands won',
  net: 'Net chips',
  titles: 'Tournament wins',
  biggest: 'Biggest payout',
  games: 'Games played',
}
function OwnerCrown() {
  return (
    <span className="owner-crown" title="Group creator" role="img" aria-label="Group creator">
      <Crown aria-hidden="true" />
    </span>
  )
}
function Board({ group }) {
  const [metric, sort] = useState('wins')
  const rows = group.board.slice().sort((a, b) => b[metric] - a[metric])
  return (
    <div className="club-board">
      <div className="row between">
        <h3>Leaderboard</h3>
        <select value={metric} aria-label="Rank by" onChange={(e) => sort(e.target.value)}>
          {Object.entries(metrics).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="club-grid">
        <b>Player</b>
        <span>Hands</span>
        <span>Won</span>
        <span>
          {metric === 'wins'
            ? 'Net'
            : { net: 'Net', titles: 'Titles', biggest: 'Best', games: 'Games' }[metric]}
        </span>
      </div>
      {rows.map((p, i) => (
        <div className={'club-grid' + (p.me ? ' mine' : '')} key={p.name}>
          <b>
            <em>{rows.findIndex((x) => x[metric] === p[metric]) + 1}</em>
            {p.avatar && <Avatar value={p.avatar} />}
            {p.name}
            {!!p.owner && <OwnerCrown />}
            {p.me ? ' (you)' : ''}
          </b>
          <span>{fmt(p.hands)}</span>
          <span>{fmt(p.wins)}</span>
          <span>{fmt(p[metric === 'wins' ? 'net' : metric])}</span>
        </div>
      ))}
      <p className="fine">
        Hands and tournaments count when at least two people play. Each room counts as one game.
        Rebuys and chip adjustments don’t count toward your winnings.
      </p>
    </div>
  )
}
export function Groups({ api, open, copy, start, join, enter, initial, signed, inRoom, busy }) {
  const [data, store] = useState({ groups: [], friends: [], invitations: [] }),
    [group, show] = useState(null)
  const [tab, select] = useState('groups'),
    [pending, wait] = useState(false),
    [notice, flash] = useState(''),
    [error, fail] = useState('')
  const [player, protect] = useState(null)
  const [handle, setHandle] = useState('')
  const [name, rename] = useState(signed || localStorage.getItem('river-name') || ''),
    [title, titleSet] = useState(''),
    [invite, code] = useState('')
  const [confirm, ask] = useState(''),
    [friend, pick] = useState(''),
    [invitation, choose] = useState(null)
  const friends = data.friends.filter((f) => f.accepted)
  const requests = data.friends.filter((f) => !f.accepted && f.incoming)
  async function run(fn) {
    if (pending) return
    wait(true)
    fail('')
    flash('')
    ask('')
    try {
      await fn()
    } catch (e) {
      fail(e.status ? e.message : 'Connection failed. Try again.')
    } finally {
      wait(false)
    }
  }
  async function refresh(id) {
    const list = await api({ op: 'socialList' })
    store(list)
    if (id && list.groups.some((g) => g.id === id)) show(await api({ op: 'socialClub', id }))
    else if (id) {
      show(null)
      fail('You’re no longer a member of this group.')
    } else show(null)
  }
  useEffect(() => {
    run(() => refresh(initial))
  }, [])
  useEffect(() => {
    if (!signed || inRoom || group || pending || player || tab !== 'friends') return
    let stopped = false
    const timer = setInterval(async () => {
      if (document.hidden) return
      try {
        const result = await api({ op: 'socialList' })
        if (!stopped) store(result)
      } catch {}
    }, 5000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [tab, group, inRoom, signed, pending, player])
  function act(op, id) {
    run(async () => {
      await api({ op, id })
      await refresh()
    })
  }
  function navigate(to) {
    select(to)
    choose(null)
    ask('')
    fail('')
    flash('')
  }
  function entry(e) {
    e.preventDefault()
    run(async () => {
      const result = await api({
        op: tab === 'create' ? 'socialCreate' : 'socialJoin',
        title,
        name,
        invite: invitation ? '' : invite,
        id: invitation?.id,
      })
      localStorage.setItem('river-name', name.trim())
      await refresh(result.id)
      navigate('groups')
      titleSet('')
      code('')
    })
  }
  if (player)
    return (
      <Safety
        player={player}
        api={api}
        cancel={() => protect(null)}
        done={(message) => {
          protect(null)
          run(async () => {
            await refresh()
            flash(message)
          })
        }}
      />
    )
  return (
    <div className="groups">
      {group ? (
        <>
          <div className="row between">
            {inRoom ? (
              <b>Group results</b>
            ) : (
              <button
                className="text"
                disabled={pending}
                onClick={() =>
                  run(async () => {
                    await refresh()
                    navigate('groups')
                  })
                }
              >
                <ChevronLeft />
                Groups
              </button>
            )}
            <button
              className="icon"
              aria-label="Refresh leaderboard"
              onClick={() => run(() => refresh(group.id))}
            >
              <RefreshCw />
            </button>
          </div>
          <h3 className="club-title">{group.title}</h3>
          <div className="club-summary">
            <UsersRound />
            {group.board.length} {group.board.length === 1 ? 'member' : 'members'} (playing as{' '}
            {group.nickname})
          </div>
          {!inRoom && (
            <>
              {group.active.map((a) => (
                <button
                  className="active-table row between"
                  key={a.room}
                  disabled={busy || pending}
                  onClick={() => join(a.room, group.nickname)}
                >
                  <span>
                    <b>{a.room}</b> with {a.seats}/{a.capacity} seats
                    <br />
                    <small>
                      {a.locked
                        ? 'Rejoin only'
                        : a.hand
                          ? 'Hand #' + a.hand
                          : 'Waiting for players'}
                    </small>
                  </span>
                  <span className="row">
                    Join
                    <DoorOpen />
                  </span>
                </button>
              ))}
              <button className="btn primary full" onClick={() => start(group)}>
                <Plus />
                Start group table
              </button>
            </>
          )}
          {!!group.admin && (
            <details className="club-options">
              <summary>Invite friends</summary>
              <p className="fine">
                Share this code with people you trust. Anyone with it can join the group.
              </p>
              <button className="invite-code" onClick={() => copy(group.invite)}>
                {group.invite}
                <Copy />
              </button>
              <button
                className="text"
                disabled={pending}
                onClick={() =>
                  run(async () => {
                    await api({ op: 'socialRotate', id: group.id })
                    await refresh(group.id)
                    flash('New code ready. The previous code has expired.')
                  })
                }
              >
                Replace invite code
              </button>
              {!!friends.length && (
                <div className="row friend-picker">
                  <select
                    aria-label="Choose a friend"
                    value={friend}
                    onChange={(e) => pick(e.target.value)}
                  >
                    <option value="">Choose a friend</option>
                    {friends.map((f) => (
                      <option value={f.id} key={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn small"
                    disabled={!friend || pending}
                    onClick={() =>
                      run(async () => {
                        await api({ op: 'socialInvite', id: group.id, friend })
                        flash('Invitation sent.')
                      })
                    }
                  >
                    Invite
                  </button>
                </div>
              )}
            </details>
          )}
          {!!group.admin && (
            <details
              className="club-options manage-members"
              onToggle={(e) => {
                if (!e.currentTarget.open) ask('')
              }}
            >
              <summary>Manage members</summary>
              {group.board.map((p) => (
                <div className="group-member" key={p.name}>
                  {p.member && confirm === p.member ? (
                    <div className="kick-confirm">
                      <b>
                        Remove {p.name} from {group.title}?
                      </b>
                      <p className="fine">
                        The group invite code will change so they can’t reuse it. If they’re already
                        playing, they’ll keep their current seat.
                      </p>
                      <div className="row">
                        <button className="btn small" disabled={pending} onClick={() => ask('')}>
                          Cancel
                        </button>
                        <button
                          className="btn small primary"
                          disabled={pending}
                          onClick={() =>
                            run(async () => {
                              await api({
                                op: 'socialKick',
                                id: group.id,
                                member: p.member,
                                name: p.name,
                                confirm: true,
                              })
                              await refresh(group.id)
                              flash(p.name + ' was removed. The new code is under Invite friends.')
                            })
                          }
                        >
                          Remove from group
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <b>
                        {p.avatar && <Avatar value={p.avatar} />}
                        {p.name}
                        {!!p.owner && <OwnerCrown />}
                        {p.me ? ' (you)' : ''}
                      </b>
                      {p.member && (
                        <button
                          className="text"
                          disabled={pending}
                          aria-label={'Remove ' + p.name + ' from group'}
                          onClick={() => {
                            ask(p.member)
                            flash('')
                            fail('')
                          }}
                        >
                          <UserMinus />
                          Remove
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))}
            </details>
          )}
          <Board group={group} />
          {!inRoom && (
            <details className="club-options">
              <summary>{group.admin ? 'Group settings' : 'Manage membership'}</summary>
              {confirm === 'group' ? (
                <>
                  <p>
                    {group.admin
                      ? 'Permanently delete this group and its leaderboard for everyone?'
                      : 'Leave this group? You’ll need an invite to come back.'}
                  </p>
                  <div className="row">
                    <button className="btn small" onClick={() => ask('')}>
                      Cancel
                    </button>
                    <button
                      className="btn small primary"
                      disabled={pending}
                      onClick={() =>
                        run(async () => {
                          await api({ op: 'socialLeave', id: group.id, confirm: true })
                          await refresh()
                          navigate('groups')
                        })
                      }
                    >
                      {group.admin ? 'Delete permanently' : 'Leave group'}
                    </button>
                  </div>
                </>
              ) : (
                <button className="text sub" onClick={() => ask('group')}>
                  {group.admin ? 'Delete group' : 'Leave group'}
                </button>
              )}
            </details>
          )}
        </>
      ) : (
        !inRoom && (
          <>
            <div className="tool-tabs">
              {[
                ['groups', 'Groups'],
                ['friends', 'Friends' + (requests.length ? ' (' + requests.length + ')' : '')],
              ].map(([id, label]) => (
                <button key={id} aria-pressed={tab === id} onClick={() => navigate(id)}>
                  {label}
                </button>
              ))}
              <button
                aria-label="Refresh groups"
                disabled={pending}
                onClick={() => run(() => refresh())}
              >
                <RefreshCw />
              </button>
            </div>
            {tab === 'groups' && (
              <>
                {!signed && (
                  <p className="fine">
                    <button className="signin" onClick={() => open('identity')}>
                      Sign in or create an account
                    </button>{' '}
                    to find friends and keep your results on any device.
                  </p>
                )}
                {data.invitations.map((g) => (
                  <div className="person" key={g.id}>
                    <b>
                      {g.title}
                      <small>Group invitation</small>
                    </b>
                    <button
                      className="text"
                      onClick={() => {
                        navigate('join')
                        choose(g)
                      }}
                    >
                      Join
                    </button>
                    <button className="text" onClick={() => act('socialDecline', g.id)}>
                      Decline
                    </button>
                  </div>
                ))}
                {data.groups.map((g) => (
                  <button
                    key={g.id}
                    disabled={pending}
                    className="group-row row between"
                    onClick={() => run(() => refresh(g.id))}
                  >
                    <span>
                      <b>{g.title}</b>
                      <small>
                        {g.nickname}
                        {!!g.admin && <OwnerCrown />}
                      </small>
                    </span>
                    <Trophy />
                  </button>
                ))}
                {!data.groups.length && !pending && (
                  <p>Create a group to play together and keep score across game nights.</p>
                )}
                <button className="btn primary full" onClick={() => navigate('create')}>
                  <Plus />
                  Create group
                </button>
                <button className="btn full" onClick={() => navigate('join')}>
                  <UserPlus />
                  Join with a code
                </button>
              </>
            )}
            {tab === 'friends' && (
              <>
                {signed ? (
                  <>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        run(async () => {
                          await api({ op: 'socialAdd', username: handle.trim().replace(/^@/, '') })
                          setHandle('')
                          await refresh()
                          flash('Friend request sent.')
                        })
                      }}
                    >
                      <label htmlFor="friend-name">Add a friend by username</label>
                      <div className="row friend-search">
                        <input
                          id="friend-name"
                          value={handle}
                          onChange={(e) => setHandle(e.target.value)}
                          required
                          maxLength={17}
                          autoCapitalize="none"
                          placeholder="@username"
                        />
                        <button className="btn small" disabled={pending}>
                          Add friend
                        </button>
                      </div>
                    </form>
                    <label className="toggle presence">
                      <input
                        type="checkbox"
                        checked={!!data.visible}
                        disabled={pending}
                        onChange={(e) => {
                          const visible = e.target.checked
                          run(async () => {
                            await api({ op: 'socialVisibility', visible })
                            await refresh()
                          })
                        }}
                      />
                      Show friends when I’m at a table
                    </label>
                    <p className="fine">
                      Only accepted friends can see you. Practice stays private. The host decides
                      who joins.
                    </p>
                  </>
                ) : (
                  <p>
                    <button className="signin" onClick={() => open('identity')}>
                      Sign in or create an account
                    </button>{' '}
                    to add friends by username and request a seat at their tables.
                  </p>
                )}
                {data.friends.map((f) => (
                  <div className="person friend-item" key={f.id}>
                    <div>
                      <b>
                        {f.avatar && <Avatar value={f.avatar} />}
                        {f.username ? '@' : 'Guest '}
                        {f.name}
                      </b>
                      <small>
                        {!f.accepted
                          ? f.incoming
                            ? 'Friend request'
                            : 'Request sent'
                          : f.atTable
                            ? {
                                pending: 'Waiting for the host',
                                denied: 'Request denied',
                                accepted: 'Accepted. Join within two minutes.',
                                members: 'At a members-only table',
                                locked: 'At a locked table',
                                full: 'Table full',
                                seated: 'You have a seat',
                                open: 'At a table',
                              }[f.status]
                            : f.username && signed
                              ? 'No table shown'
                              : 'Friend'}
                      </small>
                    </div>
                    {!f.accepted && !!f.incoming && (
                      <button
                        className="btn small"
                        disabled={pending}
                        onClick={() => act('socialAccept', f.id)}
                      >
                        Accept
                      </button>
                    )}
                    {f.status === 'open' && (
                      <button
                        className="btn small"
                        disabled={pending}
                        onClick={() => act('friendRequest', f.id)}
                      >
                        Request to join
                      </button>
                    )}
                    {['accepted', 'seated'].includes(f.status) && (
                      <button
                        className="btn small primary"
                        disabled={busy || pending}
                        onClick={() => enter(f.id)}
                      >
                        Join table
                      </button>
                    )}
                    <button
                      className="text"
                      disabled={pending}
                      onClick={() =>
                        f.accepted && confirm !== f.id ? ask(f.id) : act('socialRemove', f.id)
                      }
                    >
                      {f.accepted
                        ? confirm === f.id
                          ? 'Confirm removal'
                          : 'Remove'
                        : f.incoming
                          ? 'Decline'
                          : 'Cancel'}
                    </button>
                    <button
                      className="icon"
                      aria-label={'Block or report ' + f.name}
                      title="Block or report"
                      onClick={() =>
                        protect({ name: (f.username ? '@' : '') + f.name, friend: f.id })
                      }
                    >
                      <Shield />
                    </button>
                  </div>
                ))}
                {!!data.blocks?.length && (
                  <details className="club-options">
                    <summary>Blocked players ({data.blocks.length})</summary>
                    {data.blocks.map((b) => (
                      <div key={b.id} className="person">
                        <b>{b.label}</b>
                        <button
                          className="text"
                          onClick={() => protect({ name: b.label, block: b.id })}
                        >
                          Manage
                        </button>
                      </div>
                    ))}
                  </details>
                )}
              </>
            )}
            {(tab === 'create' || tab === 'join') && (
              <form onSubmit={entry}>
                <h3>
                  {tab === 'create' ? 'New group' : 'Join ' + (invitation?.title || 'a group')}
                </h3>
                {tab === 'create' ? (
                  <label>
                    Group name
                    <input
                      required
                      maxLength={36}
                      value={title}
                      placeholder="Friday night poker"
                      onChange={(e) => titleSet(e.target.value)}
                    />
                  </label>
                ) : (
                  !invitation && (
                    <label>
                      Group invite code
                      <input
                        required
                        className="codeInput"
                        value={invite}
                        maxLength={18}
                        onChange={(e) => code(e.target.value.toUpperCase())}
                      />
                    </label>
                  )
                )}
                <label>
                  Your name in this group
                  <input
                    required
                    maxLength={16}
                    value={name}
                    onChange={(e) => rename(e.target.value)}
                  />
                </label>
                <button className="btn primary full" disabled={pending}>
                  {tab === 'create' ? 'Create group' : 'Join group'}
                </button>
              </form>
            )}
          </>
        )
      )}
      {pending && <p role="status">Updating</p>}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
