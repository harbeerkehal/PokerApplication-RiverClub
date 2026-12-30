// Shared, public choices. Only the Worker imports the actual decision engine.
export const difficulties = [
  {
    id: 'beginner',
    label: 'Beginner',
    detail: 'Plays by hand strength. Calls often and rarely bluffs.',
  },
  {
    id: 'intermediate',
    label: 'Intermediate',
    detail: 'Estimates winning chances, weighs pot odds and bets strong draws.',
  },
  {
    id: 'expert',
    label: 'Expert',
    detail: 'Reads betting patterns, uses position and adapts bluffs and bet sizes.',
  },
]
export const styles = [
  { id: 'balanced', label: 'Balanced', detail: 'Mixes checks, calls and raises.' },
  { id: 'tight', label: 'Tight', detail: 'Waits for stronger hands and folds more often.' },
  {
    id: 'aggressive',
    label: 'Aggressive',
    detail: 'Raises more often and puts pressure on draws.',
  },
  {
    id: 'tricky',
    label: 'Tricky',
    detail: 'Sometimes traps with strong hands or bluffs with weaker ones.',
  },
]
export const defaultLevel = 'intermediate'
export const levelLabel = (id) => difficulties.find((x) => x.id === id)?.label ?? 'Intermediate'
export const styleLabel = (id) => styles.find((x) => x.id === id)?.label ?? 'Balanced'
