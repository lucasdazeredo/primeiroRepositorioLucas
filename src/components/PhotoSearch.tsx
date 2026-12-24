// Busca de fotos do local na internet, dentro da edição de um local no painel.
import { useState } from 'react'
import type { PhotoCredit } from '../api'
import type { LatLng } from '../geo'
import { downloadCommonsPhoto, outsideSearches, searchCommonsPhotos, searchWords, type FoundPhoto } from '../photoSearch'
import { Icon } from './Icons'

interface Props {
  // Nome do local e cidade, de onde sai o texto sugerido para a busca.
  name: string
  city: string
  position: () => LatLng
  // Guarda a foto escolhida no local. Rejeita se não der certo.
  onPick: (photo: string, credit: PhotoCredit) => Promise<void>
  toast: (msg: string) => void
}

export default function PhotoSearch({ name, city, position, onPick, toast }: Props) {
  const words = searchWords(name, city)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [results, setResults] = useState<FoundPhoto[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [failed, setFailed] = useState(false)
  const [adding, setAdding] = useState('')
  const [added, setAdded] = useState<string[]>([])

  const search = async (query: string) => {
    setSearching(true)
    setFailed(false)
    try {
      setResults(await searchCommonsPhotos(query, position()))
    } catch {
      setResults(null)
      setFailed(true)
    }
    setSearching(false)
  }

  const start = () => {
    setOpen(true)
    setText(words)
    search(words)
  }

  const pick = async (photo: FoundPhoto) => {
    setAdding(photo.title)
    try {
      await onPick(await downloadCommonsPhoto(photo), photo.credit)
      setAdded((cur) => [...cur, photo.title])
      toast('Foto adicionada, com o autor e a licença.')
    } catch (e) {
      toast(e instanceof Error && e.message && !/^HTTP|fetch/i.test(e.message) ? e.message : 'Não foi possível trazer essa foto. Tente outra.')
    }
    setAdding('')
  }

  if (!open)
    return (
      <button type="button" className="btn btn-soft" onClick={start}>
        <Icon name="search" size={18} />
        Buscar fotos na internet
      </button>
    )

  return (
    <div className="photo-search">
      <div className="photo-search-head">
        <h3>Buscar fotos na internet</h3>
        <button type="button" className="text-link" onClick={() => setOpen(false)}>
          Fechar
        </button>
      </div>
      <div className="photo-search-bar">
        <input
          type="text"
          enterKeyHint="search"
          aria-label="O que buscar"
          value={text}
          maxLength={120}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault() // não salva o formulário do local
            search(text)
          }}
        />
        <button type="button" className="btn btn-primary" onClick={() => search(text)} disabled={searching}>
          {searching ? 'Buscando…' : 'Buscar'}
        </button>
      </div>

      <p className="small muted">
        <b>Fotos de uso livre</b>, do Wikimedia Commons (o banco de imagens da Wikipédia). Podem ser usadas no app: o autor e a licença
        ficam junto da foto.
      </p>
      {failed && <p className="small photo-search-note">Não foi possível buscar agora. Tente de novo em instantes.</p>}
      {results?.length === 0 && (
        <p className="small photo-search-note">Nenhuma foto de uso livre para essa busca. Tente com menos palavras: só o nome da praça, do parque ou do bairro.</p>
      )}
      {results && results.length > 0 && (
        <ul className="photo-search-grid">
          {results.map((photo) => {
            const done = added.includes(photo.title)
            return (
              <li key={photo.title}>
                <a href={photo.credit.source} target="_blank" rel="noreferrer" title="Ver a foto inteira no Wikimedia Commons">
                  <img src={photo.thumb} alt={photo.title.replace(/^File:|\.\w+$/g, '')} loading="lazy" />
                  {photo.nearby && <span className="photo-search-near">Perto do local</span>}
                </a>
                <span className="photo-search-credit">
                  {photo.credit.author || 'Autor no Commons'}
                  {photo.credit.license && ` · ${photo.credit.license}`}
                </span>
                <button type="button" className="btn btn-soft" disabled={done || adding !== ''} onClick={() => pick(photo)}>
                  {done ? 'Adicionada' : adding === photo.title ? 'Adicionando…' : 'Usar esta foto'}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <p className="small muted">
        <b>Em outros sites</b> (abre em outra aba). As fotos do Google e de outros sites têm dono: só use com autorização de quem
        tirou. Com a foto salva no aparelho, use "Adicionar foto".
      </p>
      <div className="photo-search-links">
        {outsideSearches(text || words, position()).map((s) => (
          <a key={s.label} className="chip" href={s.url} target="_blank" rel="noreferrer">
            {s.label}
          </a>
        ))}
      </div>
    </div>
  )
}
