import { useId, useState } from 'react'
import { useDelayed } from '../../lib/useDelayed'
import { SearchBox } from '../ui'
import type { FilterDef, Values } from './filters'

type Props = { def: FilterDef; values: Values; onChange: (changes: Values) => void }

const row = 'flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2 leading-snug hover:bg-wash has-checked:font-semibold'
const MANY = 8

/** The choices of one filter. Used inside the side panel, the dropdown and the drawer. */
export function FilterBody({ def, values, onChange }: Props) {
  const name = useId()
  const [find, setFind] = useState('')

  if (def.kind === 'choice') {
    const chosen = values[def.key] ?? []
    const shown = def.options.filter(({ label }) => label.toLowerCase().includes(find.toLowerCase()))
    const pick = (value: string) => {
      if (!def.multi) return onChange({ [def.key]: [value] })
      onChange({ [def.key]: chosen.includes(value) ? chosen.filter((other) => other !== value) : [...chosen, value] })
    }
    return (
      <div>
        {def.options.length > MANY && (
          <div className="mb-2">
            <SearchBox value={find} onChange={setFind} label={`Find in ${def.label}`} placeholder="Find" />
          </div>
        )}
        <div role={def.multi ? 'group' : 'radiogroup'} aria-label={def.label}>
          {!def.multi && (
            <label className={row}>
              <input type="radio" name={name} className="size-4 accent-brand" checked={!chosen.length} onChange={() => onChange({ [def.key]: [] })} />
              Any
            </label>
          )}
          {shown.map(({ value, label }) => (
            <label key={value} className={row}>
              <input type={def.multi ? 'checkbox' : 'radio'} name={name} className="size-4 shrink-0 accent-brand" checked={chosen.includes(value)} onChange={() => pick(value)} />
              {label}
            </label>
          ))}
          {!shown.length && <p className="px-2 py-3 text-muted">{def.loading ? 'Loading' : find ? 'Nothing matches.' : 'None yet.'}</p>}
        </div>
      </div>
    )
  }

  const [lowKey, highKey] = def.keys
  const low = values[lowKey]?.[0] ?? ''
  const high = values[highKey]?.[0] ?? ''
  const both = (nextLow: string, nextHigh: string) => onChange({ [lowKey]: nextLow ? [nextLow] : [], [highKey]: nextHigh ? [nextHigh] : [] })
  return (
    <div>
      {def.presets && (
        <div role="radiogroup" aria-label={def.label} className="mb-3">
          {[{ label: 'Any', low: '', high: '' }, ...def.presets].map((preset) => (
            <label key={preset.label} className={row}>
              <input type="radio" name={name} className="size-4 accent-brand" checked={preset.low === low && preset.high === high} onChange={() => both(preset.low, preset.high)} />
              {preset.label}
            </label>
          ))}
        </div>
      )}
      <div className={`grid gap-2 px-2 ${def.kind === 'number' ? 'grid-cols-2' : ''}`}>
        <Edge def={def} label="From" value={low} onChange={(value) => both(value, high)} />
        <Edge def={def} label="To" value={high} onChange={(value) => both(low, value)} />
      </div>
    </div>
  )
}

/** One end of a range. */
function Edge({ def, label, value, onChange }: { def: FilterDef; label: string; value: string; onChange: (value: string) => void }) {
  const { text, setText, now } = useDelayed(value, onChange, 600)
  return (
    <label className="block text-[0.85rem] font-medium text-muted">
      {label}
      <input
        type={def.kind}
        min={def.kind === 'number' ? 0 : undefined}
        inputMode={def.kind === 'number' ? 'numeric' : undefined}
        placeholder={def.kind === 'number' ? '₹' : undefined}
        aria-label={`${def.label}, ${label.toLowerCase()}`}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={now}
        onKeyDown={(event) => event.key === 'Enter' && now()}
        className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-[0.95rem] text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
      />
    </label>
  )
}
