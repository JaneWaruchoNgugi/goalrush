import { BettingPanel } from './BettingPanel'

/** The two independent betting panels. */
export function GameControls() {
  return (
    <div className="controls">
      <BettingPanel slot={0} accent="green" />
      <BettingPanel slot={1} accent="purple" />
    </div>
  )
}
