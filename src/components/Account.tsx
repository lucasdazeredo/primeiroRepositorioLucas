import { useCallback, useEffect, useState } from 'react'
import {
  fetchPending,
  login,
  logout,
  photoUrl,
  refreshSession,
  register,
  review,
  useSession,
  type PendingPhoto,
  type PendingPlace,
} from '../api'
import { timeAgo } from '../geo'
import { loadShared, usePlaces, useShared } from '../store'
import { featureLabel, typeLabel } from '../types'
import { Icon, Logo } from './Icons'

// Entrar ou criar conta. Também é usado na tela de adicionar local, para quem ainda não entrou.
export function AuthForm({ intro }: { intro?: string }) {
  const { google } = useSession()
  const [mode, setMode] = useState<'login' | 'register'>('register')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(() =>
    window.location.hash.includes('erro=google') ? 'Não foi possível entrar com o Google. Tente de novo.' : '',
  )
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'register') await register(name, email, password)
      else await login(email, password)
      await loadShared()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <section className="card auth-form">
      {intro && <p className="text">{intro}</p>}
      <div className="seg" role="group" aria-label="Entrar ou criar conta">
        <button type="button" aria-pressed={mode === 'register'} onClick={() => setMode('register')}>
          Criar conta
        </button>
        <button type="button" aria-pressed={mode === 'login'} onClick={() => setMode('login')}>
          Já tenho conta
        </button>
      </div>
      {google && (
        <>
          <a className="btn btn-line big" href="/api/auth/google">
            <GoogleMark /> Continuar com o Google
          </a>
          <p className="auth-or">ou com e-mail e senha</p>
        </>
      )}
      <form className="auth-form" onSubmit={submit}>
        {mode === 'register' && (
          <div className="field">
            <label htmlFor="acc-name" className="label">
              Seu nome
            </label>
            <input
              id="acc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Como você quer aparecer"
              autoComplete="given-name"
              maxLength={40}
              required
            />
          </div>
        )}
        <div className="field">
          <label htmlFor="acc-email" className="label">
            E-mail
          </label>
          <input
            id="acc-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@exemplo.com"
            autoComplete="email"
            maxLength={120}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="acc-pass" className="label">
            Senha {mode === 'register' && <span className="req">pelo menos 8 caracteres</span>}
          </label>
          <input
            id="acc-pass"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            minLength={mode === 'register' ? 8 : undefined}
            maxLength={200}
            required
          />
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary big" disabled={busy}>
          {busy ? 'Aguarde…' : mode === 'register' ? 'Criar conta' : 'Entrar'}
        </button>
        {mode === 'register' && (
          <p className="small muted">
            Seu e-mail é usado só para a sua conta e não aparece para ninguém. Seu nome aparece nos locais que você
            enviar.
          </p>
        )}
      </form>
    </section>
  )
}

const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
)

const STATUS = {
  pending: ['Aguardando aprovação', 'pill-wait'],
  approved: ['No mapa', 'pill-ok'],
  rejected: ['Não aprovado', 'pill-no'],
} as const

export default function Account({ toast }: { toast(msg: string): void }) {
  const { ready, user, rules } = useSession()
  const shared = useShared()
  const mine = shared.places.filter((p) => p.mine)
  const myWaitingPhotos = shared.photos.filter((f) => f.mine && f.status === 'pending').length

  const leave = async () => {
    try {
      await logout()
      await loadShared()
    } catch (e) {
      toast((e as Error).message)
    }
  }

  return (
    <main className="page with-tabs">
      <div className="page-body">
        <header className="stack-8">
          <h1>Conta</h1>
          {!user && <p className="muted">Com uma conta, os locais e as fotos que você envia aparecem para todo mundo.</p>}
        </header>
        {!ready ? (
          <p className="muted">Carregando…</p>
        ) : !user ? (
          <AuthForm />
        ) : (
          <>
            <section className="card">
              <div className="row-between">
                <div>
                  <h2>{user.name}</h2>
                  <p className="muted">{user.email}</p>
                </div>
                <button className="btn btn-line" onClick={leave}>
                  Sair
                </button>
              </div>
              {user.admin && <span className="pill pill-ok">Administrador</span>}
            </section>

            {user.admin && <Queue toast={toast} />}

            <section className="card">
              <h2>Meus envios</h2>
              {mine.length === 0 ? (
                <p className="muted">Você ainda não enviou nenhum local.</p>
              ) : (
                <ul className="mine-list">
                  {mine.map((p) => (
                    <li key={p.id}>
                      <a href={p.status === 'rejected' ? undefined : `#/local/${p.id}`}>
                        <span>{p.name}</span>
                        <span className={`pill ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              {myWaitingPhotos > 0 && (
                <p className="small muted">
                  {myWaitingPhotos === 1 ? '1 foto sua aguarda' : `${myWaitingPhotos} fotos suas aguardam`} aprovação.
                </p>
              )}
              {rules.requireApproval && !user.admin && (
                <p className="small muted">Cada envio passa por uma conferência antes de aparecer para todos.</p>
              )}
              <a className="btn btn-primary" href="#/novo">
                <Icon name="plus" size={18} /> Adicionar local
              </a>
            </section>
          </>
        )}
      </div>
    </main>
  )
}

// Fila de aprovação: locais novos e fotos enviadas para locais que já estão no mapa.
function Queue({ toast }: { toast(msg: string): void }) {
  const places = usePlaces()
  const [items, setItems] = useState<{ places: PendingPlace[]; photos: PendingPhoto[] } | null>(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(() => {
    fetchPending()
      .then(setItems)
      .catch((e) => toast((e as Error).message))
  }, [toast])
  useEffect(load, [load])

  const decide = async (kind: 'place' | 'photo', id: string, action: 'approve' | 'reject') => {
    setBusy(id)
    try {
      await review(kind, id, action)
      toast(action === 'approve' ? 'Aprovado. Já aparece para todos.' : 'Recusado.')
      load()
      loadShared()
      refreshSession()
    } catch (e) {
      toast((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const buttons = (kind: 'place' | 'photo', id: string) => (
    <div className="grid-2">
      <button className="btn btn-danger-line" disabled={busy === id} onClick={() => decide(kind, id, 'reject')}>
        Recusar
      </button>
      <button className="btn btn-dark" disabled={busy === id} onClick={() => decide(kind, id, 'approve')}>
        <Icon name="check" size={18} /> Aprovar
      </button>
    </div>
  )

  const total = items ? items.places.length + items.photos.length : 0
  return (
    <section className="card">
      <h2>
        Aguardando sua aprovação {total > 0 && <span className="group-count">{total}</span>}
      </h2>
      {!items ? (
        <p className="muted">Carregando…</p>
      ) : total === 0 ? (
        <div className="empty">
          <Logo size={32} color="#0b7a48" />
          <p className="muted">Nada para aprovar agora.</p>
        </div>
      ) : (
        <div className="queue">
          {items.places.map((p) => (
            <div key={p.id} className="queue-item">
              <div className="queue-photos">
                {p.photoIds.map((id) => (
                  <img key={id} src={photoUrl(id)} alt={`Foto enviada de ${p.name}`} />
                ))}
              </div>
              <div className="stack-8">
                <span className="badge">{typeLabel(p.type)}</span>
                <h2>{p.name}</h2>
                <p className="text">{p.address}</p>
                {p.features.length > 0 && <p className="muted">{p.features.map(featureLabel).join(' · ')}</p>}
                {p.notes && <p className="text">{p.notes}</p>}
                <p className="small muted">
                  Enviado por {p.author} ({p.authorEmail}) {timeAgo(p.createdAt)} ·{' '}
                  <a href={`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`} target="_blank" rel="noreferrer">
                    ver posição no mapa
                  </a>
                </p>
              </div>
              {buttons('place', p.id)}
            </div>
          ))}
          {items.photos.map((f) => {
            const name = f.placeName ?? places.find((p) => p.id === f.placeId || (p.osmId && `osm-${p.osmId.replace('/', '-')}` === f.placeId))?.name
            return (
              <div key={f.id} className="queue-item">
                <div className="queue-photos">
                  <img src={photoUrl(f.id)} alt="Foto enviada" />
                </div>
                <p className="text">
                  Foto nova para <b>{name ?? 'um local do mapa'}</b>
                </p>
                <p className="small muted">
                  Enviada por {f.author} ({f.authorEmail}) {timeAgo(f.createdAt)}
                </p>
                {buttons('photo', f.id)}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
