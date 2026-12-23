import { FEATURES, type Feature } from '../types'

interface Props {
  active: Feature[]
  onChange(next: Feature[]): void
  // Esconde as academias pagas.
  freeOnly: boolean
  onFreeOnly(next: boolean): void
}

export default function Filters({ active, onChange, freeOnly, onFreeOnly }: Props) {
  return (
    <div className="chips" role="group" aria-label="Filtros">
      <button className={`chip${freeOnly ? ' chip-on' : ''}`} aria-pressed={freeOnly} onClick={() => onFreeOnly(!freeOnly)}>
        Só gratuitos
      </button>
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
