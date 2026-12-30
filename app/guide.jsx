import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, Search } from 'lucide-react'
import { Card } from './hand-tools'

const examples = [
  [
    'Royal flush',
    'As Ks Qs Js Ts',
    5,
    'Ten through ace, all in one suit. This is the highest straight flush.',
  ],
  ['Straight flush', '9d 8d 7d 6d 5d', 5, 'Five consecutive ranks in the same suit.'],
  ['Four of a kind', '7s 7h 7d 7c Ks', 4, 'Four cards of one rank. The fifth card breaks a tie.'],
  [
    'Full house',
    '9c 9d 9h 5s 5d',
    5,
    'Three of one rank and two of another. Compare the three first.',
  ],
  ['Flush', 'Kh 9h 6h 5h 2h', 5, 'Five cards of one suit. Compare the highest cards first.'],
  [
    'Straight',
    '8d 7c 6h 5s 4d',
    5,
    'Five cards in a row. An ace can be low in A, 2, 3, 4, 5 or high after a king.',
  ],
  ['Three of a kind', '4s 4h 4c Qs 8h', 3, 'Three cards of one rank, plus two kickers.'],
  [
    'Two pair',
    'Jd Jc 3s 3h Ad',
    4,
    'Two different pairs. Compare the higher pair, then the lower pair, then the kicker.',
  ],
  [
    'One pair',
    'Ks Kd 9h 6c 3s',
    2,
    'Two cards of one rank. Compare pairs first, then the three kickers in order.',
  ],
  [
    'High card',
    'Ac Js 8h 5d 2s',
    1,
    'No pair or better. Compare the highest cards, then each next card until the tie breaks.',
  ],
]
export function Rankings({ detail = false, current }) {
  const list = useRef(null)
  useEffect(() => {
    if (detail || !current) return
    const el = list.current,
      active = el.querySelector('[aria-current=true]')
    if (!active) return
    // Move only the list or its panel. Keep the betting controls in place.
    const box = active.getBoundingClientRect(),
      panel = el.parentElement
    if (el.scrollWidth > el.clientWidth) {
      el.scrollLeft +=
        box.left + box.width / 2 - el.getBoundingClientRect().left - el.clientWidth / 2
    } else {
      const bounds = panel.getBoundingClientRect()
      if (box.top < bounds.top + 54 || box.bottom > bounds.bottom)
        panel.scrollTop += box.top - bounds.top - bounds.height / 2
    }
  }, [current, detail])
  return (
    <ol ref={list} className={'rankings' + (detail ? ' detailed' : '')}>
      {examples.map(([name, example, count, description]) => (
        <li key={name} aria-current={name === current ? 'true' : undefined}>
          <b>{name}</b>
          <div className="cards">
            {example.split(' ').map((c, i) => (
              <span className={i < count ? 'key-card' : 'kicker-card'} key={c}>
                <Card value={c} />
                <span className="sr-only">{i < count ? 'Highlighted' : 'Kicker'}</span>
              </span>
            ))}
          </div>
          {detail && <p>{description}</p>}
        </li>
      ))}
    </ol>
  )
}

const actions = [
  [
    'Check',
    'Pass without paying. You can only check if you owe nothing. If someone bets later, you get another decision.',
  ],
  [
    'Bet',
    'Put in the first chips on this round. Other players must match your bet, raise or fold to continue.',
  ],
  [
    'Call',
    'Match the current bet. “Call 15” takes 15 more chips from your stack. If you have less, you can call with everything you have.',
  ],
  [
    'Raise',
    'Increase the bet. “Raise to 30” makes your total for this round 30, including chips you already put in.',
  ],
  [
    'Fold',
    'Give up this hand. You keep your remaining chips, but the chips you already bet stay in the pot.',
  ],
  [
    'All in',
    'Commit your entire stack. You stay in the hand and see the remaining cards without paying more.',
  ],
]
const streets = [
  [
    'Pre-flop',
    'You get two private cards. The first player to the left of the big blind acts first.',
  ],
  [
    'Flop',
    'Three shared cards land face up. Make your first five-card hand. The first active player left of the dealer acts first from here on.',
  ],
  ['Turn', 'A fourth shared card is dealt. Check whether your best five have changed.'],
  ['River', 'The fifth and last shared card is dealt. This is your last chance to bet.'],
  [
    'Showdown',
    'Players still in the hand compare their best five cards. Identical best hands split the pot.',
  ],
]
const terms = [
  [
    'Cards and hands',
    [
      [
        'Rank and suit',
        'A card’s rank is its number or face, from two up to ace. The four suits are hearts, diamonds, clubs and spades. No suit outranks another.',
      ],
      [
        'Hole cards',
        'Your two private cards. A pocket pair means both have the same rank. Suited means both have the same suit. Offsuit means different suits.',
      ],
      [
        'Board',
        'The community cards everyone shares. The flop is the first three, the turn is the fourth and the river is the fifth.',
      ],
      [
        'Kicker',
        'A spare card in your best five that can break a tie. With the same two pairs, an ace kicker beats a king kicker.',
      ],
      [
        'Playing the board',
        'All five shared cards make your best hand. Anyone with the same best five shares the pot.',
      ],
      [
        'Set, trips and quads',
        'A set uses a pocket pair and one matching board card. Trips usually means one of your cards matches a pair on the board. Quads means four of a kind.',
      ],
      [
        'Top pair and overpair',
        'Top pair matches the highest board card. An overpair is a pocket pair higher than every board card.',
      ],
      [
        'The nuts',
        'The best possible hand on the current board. A new card can change what the nuts are.',
      ],
      [
        'Draw and outs',
        'A draw needs another card to complete a hand. Outs are the unseen cards you think will put you ahead. With four hearts, nine unseen hearts could complete a flush.',
      ],
      [
        'Straight draws',
        'An open-ended draw like 5, 6, 7, 8 can hit a four or nine. A gutshot like 5, 6, 8, 9 needs a seven.',
      ],
    ],
  ],
  [
    'Around the table',
    [
      [
        'Dealer button (D)',
        'The marker that sets the order of play. It moves clockwise after each hand. The app deals the cards.',
      ],
      [
        'Small blind (SB) and big blind (BB)',
        'Two forced bets that start the pot. At a 5/10 table the small blind pays 5 chips and the big blind pays 10.',
      ],
      [
        'Heads-up',
        'Just two players. The dealer posts the small blind and acts first before the flop, then last after the flop.',
      ],
      [
        'Position',
        'When you act relative to others. Acting last lets you see their moves first. Under the gun is the first seat to act before the flop. The cutoff is the seat before the button.',
      ],
      [
        'Stack, buy-in and rebuy',
        'Your stack is your pile of chips. A buy-in is what you start with. A rebuy adds chips at a regular table. River Club chips have no cash value.',
      ],
      [
        'Street and post-flop',
        'A street is one betting round. Post-flop means any play from the flop onward. A runout is how the remaining board cards come out.',
      ],
      [
        'Net chips and payout',
        'Your payout is the chips you receive from the pot. Your net is what you gained or lost. If you put in 20 and receive 50, your net is +30.',
      ],
      [
        'Tournament and blind levels',
        'Blinds increase on a schedule. Lose all your chips and you’re out. The last player with chips wins. Sitting out still costs blinds.',
      ],
    ],
  ],
  [
    'Bets and strategy',
    [
      [
        'Pot, side pot and split pot',
        'The pot holds the chips being played for. If you go all in for 30 and two others put in 50 each, you can win the main pot of 90. Only the other two compete for the extra 40. Equal hands split the pot they qualify for.',
      ],
      [
        'No-limit and minimum raise',
        'You can bet your whole stack. A full raise must increase the price by at least the last full increase, or the big blind if there hasn’t been a raise. A short all-in can be smaller.',
      ],
      [
        'Limp, re-raise and 3-bet',
        'Limping means calling the big blind before anyone raises. Raising after a raise is a re-raise. The first re-raise is a 3-bet.',
      ],
      ['Check-raise', 'Check first, then raise if another player bets in the same round.'],
      [
        'Bluff and value bet',
        'A bluff tries to make a better hand fold. A value bet tries to get paid by a worse hand. A semi-bluff can also improve on a later card.',
      ],
      [
        'Equity and pot odds',
        'Equity is your estimated share of the pot. Pot odds compare the price of calling with the pot after your call. Calling 10 into 30 costs 10 out of 40, or 25%. With no more bets, that’s the share you need to break even.',
      ],
      [
        'Tight, aggressive and balanced',
        'Tight players enter fewer hands. Aggressive players bet and raise often. Balanced players mix several approaches. A tricky bot may bluff or disguise a strong hand.',
      ],
      [
        'Showdown and muck',
        'At showdown, remaining hands are compared. To muck is to discard without showing. When everyone else folds, the winner can keep their cards private.',
      ],
    ],
  ],
]
function Glossary() {
  const [search, change] = useState('')
  const clean = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const query = clean(search)
  const sections = [
    ['Your moves', actions],
    ['Betting rounds', streets],
    ...terms,
    ['Hand names', examples.map(([name, , , text]) => [name, text])],
  ].map(([title, list]) => [
    title,
    list.filter(([term, text]) => clean(term + ' ' + text).includes(query)),
  ])
  return (
    <>
      <label className="term-search">
        <Search />
        <input
          type="search"
          placeholder="Look up a term, like kicker"
          aria-label="Search poker terms"
          value={search}
          onChange={(e) => change(e.target.value)}
        />
      </label>
      {!sections.some(([, list]) => list.length) && <p>No matching term. Try a shorter word.</p>}
      {sections.map(([title, list]) =>
        list.length ? (
          <section key={title}>
            <h3>{title}</h3>
            {list.map(([term, text]) => (
              <details key={term} open={query ? true : undefined}>
                <summary>{term}</summary>
                <p>{text}</p>
              </details>
            ))}
          </section>
        ) : null,
      )}
    </>
  )
}
export function Rules({ back }) {
  const [tab, choose] = useState('Basics')
  return (
    <div className="rules">
      {back && (
        <button className="text back-practice" onClick={back}>
          <ArrowLeft />
          Back to practice
        </button>
      )}
      <div className="tool-tabs">
        {['Basics', 'Actions', 'Hands', 'Glossary'].map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => choose(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="lesson" key={tab}>
        {tab === 'Basics' && (
          <>
            <h3>How to win</h3>
            <p>
              Win the chips in the middle, called the pot, by making everyone else fold or by having
              the best five cards at the end.
            </p>
            <p>
              You get two private cards. Up to five shared cards appear on the table. Use both, one
              or neither of your private cards to make the best five.
            </p>
            <h3>Your first hand</h3>
            <p>
              Two players put in small starting bets called blinds. Players take turns clockwise.
              Each round ends when everyone still playing has acted and matched the bet or gone all
              in.
            </p>
            <ol className="streets">
              {streets.map(([name, text]) => (
                <li key={name}>
                  <b>{name}</b> {text}
                </li>
              ))}
            </ol>
            <button className="text" onClick={() => choose('Actions')}>
              <BookOpen />
              What can I do on my turn?
            </button>
            <details>
              <summary>Starting a game and taking a break</summary>
              <p>
                Try one beginner bot with no timer, or create a room for 2 to 9 players and share
                its code. Guests only need a name. Sign in first to use the same seat on another
                device.
              </p>
              <p>
                If the clock runs out, you check when possible or fold if you owe chips, then sit
                out. Choose Return to play again. Inactive rooms expire after 24 hours. All chips
                are for practice.
              </p>
            </details>
          </>
        )}
        {tab === 'Actions' && (
          <>
            <h3>When it’s your turn</h3>
            <p>
              If you can check, you can stay in for free. If someone bets, look at the call amount
              to see what it costs to stay in.
            </p>
            <dl>
              {actions.map(([name, text]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
            <div className="worked-bet">
              <b>Call 5 or raise to 30?</b>
              <p>
                You’ve already put in 5 as the small blind. The big blind is 10. Calling costs 5
                more. Raising to 30 costs 25 more.
              </p>
              <p>
                The percentage buttons suggest a size based on the pot. Check the final chip total
                before confirming.
              </p>
            </div>
          </>
        )}
        {tab === 'Hands' && (
          <>
            <h3>Strongest to weakest</h3>
            <p>
              Gold marks the cards that make the hand. The other cards, called kickers, can break a
              tie.
            </p>
            <Rankings detail />
          </>
        )}
        {tab === 'Glossary' && <Glossary />}
      </div>
    </div>
  )
}
