export const characters = ['Fox', 'Bear', 'Cat', 'Owl', 'Rabbit', 'Panda']
export const colors = {
  Jade: '#167761',
  Ocean: '#2b69a2',
  Honey: '#df962b',
  Plum: '#785298',
  Cherry: '#b64446',
  Mint: '#6cae98',
  Sky: '#6aafce',
  Rose: '#d9798a',
}
export const extras = ['Classic', 'Shades', 'Spectacles', 'Top hat', 'Visor', 'Bow']
export const firstAvatar = 'Fox.Jade.Classic'
export function validAvatar(value) {
  if (typeof value !== 'string' || value.length > 40) return false
  const parts = value.split('.')
  return (
    parts.length === 3 &&
    characters.includes(parts[0]) &&
    Object.hasOwn(colors, parts[1]) &&
    extras.includes(parts[2])
  )
}
export function defaultAvatar(name) {
  if (!name) return firstAvatar
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.codePointAt(0)) >>> 0
  return [
    characters[hash % characters.length],
    Object.keys(colors)[(hash >>> 4) % 8],
    'Classic',
  ].join('.')
}
