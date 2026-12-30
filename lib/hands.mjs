export const ranks = '23456789TJQKA'
export const hands = [
  'High card',
  'Pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Flush',
  'Full house',
  'Four of a kind',
  'Straight flush',
]
export function evaluate(cards) {
  let score = -1,
    best = []
  const values = cards.map((c) => ranks.indexOf(c[0]) + 2)
  function five(ix) {
    const counts = Array(15).fill(0)
    for (const i of ix) counts[values[i]]++
    const v = ix.map((i) => values[i]).sort((a, b) => counts[b] - counts[a] || b - a)
    const flush = ix.every((i) => cards[i][1] === cards[ix[0]][1])
    const distinct = counts[v[0]] === 1
    if (distinct && v[0] === 14 && v[1] === 5) {
      v.shift()
      v.push(1)
    }
    const straight = distinct && v[0] - v[4] === 4
    const category =
      straight && flush
        ? 8
        : counts[v[0]] === 4
          ? 7
          : counts[v[0]] === 3 && counts[v[4]] === 2
            ? 6
            : flush
              ? 5
              : straight
                ? 4
                : counts[v[0]] === 3
                  ? 3
                  : counts[v[2]] === 2
                    ? 2
                    : distinct
                      ? 0
                      : 1
    if (!straight && v[4] === 1) {
      v.pop()
      v.unshift(14)
    }
    const value = v.reduce((s, x) => s * 15 + x, category)
    if (value > score) {
      score = value
      best = ix.map((i) => cards[i])
    }
  }
  const n = cards.length
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++) for (let e = d + 1; e < n; e++) five([a, b, c, d, e])
  return { score, best, name: hands[Math.floor(score / 15 ** 5)] }
}

const singular = [
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'jack',
  'queen',
  'king',
  'ace',
]
const plural = singular.map((rank) => (rank === 'six' ? 'sixes' : rank + 's'))
const title = (word) => word[0].toUpperCase() + word.slice(1)

// Count only cards in the best five. An ace in a wheel is the lowest card.
export function currentHand(pocket, board) {
  if (pocket.length !== 2 || ![0, 3, 4, 5].includes(board.length)) return null
  const cards = [...pocket, ...board]
  if (cards.some((c) => !/^[2-9TJQKA][schd]$/.test(c))) return null
  const { name, best } = board.length
    ? evaluate(cards)
    : {
        name: pocket[0][0] === pocket[1][0] ? 'Pair' : 'High card',
        best: pocket,
      }
  const counts = Array(13).fill(0)
  for (const c of best) counts[ranks.indexOf(c[0])]++
  const groups = counts
    .map((_, i) => i)
    .filter((i) => counts[i])
    .sort((a, b) => counts[b] - counts[a] || b - a)
  const [a, b] = groups
  const high = title(singular[a])
  let category = name,
    label
  switch (name) {
    case 'High card':
      label = high + ' high'
      break
    case 'Pair':
      category = 'One pair'
      label = 'Pair of ' + plural[a]
      break
    case 'Two pair':
      label = 'Two pair, ' + plural[a] + ' and ' + plural[b]
      break
    case 'Three of a kind':
      label = 'Three of a kind, ' + plural[a]
      break
    case 'Four of a kind':
      label = 'Four of a kind, ' + plural[a]
      break
    case 'Full house':
      label = 'Full house, ' + plural[a] + ' over ' + plural[b]
      break
    case 'Flush':
      label = high + '-high flush'
      break
    case 'Straight':
    case 'Straight flush':
      if (name === 'Straight flush' && a === 12 && b === 11) category = label = 'Royal flush'
      else label = (a === 12 && b === 3 ? 'Five' : high) + '-high ' + name.toLowerCase()
  }
  return { category, label }
}
