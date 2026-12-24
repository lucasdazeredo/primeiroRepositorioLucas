import { QUALITY, SCORE_LABELS, scoreLabel, type Feature, type Quality, type Scores } from '../types'

const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

// Nota resumida do local, para os cartões da lista e do mapa.
export function QualityChip({ quality }: { quality: Quality }) {
  return (
    <span className={`q-chip q-${Math.round(quality.overall)}`} title={`Qualidade: ${scoreLabel(quality.overall)}`}>
      {fmt(quality.overall)} · {scoreLabel(quality.overall)}
    </span>
  )
}

// Média de cada item, em barras.
export function QualitySummary({ quality, items = QUALITY }: { quality: Quality; items?: typeof QUALITY }) {
  return (
    <div className="stack-8">
      <p className="q-overall">
        <b className={`q-num q-${Math.round(quality.overall)}`}>{fmt(quality.overall)}</b>
        <span>
          <b>{scoreLabel(quality.overall)}</b>
          <span className="small muted">
            {quality.count === 1 ? '1 avaliação' : `${quality.count} avaliações`} · nota de 1 a 5
          </span>
        </span>
      </p>
      <ul className="q-bars">
        {items.filter((q) => quality.avg[q.key] != null).map((q) => {
          const value = quality.avg[q.key]!
          return (
            <li key={q.key}>
              <span>{q.label}</span>
              <span className="q-bar" aria-hidden="true">
                <i className={`q-${Math.round(value)}`} style={{ width: `${(value / 5) * 100}%` }} />
              </span>
              <b>{scoreLabel(value)}</b>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Escolha da nota de cada item. Tocar de novo na nota marcada tira a nota.
// `items` são os itens que valem para o local (ver `qualityFor`); `has` é o que se sabe que
// existe lá. Item que depende de algo que não se sabe se existe aparece com um aviso.
export function QualityInput({
  value,
  onChange,
  items = QUALITY,
  has,
}: {
  value: Scores
  onChange(next: Scores): void
  items?: typeof QUALITY
  has?: readonly Feature[]
}) {
  return (
    <div className="q-input">
      {items.map((q) => (
        <div key={q.key} role="radiogroup" aria-label={q.label}>
          <p className="label">{q.label}</p>
          <p className="small muted">
            {q.needs && has && !has.includes(q.needs) ? `Só avalie se o local tiver. ${q.hint}` : q.hint}
          </p>
          <div className="q-scale">
            {SCORE_LABELS.map((label, i) => {
              const score = i + 1
              const on = value[q.key] === score
              return (
                <button
                  key={score}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={on ? `q-on q-${score}` : undefined}
                  onClick={() => {
                    const { [q.key]: _, ...rest } = value
                    onChange(on ? rest : { ...rest, [q.key]: score })
                  }}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
