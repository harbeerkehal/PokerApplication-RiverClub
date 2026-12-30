import { useState } from 'react'
import { Check, Shuffle } from 'lucide-react'
import { characters, colors, extras, defaultAvatar, validAvatar } from '../lib/avatars.mjs'

const ink = '#231f21',
  cream = '#fff2d9',
  gold = '#ffbd48'
const coats = {
  Bear: '#b87449',
  Fox: '#ef753a',
  Cat: '#93a0af',
  Rabbit: cream,
  Panda: cream,
  Owl: '#ce8353',
}
const palette = Object.keys(colors)
function Face({ animal }) {
  const coat = coats[animal],
    panda = animal === 'Panda',
    owl = animal === 'Owl',
    fox = animal === 'Fox',
    cat = animal === 'Cat'
  return (
    <>
      {[false, true].map((right) => (
        <g key={String(right)} transform={right ? 'translate(100 0) scale(-1 1)' : undefined}>
          {animal === 'Rabbit' ? (
            <>
              <ellipse cx="38" cy="34" rx="9" ry="20" fill={cream} transform="rotate(-12 38 34)" />
              <path d="M34 23l4 13" stroke="#ef9f97" strokeWidth="6" />
            </>
          ) : fox || cat || owl ? (
            <path d="M25 49Q19 31 23 20Q34 21 45 35" fill={coat} />
          ) : (
            <circle cx="30" cy="34" r="11.5" fill={panda ? ink : coat} />
          )}
          {(fox || cat) && <path d="M27 27l2 12 8-6Z" fill={fox ? ink : '#ffc3ae'} stroke="none" />}
          {animal === 'Bear' && <circle cx="30" cy="34" r="6" fill="#703f2b" stroke="none" />}
        </g>
      ))}
      <path
        fill={coat}
        d={
          fox
            ? 'M20 57Q24 30 50 30T80 57L84 61 55 78Q50 81 45 78L16 61Z'
            : 'M20 56C20 21 80 21 80 56C80 87 20 87 20 56Z'
        }
      />
      {fox && (
        <path fill={cream} stroke="none" d="M19 61Q32 50 50 62Q68 50 81 61L53 77Q50 79 47 77Z" />
      )}
      {owl && <path fill={cream} stroke="none" d="M50 44C23 23 11 68 50 72C89 68 77 23 50 44" />}
      {cat && <path d="M45 33l5 8 5-8M23 55l8 3-7 2M77 55l-8 3 7 2" fill="#505667" stroke="none" />}
      {animal === 'Bear' && (
        <ellipse cx="50" cy="64" rx="14" ry="11" fill="#ffd297" stroke="none" />
      )}
      {[38, 62].map((x) => (
        <g key={x}>
          {panda && (
            <ellipse
              cx={x}
              cy="52"
              rx="9"
              ry="11"
              fill={ink}
              transform={'rotate(' + (x === 38 ? 30 : -30) + ' ' + x + ' 52)'}
            />
          )}
          {owl && <circle cx={x} cy="51" r="10" fill={gold} />}
          <ellipse cx={x} cy="51" rx={owl ? 6 : 3.6} ry={owl ? 7 : 5} fill={ink} stroke="none" />
          <circle cx={x - 1} cy="49" r={panda ? 2.9 : 1.4} fill="white" stroke="none" />
        </g>
      ))}
      {owl ? (
        <path d="M45 59L50 68 55 59 50 56Z" fill={gold} />
      ) : (
        <>
          <path
            d="M44 60Q50 57 56 60Q50 69 44 60"
            fill={cat || animal === 'Rabbit' ? '#ed8881' : ink}
            strokeWidth="2"
          />
          <path d="M50 64Q46 69 43 66M50 64Q54 69 57 66" fill="none" strokeWidth="2" />
        </>
      )}
    </>
  )
}
function Accessory({ kind }) {
  if (kind === 'Shades')
    return (
      <g fill={ink}>
        <path d="M21 45H79L75 55Q65 66 56 55L53 49H47L44 55Q35 66 25 55Z" />
        <path d="M35 48l-5 6M67 48l-5 6" stroke="#a9d4dd" />
      </g>
    )
  if (kind === 'Spectacles')
    return (
      <g fill="none">
        <circle cx="37" cy="51" r="11" />
        <circle cx="63" cy="51" r="11" />
        <path d="M48 50h4M26 49l-5-3M74 49l5-3" />
      </g>
    )
  if (kind === 'Top hat')
    return (
      <g transform="rotate(-9 50 33)">
        <path fill={ink} d="M26 35H74L65 32 68 15H32L35 32Z" />
        <path d="M36 29H64" stroke={gold} strokeWidth="5" />
      </g>
    )
  if (kind === 'Visor')
    return (
      <g>
        <path d="M25 37Q50 21 75 37L73 44Q50 34 27 44Z" fill="#179d75" />
        <path d="M27 43Q49 31 73 43Q54 47 27 43Z" fill="#7ad4b1" strokeWidth="2" />
      </g>
    )
  if (kind === 'Bow')
    return (
      <g transform="rotate(18 68 32)" fill="#f04c46">
        <path d="M68 32Q49 13 55 39L68 34Q87 52 82 25Z" />
        <circle cx="68" cy="33" r="5" fill={gold} />
      </g>
    )
  return null
}
export function Avatar({ value, name }) {
  const [animal, color, kind] = (validAvatar(value) ? value : defaultAvatar(name)).split('.')
  return (
    <svg viewBox="0 0 100 100" className="player-avatar" aria-hidden="true">
      <circle cx="50" cy="50" r="48" fill={colors[color]} stroke={ink} strokeWidth="4" />
      <circle
        cx="50"
        cy="50"
        r="43"
        fill="none"
        stroke={cream}
        strokeWidth="6"
        strokeDasharray="13.51 20.26"
        transform="rotate(-9 50 50)"
      />
      <g stroke={ink} strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
        <Face animal={animal} />
        <Accessory kind={kind} />
      </g>
    </svg>
  )
}
export function AvatarEditor({ value, save, busy, signed }) {
  const [selection, choose] = useState(null)
  const current = selection || value || defaultAvatar()
  const parts = current.split('.')
  const option = (i, item) => parts.map((v, j) => (j === i ? item : v)).join('.')
  const random = (items) => items[Math.floor(Math.random() * items.length)]
  return (
    <div className="avatar-editor">
      <div className="avatar-preview">
        <Avatar value={current} />
        <button
          className="text"
          onClick={() => choose([characters, palette, extras].map(random).join('.'))}
        >
          <Shuffle />
          Shuffle
        </button>
      </div>
      {[characters, palette, extras].map((items, i) => (
        <fieldset key={i}>
          <legend>{['Character', 'Chip color', 'Accessory'][i]}</legend>
          <div>
            {items.map((item) => (
              <button
                key={item}
                title={item}
                aria-label={item}
                aria-pressed={parts[i] === item}
                onClick={() => choose(option(i, item))}
              >
                {i === 0 ? (
                  <Avatar value={item + '.' + parts[1] + '.Classic'} />
                ) : i === 1 ? (
                  <span style={{ background: colors[item] }}>{parts[i] === item && <Check />}</span>
                ) : (
                  item
                )}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <p className="fine">
        {signed
          ? 'Your avatar follows your account.'
          : 'Your guest avatar stays with this browser.'}{' '}
        Players see it at the table and in Friends &amp; groups.
      </p>
      <button className="btn primary full" disabled={busy} onClick={() => save(current)}>
        Save avatar
      </button>
    </div>
  )
}
