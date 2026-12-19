import { FEATURES, type Feature } from '../types'

interface Props {
  active: Feature[]
  onChange(next: Feature[]): void
}

export default function Filters({ active, onChange }: Props) {
  return (
    <div className="chips" role="group" aria-label="Filtros">
      {FEATURES.map((f) => {
        const on = active.includes(f.key)
        return (
          <button
            key={f.key}
            className={`chip${on ? ' chip-on' : ''}`}
            aria-pressed={on}
            onClick={() => onChange(on ? active.filter((k) => k !== f.key) : [...active, f.key])}
          >
            {f.label}
          </button>
        )
      })}
    </div>
  )
}
