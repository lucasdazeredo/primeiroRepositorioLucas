import { useCallback, useEffect, useState } from 'react'
import {
  confirmEmail,
  fetchPending,
  forgotPassword,
  login,
  logout,
  photoUrl,
  refreshSession,
  register,
  resendConfirmation,
  resetPassword,
  review,
  useSession,
  type PendingPhoto,
  type PendingPlace,
} from '../api'
import { timeAgo } from '../geo'
import { loadShared, usePlaces, useShared } from '../store'
import { QUALITY, SCORE_LABELS, featureLabel, formatPrice, typeLabel } from '../types'
import { Icon, Logo } from './Icons'

// Entrar ou criar conta. Também é usado na tela de adicionar local, para quem ainda não entrou.
export function AuthForm({ intro }: { intro?: string }) {
  const { google, mail } = useSession()
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('register')
  const [sent, setSent] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(() =>
    window.location.hash.includes('erro=suspensa')
      ? 'Esta conta foi suspensa. Se achar que foi engano, escreva pela página de contato.'
      : window.location.hash.includes('erro=google')
        ? 'Não foi possível entrar com o Google. Tente de novo.'
        : '',
  )
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'forgot') {
        await forgotPassword(email)
        setSent(true)
        setBusy(false)
        return
      }
      if (mode === 'register') await register(name, email, password)
      else await login(email, password)
      await loadShared()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  if (mode === 'forgot')
    return (
      <section className="card auth-form">
        <h2>Esqueci minha senha</h2>
        {sent ? (
          <p className="notice notice-ok" role="status">
            Se existir uma conta com o e-mail {email}, enviamos um link para criar uma senha nova. Ele vale por 1 hora.
            Confira também a pasta de spam.
          </p>
        ) : (
          <form className="auth-form" onSubmit={submit}>
            <p className="text">Informe o e-mail da sua conta. Enviamos um link para você criar uma senha nova.</p>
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
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="btn btn-primary big" disabled={busy}>
              {busy ? 'Aguarde…' : 'Enviar link'}
            </button>
          </form>
        )}
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setMode('login')
            setSent(false)
            setError('')
          }}
        >
          Voltar para entrar
        </button>
      </section>
    )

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
        {mode === 'login' && mail && (
          <button
            type="button"
            className="link-btn"
            onClick={() => {
              setMode('forgot')
              setError('')
            }}
          >
            Esqueci minha senha
          </button>
        )}
        {mode === 'register' && (
          <p className="small muted">
            Seu e-mail é usado só para a sua conta e não aparece para outras pessoas. Seu nome aparece nos locais que
            você enviar. Ao criar a conta, por aqui ou pelo Google, você concorda com os{' '}
            <a className="text-link" href="#/termos">
              Termos de uso
            </a>{' '}
            e com a{' '}
            <a className="text-link" href="#/privacidade">
              Política de privacidade
            </a>
            .
          </p>
        )}
      </form>
    </section>
  )
}

// Aviso para quem ainda não confirmou o e-mail, com o botão de reenviar o link.
export function ConfirmNotice() {
  const { user } = useSession()
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  const [error, setError] = useState('')
  if (!user?.mustConfirm) return null
  const resend = async () => {
    setState('busy')
    setError('')
    try {
      await resendConfirmation()
      setState('sent')
    } catch (e) {
      setError((e as Error).message)
      setState('idle')
    }
  }
  return (
    <section className="card stack-8">
      <h2>Confirme seu e-mail</h2>
      <p className="text">
        Enviamos um link para <b>{user.email}</b>. Abra o e-mail e toque em "Confirmar meu e-mail" para poder enviar
        locais e fotos. Se não achar, confira a pasta de spam.
      </p>
      {state === 'sent' && (
        <p className="notice notice-ok" role="status">
          Link enviado de novo. Ele vale por 3 dias.
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {state !== 'sent' && (
        <button className="btn btn-line" disabled={state === 'busy'} onClick={resend}>
          {state === 'busy' ? 'Enviando…' : 'Enviar o link de novo'}
        </button>
      )}
    </section>
  )
}

// Códigos que chegam pelos links dos e-mails: #/conta?confirmar=... e #/conta?senha=...
function linkParam(name: string) {
  const query = window.location.hash.split('?')[1] ?? ''
  const value = new URLSearchParams(query).get(name) ?? ''
  return /^[0-9a-f]{64}$/.test(value) ? value : ''
}
const clearLink = () => window.history.replaceState(null, '', '#/conta')

// Tela aberta pelo link de "esqueci minha senha".
function NewPassword({ token, onDone }: { token: string; onDone(ok: boolean): void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await resetPassword(token, password)
      await loadShared()
      onDone(true)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }
  return (
    <section className="card auth-form">
      <h2>Criar nova senha</h2>
      <form className="auth-form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="new-pass" className="label">
            Nova senha <span className="req">pelo menos 8 caracteres</span>
          </label>
          <input
            id="new-pass"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            minLength={8}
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
          {busy ? 'Aguarde…' : 'Salvar nova senha'}
        </button>
      </form>
      <button type="button" className="link-btn" onClick={() => onDone(false)}>
        Cancelar
      </button>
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
  const [resetToken, setResetToken] = useState(() => linkParam('senha'))
  const [confirmError, setConfirmError] = useState('')

  // Chegou pelo link de confirmação do e-mail: confirma e limpa o código do endereço.
  useEffect(() => {
    const token = linkParam('confirmar')
    if (!token) return
    clearLink()
    confirmEmail(token)
      .then(() => {
        toast('E-mail confirmado. Você já pode enviar locais e fotos.')
        refreshSession()
      })
      .catch((e) => setConfirmError((e as Error).message))
  }, [toast])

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
        {confirmError && (
          <p className="form-error" role="alert">
            {confirmError}
          </p>
        )}
        {!ready ? (
          <p className="muted">Carregando…</p>
        ) : resetToken ? (
          <NewPassword
            token={resetToken}
            onDone={(ok) => {
              clearLink()
              setResetToken('')
              if (ok) toast('Senha nova salva. Você já está na sua conta.')
            }}
          />
        ) : !user ? (
          <AuthForm />
        ) : (
          <>
            <ConfirmNotice />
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
              {user.admin && (
                <a className="btn btn-dark" href="#/admin">
                  Abrir o painel administrativo
                </a>
              )}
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
  const { mail } = useSession()
  // Local que está sendo recusado, com o motivo que vai no e-mail para quem enviou.
  const [rejecting, setRejecting] = useState<{ id: string; reason: string } | null>(null)

  const load = useCallback(() => {
    fetchPending()
      .then(setItems)
      .catch((e) => toast((e as Error).message))
  }, [toast])
  useEffect(load, [load])

  const decide = async (kind: 'place' | 'photo', id: string, action: 'approve' | 'reject', reason?: string) => {
    setBusy(id)
    try {
      await review(kind, id, action, reason)
      setRejecting(null)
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

  const buttons = (kind: 'place' | 'photo', id: string) =>
    rejecting?.id === id ? (
      <div className="stack-8">
        <label htmlFor={`why-${id}`} className="label">
          Motivo <span className="req">opcional, vai no e-mail para quem enviou</span>
        </label>
        <textarea
          id={`why-${id}`}
          rows={2}
          maxLength={300}
          value={rejecting.reason}
          onChange={(e) => setRejecting({ id, reason: e.target.value })}
          placeholder="Ex.: as fotos não mostram os equipamentos"
        />
        <div className="grid-2">
          <button className="btn btn-line" disabled={busy === id} onClick={() => setRejecting(null)}>
            Voltar
          </button>
          <button className="btn btn-danger-line" disabled={busy === id} onClick={() => decide(kind, id, 'reject', rejecting.reason)}>
            Recusar e avisar
          </button>
        </div>
      </div>
    ) : (
    <div className="grid-2">
      <button
        className="btn btn-danger-line"
        disabled={busy === id}
        onClick={() => (mail && kind === 'place' ? setRejecting({ id, reason: '' }) : decide(kind, id, 'reject'))}
      >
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
          <Logo size={32} />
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
                {(p.priceDay != null || p.priceMonth != null) && (
                  <p className="text">
                    {[p.priceDay != null && `Diária ${formatPrice(p.priceDay)}`, p.priceMonth != null && `Mensalidade ${formatPrice(p.priceMonth)}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {p.scores && (
                  <p className="muted">
                    Qualidade:{' '}
                    {QUALITY.filter((q) => p.scores![q.key] != null)
                      .map((q) => `${q.label.toLowerCase()} ${SCORE_LABELS[p.scores![q.key]! - 1].toLowerCase()}`)
                      .join(' · ')}
                  </p>
                )}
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
