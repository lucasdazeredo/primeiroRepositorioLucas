// Campo de endereço com sugestões enquanto a pessoa digita. Escolher uma sugestão preenche
// o campo e avisa a tela, que leva o mapa até o lugar.
import { useEffect, useRef, useState } from 'react'
import { suggestAddresses, type AddressSuggestion, type LatLng } from '../geo'

interface Props {
  id: string
  value: string
  onChange(value: string): void
  onPick(s: AddressSuggestion): void
  // Enter sem sugestão escolhida: busca o que foi digitado.
  onEnter(): void
  onBlur?(): void
  // Centro atual do mapa: as sugestões perto dele aparecem primeiro.
  near(): LatLng
  placeholder?: string
}

const MIN_CHARS = 3
const WAIT_MS = 350

export default function AddressField({ id, value, onChange, onPick, onEnter, onBlur, near, placeholder }: Props) {
  const [items, setItems] = useState<AddressSuggestion[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  // Só busca depois que a pessoa digita: não ao abrir a tela nem ao escolher uma sugestão.
  const typed = useRef(false)
  const nearRef = useRef(near)
  nearRef.current = near

  useEffect(() => {
    if (!typed.current) return
    const q = value.trim()
    if (q.length < MIN_CHARS) {
      setItems([])
      return
    }
    const ctl = new AbortController()
    const timer = window.setTimeout(() => {
      suggestAddresses(q, nearRef.current(), ctl.signal)
        .then((found) => {
          setItems(found)
          setActive(-1)
          setOpen(true)
        })
        // Sem sugestões o campo continua funcionando como texto livre.
        .catch(() => {})
    }, WAIT_MS)
    return () => {
      window.clearTimeout(timer)
      ctl.abort()
    }
  }, [value])

  const pick = (s: AddressSuggestion) => {
    typed.current = false
    setOpen(false)
    setItems([])
    onChange(s.label)
    onPick(s)
  }

  const shown = open && items.length > 0
  return (
    <div className="addr">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={shown}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${id}-opt-${active}` : undefined}
        value={value}
        onChange={(e) => {
          typed.current = true
          onChange(e.target.value)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          onBlur?.()
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && items.length) {
            e.preventDefault()
            setOpen(true)
            setActive((a) => (a + 1) % items.length)
          } else if (e.key === 'ArrowUp' && shown) {
            e.preventDefault()
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1))
          } else if (e.key === 'Escape' && shown) {
            setOpen(false)
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (shown && active >= 0) pick(items[active])
            else {
              setOpen(false)
              onEnter()
            }
          }
        }}
        placeholder={placeholder}
        maxLength={160}
        autoComplete="off"
        required
      />
      {shown && (
        <ul id={`${id}-list`} className="addr-list" role="listbox" aria-label="Sugestões de endereço">
          {items.map((s, i) => (
            <li
              key={s.label}
              id={`${id}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown, e não click, para a escolha acontecer antes de o campo perder o foco.
              onMouseDown={(e) => {
                e.preventDefault()
                pick(s)
              }}
              onMouseEnter={() => setActive(i)}
            >
              <b>{s.title}</b>
              {s.where && <span>{s.where}</span>}
            </li>
          ))}
          <li className="addr-credit" aria-hidden="true">
            Sugestões do OpenStreetMap
          </li>
        </ul>
      )}
    </div>
  )
}
