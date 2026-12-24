// Servidor do Onde Tem Barra: contas, locais e fotos compartilhados entre todos os aparelhos.
// Roda no mesmo Worker do Cloudflare que entrega o site; os dados ficam no banco D1 (DB).
// Tudo o que não começa com /api/ é o site, entregue pelos arquivos estáticos.
import { FEATURES, MAX_PRICE_CENTS, PLACE_TYPES, QUALITY, isPaid, qualityFor, type Feature, type PlaceType, type Scores } from '../src/types'
import {
  adminMessageMail,
  adminPendingMail,
  confirmEmailMail,
  contactEmail,
  mailOn,
  placeApprovedMail,
  placeRejectedMail,
  resetPasswordMail,
  sendMail,
  type MailEnv,
} from './mail'
import { RULES, type Rules } from './rules'

interface Env extends MailEnv {
  DB: D1Database
  ASSETS: Fetcher
  // Login com Google: só fica ligado quando os dois segredos existem no Worker.
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
}

interface User {
  id: string
  name: string
  email: string
  admin: boolean
  // O e-mail foi confirmado pelo link enviado a ele (ou pelo Google).
  verified: boolean
}

// As tabelas são criadas no primeiro acesso, para a publicação não depender de nenhum
// comando além do deploy. Mudanças futuras entram como novas linhas aqui (ALTER TABLE etc.).
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    pass_hash TEXT, pass_salt TEXT, google_sub TEXT UNIQUE,
    is_admin INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS places (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL,
    city TEXT, neighborhood TEXT, state TEXT, type TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL,
    features TEXT NOT NULL, notes TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS places_status ON places (status)`,
  `CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY, place_id TEXT NOT NULL, user_id TEXT NOT NULL, status TEXT NOT NULL,
    created_at INTEGER NOT NULL, data BLOB NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS photos_place ON photos (place_id)`,
  `CREATE INDEX IF NOT EXISTS photos_status ON photos (status)`,
  `CREATE TABLE IF NOT EXISTS throttle (key TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS throttle_key ON throttle (key, at)`,
  // Links enviados por e-mail: confirmar o e-mail ('verify') e criar nova senha ('reset').
  `CREATE TABLE IF NOT EXISTS email_tokens (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS email_tokens_user ON email_tokens (user_id, kind)`,
  // Qualidade: uma avaliação por pessoa e por local, com nota de 1 a 5 em cada item (ou vazio).
  // O local pode ser um enviado por alguém (c-...) ou um da lista que vem com o app (osm-...).
  `CREATE TABLE IF NOT EXISTS ratings (
    place_id TEXT NOT NULL, user_id TEXT NOT NULL,
    equipamentos INTEGER, conservacao INTEGER, limpeza INTEGER, seguranca INTEGER,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (place_id, user_id))`,
]

// Colunas acrescentadas depois da primeira versão. O banco não tem "ADD COLUMN IF NOT EXISTS",
// então cada uma roda sozinha e o erro de coluna repetida é ignorado.
const COLUMNS = [
  // Quem entrou com o Google já tem o e-mail confirmado por ele.
  [`ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0`, `UPDATE users SET email_verified = 1 WHERE google_sub IS NOT NULL`],
  // Valores da academia paga, em centavos. Vazios nos locais que já existiam.
  [`ALTER TABLE places ADD COLUMN price_day INTEGER`],
  [`ALTER TABLE places ADD COLUMN price_month INTEGER`],
  // Conta suspensa pelo administrador: não entra e as sessões abertas deixam de valer.
  [`ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0`],
  // Todos os tipos do local, em JSON, quando ele tem mais de um. Vazio nos locais antigos: vale a coluna type.
  [`ALTER TABLE places ADD COLUMN types TEXT`],
  // Notas dos banheiros, só nos locais que têm banheiro.
  [`ALTER TABLE ratings ADD COLUMN banheiro_limpeza INTEGER`],
  [`ALTER TABLE ratings ADD COLUMN banheiro_conservacao INTEGER`],
  // Autor, licença e página de origem de uma foto que veio do Wikimedia Commons, em JSON.
  // Vazio nas fotos enviadas por quem tirou.
  [`ALTER TABLE photos ADD COLUMN credit TEXT`],
]

async function migrate(db: D1Database) {
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)))
  for (const [alter, ...after] of COLUMNS) {
    try {
      await db.prepare(alter).run()
    } catch (e) {
      if (/duplicate column/i.test(String((e as Error)?.message ?? e))) continue
      throw e
    }
    for (const sql of after) await db.prepare(sql).run()
  }
}

let schemaReady: Promise<unknown> | undefined
const ensureSchema = (db: D1Database) =>
  (schemaReady ??= migrate(db).catch((e) => {
    schemaReady = undefined
    throw e
  }))

const SESSION_COOKIE = 'otb_session'
const OAUTH_COOKIE = 'otb_oauth'
const SESSION_DAYS = 60
const DAY = 86_400_000
const HOUR = 3_600_000
const VERIFY_HOURS = 72
const RESET_HOURS = 1

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
const fail = (status: number, message: string): never => {
  throw new HttpError(status, message)
}

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  })

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer)
const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))

async function hashPassword(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  // 100 mil rodadas é o máximo que o Cloudflare Workers aceita.
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100_000 },
    key,
    256,
  )
  return hex(bits)
}

// Compara sem revelar, pelo tempo de resposta, em que ponto os textos diferem.
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

const cookieOf = (req: Request, name: string) =>
  (req.headers.get('Cookie') ?? '')
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(name + '='))
    ?.slice(name.length + 1)

const cookie = (name: string, value: string, maxAgeSeconds: number, path = '/') =>
  `${name}=${value}; Path=${path}; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`

async function currentUser(req: Request, env: Env): Promise<User | null> {
  const token = cookieOf(req, SESSION_COOKIE)
  if (!token) return null
  const row = await env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.is_admin, u.email_verified FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.blocked = 0`,
  )
    .bind(await sha256(token), Date.now())
    .first<{ id: string; name: string; email: string; is_admin: number; email_verified: number }>()
  return row
    ? { id: row.id, name: row.name, email: row.email, admin: row.is_admin === 1, verified: row.email_verified === 1 }
    : null
}

async function startSession(env: Env, userId: string) {
  const token = randomHex(32)
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), userId, Date.now() + SESSION_DAYS * DAY)
    .run()
  return cookie(SESSION_COOKIE, token, SESSION_DAYS * 86_400)
}

// Limite de tentativas: no máximo `max` usos da mesma chave dentro da janela.
async function allow(env: Env, key: string, windowMs: number, max: number) {
  const now = Date.now()
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM throttle WHERE key = ? AND at > ?')
    .bind(key, now - windowMs)
    .first<{ n: number }>()
  if ((used?.n ?? 0) >= max) return false
  await env.DB.batch([
    env.DB.prepare('INSERT INTO throttle (key, at) VALUES (?, ?)').bind(key, now),
    env.DB.prepare('DELETE FROM throttle WHERE at < ?').bind(now - 2 * DAY),
  ])
  return true
}

const ipKey = (req: Request) => sha256(req.headers.get('CF-Connecting-IP') ?? 'sem-ip')

async function body(req: Request): Promise<Record<string, unknown>> {
  if (!(req.headers.get('Content-Type') ?? '').includes('application/json')) fail(415, 'Formato não aceito.')
  const data = await req.json().catch(() => null)
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'Pedido inválido.')
  return data as Record<string, unknown>
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const optional = (v: unknown, max: number) => text(v, max) || null

const publicUser = (u: User) => ({ id: u.id, name: u.name, email: u.email, admin: u.admin, verified: u.verified })
const rules: Rules = {
  requirePhoto: RULES.requirePhoto,
  requireApproval: RULES.requireApproval,
  maxPhotosPerUpload: RULES.maxPhotosPerUpload,
}

// ---------- E-mails ----------

// Cria um link de uso único e devolve o código que vai no e-mail. No banco fica só o
// resumo (hash) dele, e um link novo cancela os anteriores do mesmo tipo.
async function emailToken(env: Env, userId: string, kind: 'verify' | 'reset', hours: number) {
  const token = randomHex(32)
  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM email_tokens WHERE (user_id = ? AND kind = ?) OR expires_at < ?').bind(userId, kind, now),
    env.DB.prepare('INSERT INTO email_tokens (token_hash, user_id, kind, expires_at) VALUES (?, ?, ?, ?)').bind(
      await sha256(token),
      userId,
      kind,
      now + hours * HOUR,
    ),
  ])
  return token
}

// Confere o código de um link e o invalida. Devolve de quem ele é.
async function useEmailToken(env: Env, token: string, kind: 'verify' | 'reset') {
  if (!/^[0-9a-f]{64}$/.test(token)) return null
  const row = await env.DB.prepare('DELETE FROM email_tokens WHERE token_hash = ? AND kind = ? AND expires_at > ? RETURNING user_id')
    .bind(await sha256(token), kind, Date.now())
    .first<{ user_id: string }>()
  return row?.user_id ?? null
}

async function sendConfirmation(env: Env, url: URL, user: { id: string; name: string; email: string }) {
  const token = await emailToken(env, user.id, 'verify', VERIFY_HOURS)
  return sendMail(env, user.email, confirmEmailMail(user.name, `${url.origin}/#/conta?confirmar=${token}`))
}

// Avisa os administradores, por e-mail, de algo que espera por eles.
async function adminEmails(env: Env) {
  const rows = await env.DB.prepare('SELECT email FROM users WHERE is_admin = 1').all<{ email: string }>()
  return rows.results.map((r) => r.email)
}

// Aviso de envios aguardando aprovação. Sai na hora quando a fila estava vazia; com a fila
// já ocupada, no máximo um por hora, para não gastar a cota diária de e-mails.
async function notifyPending(env: Env, url: URL) {
  if (!mailOn(env)) return
  const count = await pendingCount(env)
  if (count === 0) return
  const free = count === 1 ? await allow(env, 'mail:pending:first', HOUR, 6) : await allow(env, 'mail:pending', HOUR, 1)
  // O aviso de fila vazia também conta para o limite de um por hora dos avisos seguintes.
  if (free && count === 1) await allow(env, 'mail:pending', HOUR, 1)
  if (free) await sendMail(env, await adminEmails(env), adminPendingMail(count, `${url.origin}/#/conta`))
}

// Mensagem da página de contato: vai por e-mail para o endereço de contato do projeto,
// e a resposta a esse e-mail vai direto para quem escreveu. Não precisa de conta.
async function contact(req: Request, env: Env) {
  if (!mailOn(env)) fail(503, 'O envio de mensagens ainda não está ligado.')
  const data = await body(req)
  const name = text(data.name, 60)
  const email = text(data.email, 120).toLowerCase()
  const message = text(data.message, 2000)
  if (name.length < 2) fail(400, 'Diga seu nome.')
  if (!EMAIL.test(email)) fail(400, 'Confira o e-mail.')
  if (message.length < 10) fail(400, 'Escreva a mensagem.')
  if (!(await allow(env, `contact:${await ipKey(req)}`, DAY, 5))) fail(429, 'Muitas mensagens hoje. Tente amanhã.')
  if (!(await allow(env, 'contact:all', DAY, 40))) fail(429, 'Recebemos muitas mensagens hoje. Tente amanhã.')
  if (!(await sendMail(env, contactEmail(env), adminMessageMail({ name, email }, message), email)))
    fail(502, 'Não foi possível enviar a mensagem agora. Tente de novo em instantes.')
  return json({ ok: true })
}

// Enviar para o mapa exige e-mail confirmado, quando o app envia e-mails.
const needsConfirmation = (env: Env, user: User) => RULES.requireVerifiedEmail && mailOn(env) && !user.verified && !user.admin

// ---------- Contas ----------

async function register(req: Request, env: Env, url: URL, ctx: ExecutionContext) {
  const data = await body(req)
  const name = text(data.name, 40)
  const email = text(data.email, 120).toLowerCase()
  const password = typeof data.password === 'string' ? data.password : ''
  if (name.length < 2) fail(400, 'Diga como você quer ser chamado.')
  if (!EMAIL.test(email)) fail(400, 'Confira o e-mail.')
  if (password.length < 8 || password.length > 200) fail(400, 'A senha precisa ter pelo menos 8 caracteres.')
  if (!(await allow(env, `reg:${await ipKey(req)}`, DAY, 5)))
    fail(429, 'Muitas contas criadas a partir desta conexão hoje. Tente amanhã.')

  const existing = await env.DB.prepare('SELECT pass_hash FROM users WHERE email = ?').bind(email).first<{ pass_hash: string | null }>()
  if (existing)
    fail(409, existing.pass_hash ? 'Já existe uma conta com este e-mail. Use "Entrar".' : 'Esta conta entra com o Google.')

  const id = randomHex(8)
  const salt = randomHex(16)
  // A primeira conta criada é a do administrador, que aprova os envios.
  await env.DB.prepare(
    `INSERT INTO users (id, email, name, pass_hash, pass_salt, is_admin, created_at)
     SELECT ?, ?, ?, ?, ?, NOT EXISTS (SELECT 1 FROM users), ?`,
  )
    .bind(id, email, name, await hashPassword(password, salt), salt, Date.now())
    .run()
  const user = await env.DB.prepare('SELECT is_admin FROM users WHERE id = ?').bind(id).first<{ is_admin: number }>()
  if (mailOn(env)) ctx.waitUntil(sendConfirmation(env, url, { id, name, email }))
  return json({ user: { id, name, email, admin: user?.is_admin === 1, verified: false } }, 201, {
    'Set-Cookie': await startSession(env, id),
  })
}

const SUSPENDED = 'Esta conta foi suspensa. Se achar que foi engano, escreva pela página de contato.'

async function login(req: Request, env: Env) {
  const data = await body(req)
  const email = text(data.email, 120).toLowerCase()
  const password = typeof data.password === 'string' ? data.password : ''
  if (!(await allow(env, `login:${await ipKey(req)}:${email}`, 15 * 60_000, 10)))
    fail(429, 'Muitas tentativas. Espere alguns minutos e tente de novo.')
  const row = await env.DB.prepare('SELECT id, name, email, pass_hash, pass_salt, is_admin, email_verified, blocked FROM users WHERE email = ?')
    .bind(email)
    .first<{ id: string; name: string; email: string; pass_hash: string | null; pass_salt: string | null; is_admin: number; email_verified: number; blocked: number }>()
  if (row && !row.pass_hash) fail(401, 'Esta conta entra com o Google.')
  // Calcula a senha mesmo quando a conta não existe, para a resposta demorar o mesmo.
  const given = await hashPassword(password, row?.pass_salt ?? 'sem-conta')
  if (!row || !row.pass_hash || !sameText(given, row.pass_hash)) return fail(401, 'E-mail ou senha incorretos.')
  if (row.blocked === 1) fail(403, SUSPENDED)
  return json(
    { user: { id: row.id, name: row.name, email: row.email, admin: row.is_admin === 1, verified: row.email_verified === 1 } },
    200,
    { 'Set-Cookie': await startSession(env, row.id) },
  )
}

async function logout(req: Request, env: Env) {
  const token = cookieOf(req, SESSION_COOKIE)
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run()
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) })
}

// Confirma o e-mail pelo link enviado a ele.
async function verifyEmail(req: Request, env: Env) {
  const data = await body(req)
  const userId = await useEmailToken(env, text(data.token, 64), 'verify')
  if (!userId) return fail(400, 'Este link não vale mais. Peça um novo na aba Conta.')
  await env.DB.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').bind(userId).run()
  return json({ ok: true })
}

async function resendConfirmation(env: Env, url: URL, user: User) {
  if (!mailOn(env)) fail(503, 'O envio de e-mails ainda não está ligado.')
  if (user.verified) return json({ ok: true })
  if (!(await allow(env, `mail:verify:${user.id}`, HOUR, 3))) fail(429, 'Já enviamos o link há pouco. Confira a caixa de entrada e o spam.')
  if (!(await sendConfirmation(env, url, user))) fail(502, 'Não foi possível enviar o e-mail agora. Tente de novo em instantes.')
  return json({ ok: true })
}

// "Esqueci minha senha": a resposta é a mesma exista a conta ou não, para ninguém
// descobrir por aqui quais e-mails têm conta.
async function forgotPassword(req: Request, env: Env, url: URL, ctx: ExecutionContext) {
  if (!mailOn(env)) fail(503, 'O envio de e-mails ainda não está ligado.')
  const data = await body(req)
  const email = text(data.email, 120).toLowerCase()
  if (!EMAIL.test(email)) fail(400, 'Confira o e-mail.')
  if (!(await allow(env, `forgot:${await ipKey(req)}`, HOUR, 5))) fail(429, 'Muitos pedidos. Espere um pouco e tente de novo.')
  ctx.waitUntil(
    (async () => {
      const user = await env.DB.prepare('SELECT id, name FROM users WHERE email = ?').bind(email).first<{ id: string; name: string }>()
      if (!user || !(await allow(env, `mail:reset:${user.id}`, HOUR, 3))) return
      const token = await emailToken(env, user.id, 'reset', RESET_HOURS)
      await sendMail(env, email, resetPasswordMail(user.name, `${url.origin}/#/conta?senha=${token}`))
    })(),
  )
  return json({ ok: true })
}

async function resetPassword(req: Request, env: Env) {
  const data = await body(req)
  const password = typeof data.password === 'string' ? data.password : ''
  if (password.length < 8 || password.length > 200) fail(400, 'A senha precisa ter pelo menos 8 caracteres.')
  if (!(await allow(env, `reset:${await ipKey(req)}`, HOUR, 10))) fail(429, 'Muitas tentativas. Espere um pouco e tente de novo.')
  const userId = await useEmailToken(env, text(data.token, 64), 'reset')
  if (!userId) return fail(400, 'Este link não vale mais. Peça um novo em "Esqueci minha senha".')
  const salt = randomHex(16)
  await env.DB.batch([
    // Quem abriu o link recebeu o e-mail, então o e-mail também fica confirmado.
    env.DB.prepare('UPDATE users SET pass_hash = ?, pass_salt = ?, email_verified = 1 WHERE id = ?').bind(await hashPassword(password, salt), salt, userId),
    // A senha nova encerra as sessões abertas em outros aparelhos e cancela outros links.
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM email_tokens WHERE user_id = ?').bind(userId),
  ])
  const row = await env.DB.prepare('SELECT id, name, email, is_admin, blocked FROM users WHERE id = ?')
    .bind(userId)
    .first<{ id: string; name: string; email: string; is_admin: number; blocked: number }>()
  if (!row) return fail(400, 'Conta não encontrada.')
  if (row.blocked === 1) fail(403, SUSPENDED)
  return json(
    { user: { id: row.id, name: row.name, email: row.email, admin: row.is_admin === 1, verified: true } },
    200,
    { 'Set-Cookie': await startSession(env, row.id) },
  )
}

const googleOn = (env: Env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
const googleRedirect = (url: URL) => `${url.origin}/api/auth/google/callback`
const backToApp = (url: URL, problem?: string, setCookie?: string[]) => {
  const headers = new Headers({ Location: `${url.origin}/#/conta${problem ? `?erro=${problem}` : ''}` })
  for (const c of setCookie ?? []) headers.append('Set-Cookie', c)
  return new Response(null, { status: 302, headers })
}

function googleStart(url: URL, env: Env) {
  if (!googleOn(env)) return backToApp(url, 'google')
  const state = randomHex(16)
  const to = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  to.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: googleRedirect(url),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  }).toString()
  return new Response(null, {
    status: 302,
    headers: { Location: to.toString(), 'Set-Cookie': cookie(OAUTH_COOKIE, state, 600, '/api/auth') },
  })
}

async function googleCallback(req: Request, url: URL, env: Env) {
  const clear = cookie(OAUTH_COOKIE, '', 0, '/api/auth')
  const state = url.searchParams.get('state')
  const code = url.searchParams.get('code')
  if (!googleOn(env) || !code || !state || state !== cookieOf(req, OAUTH_COOKIE)) return backToApp(url, 'google', [clear])

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: googleRedirect(url),
      grant_type: 'authorization_code',
    }),
  })
  if (!res.ok) return backToApp(url, 'google', [clear])
  // O id_token chega direto do Google por conexão segura, então o conteúdo dele é confiável.
  const { id_token } = (await res.json()) as { id_token?: string }
  let claims: { sub?: string; email?: string; email_verified?: boolean; name?: string; given_name?: string }
  try {
    const part = id_token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0))))
  } catch {
    return backToApp(url, 'google', [clear])
  }
  if (!claims.sub || !claims.email || claims.email_verified !== true) return backToApp(url, 'google', [clear])

  const email = claims.email.toLowerCase()
  const name = text(claims.given_name ?? claims.name ?? email.split('@')[0], 40) || 'Atleta'
  let user = await env.DB.prepare('SELECT id, blocked FROM users WHERE google_sub = ?').bind(claims.sub).first<{ id: string; blocked?: number }>()
  if (!user) {
    const byEmail = await env.DB.prepare('SELECT id, blocked FROM users WHERE email = ?').bind(email).first<{ id: string; blocked: number }>()
    if (byEmail?.blocked === 1) return backToApp(url, 'suspensa', [clear])
    if (byEmail) {
      // O Google confirmou que o e-mail é desta pessoa. A senha antiga deixa de valer,
      // porque a conta com senha pode ter sido criada por outra pessoa com este e-mail.
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET google_sub = ?, pass_hash = NULL, pass_salt = NULL, email_verified = 1 WHERE id = ?').bind(claims.sub, byEmail.id),
        env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(byEmail.id),
      ])
      user = byEmail
    } else {
      const id = randomHex(8)
      await env.DB.prepare(
        `INSERT INTO users (id, email, name, google_sub, email_verified, is_admin, created_at)
         SELECT ?, ?, ?, ?, 1, NOT EXISTS (SELECT 1 FROM users), ?`,
      )
        .bind(id, email, name, claims.sub, Date.now())
        .run()
      user = { id }
    }
  }
  if (user.blocked === 1) return backToApp(url, 'suspensa', [clear])
  return backToApp(url, undefined, [clear, await startSession(env, user.id)])
}

// ---------- Locais e fotos ----------

const FEATURE_KEYS = new Set<string>(FEATURES.map((f) => f.key))
// Local da lista que vem com o app (ou importado do OpenStreetMap): a foto fica ligada ao código dele.
const OSM_PLACE_ID = /^osm-(node|way|relation)-\d{1,20}$/
const JPEG_PREFIX = 'data:image/jpeg;base64,'

function decodePhotos(value: unknown): Uint8Array[] {
  if (value == null) return []
  if (!Array.isArray(value)) fail(400, 'Fotos inválidas.')
  const list = value as unknown[]
  if (list.length > RULES.maxPhotosPerUpload) fail(400, `Envie no máximo ${RULES.maxPhotosPerUpload} fotos por vez.`)
  return list.map((item) => {
    if (typeof item !== 'string' || !item.startsWith(JPEG_PREFIX)) return fail(400, 'Foto em formato não aceito.')
    let bytes: Uint8Array
    try {
      bytes = Uint8Array.from(atob(item.slice(JPEG_PREFIX.length)), (c) => c.charCodeAt(0))
    } catch {
      return fail(400, 'Foto em formato não aceito.')
    }
    if (bytes.length > RULES.maxPhotoBytes) fail(413, 'Uma das fotos é grande demais.')
    if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) fail(400, 'Foto em formato não aceito.')
    return bytes
  })
}

async function checkDaily(env: Env, user: User, table: 'places' | 'photos', adding: number) {
  if (user.admin) return
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ? AND created_at > ?`)
    .bind(user.id, Date.now() - DAY)
    .first<{ n: number }>()
  const max = table === 'places' ? RULES.placesPerDay : RULES.photosPerDay
  if ((row?.n ?? 0) + adding > max) fail(429, 'Você chegou ao limite de envios de hoje. Volte amanhã.')
}

const newStatus = (user: User) => (RULES.requireApproval && !user.admin ? 'pending' : 'approved')

const insertPhoto = (env: Env, placeId: string, user: User, status: string, at: number, bytes: Uint8Array, credit: string | null = null) =>
  env.DB.prepare('INSERT INTO photos (id, place_id, user_id, status, created_at, data, credit) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(
    'f-' + randomHex(8),
    placeId,
    user.id,
    status,
    at,
    bytes.buffer as ArrayBuffer,
    credit,
  )

// Crédito de uma foto de licença livre buscada na internet. Só é aceita a página da foto no
// Wikimedia Commons como origem, e só endereços https viram link.
const COMMONS_FILE_PAGE = /^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^\s"<>]{1,300}$/

function readCredit(value: unknown): string | null {
  if (value == null) return null
  if (typeof value !== 'object' || Array.isArray(value)) return fail(400, 'Crédito da foto inválido.')
  const v = value as Record<string, unknown>
  const source = text(v.source, 400)
  if (!COMMONS_FILE_PAGE.test(source)) return fail(400, 'Crédito da foto inválido.')
  const licenseUrl = text(v.licenseUrl, 200)
  return JSON.stringify({
    author: text(v.author, 80),
    license: text(v.license, 40),
    licenseUrl: /^https:\/\/[^\s"<>]+$/.test(licenseUrl) ? licenseUrl : '',
    source,
  })
}

function creditOut(value: unknown) {
  if (typeof value !== 'string' || !value) return null
  try {
    return { credit: JSON.parse(value) as unknown }
  } catch {
    return null
  }
}

interface PlaceRow {
  id: string
  user_id: string
  name: string
  address: string
  city: string | null
  neighborhood: string | null
  state: string | null
  type: string
  types: string | null
  lat: number
  lng: number
  features: string
  notes: string
  price_day: number | null
  price_month: number | null
  status: string
  created_at: number
  author: string
  author_email?: string
}

const placeOut = (r: PlaceRow, me: User | null) => ({
  id: r.id,
  name: r.name,
  address: r.address,
  city: r.city,
  neighborhood: r.neighborhood,
  state: r.state,
  type: r.type,
  types: r.types ? (JSON.parse(r.types) as string[]) : [r.type],
  lat: r.lat,
  lng: r.lng,
  features: JSON.parse(r.features) as string[],
  notes: r.notes,
  priceDay: r.price_day,
  priceMonth: r.price_month,
  status: r.status,
  createdAt: r.created_at,
  author: r.author,
  mine: me?.id === r.user_id,
})

// ---------- Qualidade ----------

const QUALITY_KEYS = QUALITY.map((q) => q.key)
const QUALITY_COLUMNS = QUALITY_KEYS.join(', ')

// Notas de 1 a 5; item sem nota (ou com valor inválido) fica de fora. Com `features`, ficam
// de fora também os itens que não valem para o local (banheiros onde não há banheiro).
function readScores(value: unknown, features?: readonly Feature[]): Scores {
  const out: Scores = {}
  if (!value || typeof value !== 'object') return out
  for (const { key } of features ? qualityFor(features) : QUALITY) {
    const n = (value as Record<string, unknown>)[key]
    if (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5) out[key] = n
  }
  return out
}

const scoresOf = (row: Record<string, unknown>): Scores => {
  const out: Scores = {}
  for (const key of QUALITY_KEYS) if (typeof row[key] === 'number') out[key] = row[key] as number
  return out
}

// Grava (ou troca) a avaliação de uma pessoa para um local.
const saveRating = (env: Env, placeId: string, userId: string, scores: Scores, at: number) =>
  env.DB.prepare(
    `INSERT INTO ratings (place_id, user_id, ${QUALITY_COLUMNS}, created_at, updated_at) VALUES (?, ?, ${QUALITY_KEYS.map(() => '?').join(', ')}, ?, ?)
     ON CONFLICT (place_id, user_id) DO UPDATE SET
       ${QUALITY_KEYS.map((k) => `${k} = excluded.${k}`).join(', ')}, updated_at = excluded.updated_at`,
  ).bind(placeId, userId, ...QUALITY_KEYS.map((k) => scores[k] ?? null), at, at)

async function ratePlace(req: Request, env: Env, user: User) {
  if (needsConfirmation(env, user)) fail(403, CONFIRM_FIRST)
  const data = await body(req)
  const placeId = text(data.placeId, 60)
  // Nos locais da lista que vem com o app não se sabe o que existe lá: vale qualquer item.
  let features: Feature[] | undefined
  if (!OSM_PLACE_ID.test(placeId)) {
    const place = await env.DB.prepare('SELECT user_id, status, features FROM places WHERE id = ?')
      .bind(placeId)
      .first<{ user_id: string; status: string; features: string }>()
    if (!place || place.status === 'rejected' || (place.status === 'pending' && place.user_id !== user.id && !user.admin))
      return fail(404, 'Local não encontrado.')
    features = JSON.parse(place.features) as Feature[]
  }
  const scores = readScores(data.scores, features)
  // Sem nenhuma nota, a avaliação da pessoa é retirada.
  if (Object.keys(scores).length === 0) {
    await env.DB.prepare('DELETE FROM ratings WHERE place_id = ? AND user_id = ?').bind(placeId, user.id).run()
    return json({ ok: true })
  }
  if (!user.admin && !(await allow(env, `rate:${user.id}`, DAY, RULES.ratingsPerDay))) fail(429, 'Você chegou ao limite de avaliações de hoje. Volte amanhã.')
  await saveRating(env, placeId, user.id, scores, Date.now()).run()
  return json({ ok: true })
}

const round1 = (n: number) => Math.round(n * 10) / 10

async function listPlaces(env: Env, me: User | null) {
  const mine = me?.id ?? ''
  const [places, photos, ratings, myRatings] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT p.*, u.name AS author FROM places p JOIN users u ON u.id = p.user_id
       WHERE p.status = 'approved' OR p.user_id = ? ORDER BY p.created_at DESC`,
    ).bind(mine),
    env.DB.prepare(
      `SELECT id, place_id, user_id, status, credit FROM photos
       WHERE status = 'approved' OR user_id = ? ORDER BY created_at`,
    ).bind(mine),
    // Avaliações de locais que ainda esperam aprovação (ou foram recusados) só quem enviou vê.
    env.DB.prepare(
      `SELECT r.place_id, COUNT(*) AS n, ${QUALITY_KEYS.map((k) => `AVG(r.${k}) AS ${k}`).join(', ')}
       FROM ratings r LEFT JOIN places p ON p.id = r.place_id
       WHERE p.id IS NULL OR p.status = 'approved' OR p.user_id = ? GROUP BY r.place_id`,
    ).bind(mine),
    env.DB.prepare(`SELECT place_id, ${QUALITY_COLUMNS} FROM ratings WHERE user_id = ?`).bind(mine),
  ])
  const mineBy = new Map(myRatings.results.map((r) => [r.place_id as string, scoresOf(r)]))
  return json({
    places: (places.results as unknown as PlaceRow[]).map((r) => placeOut(r, me)),
    photos: photos.results.map((r) => ({ id: r.id, placeId: r.place_id, status: r.status, mine: r.user_id === mine, ...creditOut(r.credit) })),
    ratings: ratings.results.map((r) => {
      const avg = scoresOf(r)
      const values = Object.values(avg)
      for (const key of QUALITY_KEYS) if (avg[key] != null) avg[key] = round1(avg[key])
      return {
        placeId: r.place_id,
        count: r.n,
        overall: round1(values.reduce((a, b) => a + b, 0) / values.length),
        avg,
        ...(mineBy.has(r.place_id as string) ? { mine: mineBy.get(r.place_id as string) } : null),
      }
    }),
  })
}

// Valor em centavos, opcional. Vazio (ou zero) fica sem valor.
function price(value: unknown, what: string): number | null {
  if (value == null || value === '' || value === 0) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_PRICE_CENTS) return fail(400, `Confira o valor ${what}.`)
  return value
}

const CONFIRM_FIRST = 'Confirme seu e-mail para enviar. O link está na sua caixa de entrada; dá para pedir outro na aba Conta.'

// Os dados de um local, conferidos. Valem para o envio de um local novo e para a edição
// feita pelo administrador.
function readPlaceFields(data: Record<string, unknown>) {
  const name = text(data.name, 80)
  const address = text(data.address, 160)
  // Um ou mais tipos, guardados na ordem da lista do app. Versões antigas do app mandam só `type`.
  const asked = new Set(Array.isArray(data.types) && data.types.length ? data.types : [data.type])
  const types = PLACE_TYPES.map((t) => t.key as string).filter((k) => asked.has(k))
  const type = types[0]
  const lat = Number(data.lat)
  const lng = Number(data.lng)
  const features = Array.isArray(data.features) ? [...new Set(data.features.filter((f): f is string => FEATURE_KEYS.has(f as string)))] : []
  if (!name) fail(400, 'Dê um nome ao local.')
  if (!address) fail(400, 'Informe o endereço do local.')
  if (!type) fail(400, 'Escolha o tipo de local.')
  // O guia é do Brasil: a posição precisa cair dentro do país (com folga).
  if (!(lat > -35 && lat < 6.5 && lng > -75 && lng < -32)) fail(400, 'A posição no mapa precisa estar no Brasil.')
  // Valores só em academia paga, e mesmo nela são opcionais.
  const paid = types.some((t) => isPaid(t as PlaceType))
  return {
    name,
    address,
    city: optional(data.city, 80),
    neighborhood: optional(data.neighborhood, 80),
    state: optional(data.state, 40),
    type,
    types: JSON.stringify(types),
    lat,
    lng,
    features: JSON.stringify(features),
    notes: text(data.notes, 500),
    priceDay: paid ? price(data.priceDay, 'da diária') : null,
    priceMonth: paid ? price(data.priceMonth, 'da mensalidade') : null,
  }
}

async function createPlace(req: Request, env: Env, user: User, url: URL, ctx: ExecutionContext) {
  if (needsConfirmation(env, user)) fail(403, CONFIRM_FIRST)
  const data = await body(req)
  const f = readPlaceFields(data)
  const photos = decodePhotos(data.photos)
  if (RULES.requirePhoto && photos.length === 0) fail(400, 'Adicione pelo menos uma foto do local.')
  const scores = readScores(data.scores, JSON.parse(f.features) as Feature[])
  await checkDaily(env, user, 'places', 1)

  const id = 'c-' + randomHex(8)
  const status = newStatus(user)
  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO places (id, user_id, name, address, city, neighborhood, state, type, types, lat, lng, features, notes, price_day, price_month, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      id,
      user.id,
      f.name,
      f.address,
      f.city,
      f.neighborhood,
      f.state,
      f.type,
      f.types,
      f.lat,
      f.lng,
      f.features,
      f.notes,
      f.priceDay,
      f.priceMonth,
      status,
      now,
    ),
    ...photos.map((bytes, i) => insertPhoto(env, id, user, status, now + i, bytes)),
    ...(Object.keys(scores).length ? [saveRating(env, id, user.id, scores, now)] : []),
  ])
  if (status === 'pending') ctx.waitUntil(notifyPending(env, url))
  return json({ id, status }, 201)
}

async function addPhotos(req: Request, env: Env, user: User, url: URL, ctx: ExecutionContext) {
  if (needsConfirmation(env, user)) fail(403, CONFIRM_FIRST)
  const data = await body(req)
  const placeId = text(data.placeId, 60)
  const photos = decodePhotos(data.photos)
  if (!photos.length) fail(400, 'Nenhuma foto recebida.')
  // Foto buscada na internet (só o administrador busca): vem com autor e licença, um por foto.
  const credits = Array.isArray(data.credits) && user.admin ? photos.map((_, i) => readCredit((data.credits as unknown[])[i])) : []
  let placePending = false
  if (!OSM_PLACE_ID.test(placeId)) {
    const place = await env.DB.prepare('SELECT user_id, status FROM places WHERE id = ?').bind(placeId).first<{ user_id: string; status: string }>()
    if (!place || place.status === 'rejected' || (place.status === 'pending' && place.user_id !== user.id && !user.admin))
      return fail(404, 'Local não encontrado.')
    placePending = place.status === 'pending'
  }
  await checkDaily(env, user, 'photos', photos.length)
  // Foto em um local que ainda espera aprovação é aprovada junto com ele.
  const status = placePending ? 'pending' : newStatus(user)
  const now = Date.now()
  await env.DB.batch(photos.map((bytes, i) => insertPhoto(env, placeId, user, status, now + i, bytes, credits[i] ?? null)))
  if (status === 'pending' && !placePending) ctx.waitUntil(notifyPending(env, url))
  return json({ status }, 201)
}

async function servePhoto(env: Env, id: string, me: User | null) {
  const row = await env.DB.prepare('SELECT user_id, status, data FROM photos WHERE id = ?')
    .bind(id)
    .first<{ user_id: string; status: string; data: ArrayBuffer | number[] }>()
  const visible = row && (row.status === 'approved' || me?.admin || me?.id === row.user_id)
  if (!row || !visible) return new Response('Foto não encontrada', { status: 404 })
  return new Response(row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data), {
    headers: {
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      // A foto aprovada nunca muda; a que espera aprovação só o dono e o administrador veem.
      'Cache-Control': row.status === 'approved' ? 'public, max-age=31536000, immutable' : 'private, no-store',
    },
  })
}

// Quem enviou pode apagar o próprio envio; o administrador pode apagar qualquer um.
async function removePlace(env: Env, id: string, user: User) {
  const place = await env.DB.prepare('SELECT user_id FROM places WHERE id = ?').bind(id).first<{ user_id: string }>()
  if (!place || (place.user_id !== user.id && !user.admin)) return fail(404, 'Local não encontrado.')
  await env.DB.batch([
    env.DB.prepare('DELETE FROM photos WHERE place_id = ?').bind(id),
    env.DB.prepare('DELETE FROM ratings WHERE place_id = ?').bind(id),
    env.DB.prepare('DELETE FROM places WHERE id = ?').bind(id),
  ])
  return json({ ok: true })
}

async function removePhoto(env: Env, id: string, user: User) {
  const photo = await env.DB.prepare('SELECT user_id FROM photos WHERE id = ?').bind(id).first<{ user_id: string }>()
  if (!photo || (photo.user_id !== user.id && !user.admin)) return fail(404, 'Foto não encontrada.')
  await env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(id).run()
  return json({ ok: true })
}

// ---------- Aprovação (só administradores) ----------

async function pending(env: Env, me: User) {
  const [places, photos, scores] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT p.*, u.name AS author, u.email AS author_email FROM places p JOIN users u ON u.id = p.user_id
       WHERE p.status = 'pending' ORDER BY p.created_at`,
    ),
    env.DB.prepare(
      `SELECT f.id, f.place_id, f.created_at, u.name AS author, u.email AS author_email, p.name AS place_name
       FROM photos f JOIN users u ON u.id = f.user_id LEFT JOIN places p ON p.id = f.place_id
       WHERE f.status = 'pending' ORDER BY f.created_at`,
    ),
    env.DB.prepare(
      `SELECT r.place_id, ${QUALITY_KEYS.map((k) => `r.${k}`).join(', ')} FROM ratings r
       JOIN places p ON p.id = r.place_id AND p.user_id = r.user_id WHERE p.status = 'pending'`,
    ),
  ])
  const scoresBy = new Map(scores.results.map((r) => [r.place_id as string, scoresOf(r)]))
  const rows = places.results as unknown as PlaceRow[]
  const pendingPlaces = new Set(rows.map((r) => r.id))
  return json({
    places: rows.map((r) => ({
      ...placeOut(r, me),
      authorEmail: r.author_email,
      scores: scoresBy.get(r.id) ?? null,
      photoIds: photos.results.filter((f) => f.place_id === r.id).map((f) => f.id),
    })),
    // Fotos avulsas: enviadas para locais que já estão no mapa.
    photos: photos.results
      .filter((f) => !pendingPlaces.has(f.place_id as string))
      .map((f) => ({ id: f.id, placeId: f.place_id, placeName: f.place_name, author: f.author, authorEmail: f.author_email, createdAt: f.created_at })),
  })
}

// Quantos envios esperam aprovação: locais novos e fotos avulsas.
async function pendingCount(env: Env) {
  const row = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM places WHERE status = 'pending') +
            (SELECT COUNT(*) FROM photos WHERE status = 'pending'
              AND place_id NOT IN (SELECT id FROM places WHERE status = 'pending')) AS n`,
  ).first<{ n: number }>()
  return row?.n ?? 0
}

async function review(req: Request, env: Env, url: URL, ctx: ExecutionContext) {
  const data = await body(req)
  const id = text(data.id, 60)
  const approve = data.action === 'approve'
  if (!approve && data.action !== 'reject') fail(400, 'Ação inválida.')
  if (data.kind === 'place') {
    const place = await env.DB.prepare(
      `SELECT p.user_id, p.name, p.status, u.name AS author, u.email, u.is_admin FROM places p JOIN users u ON u.id = p.user_id WHERE p.id = ?`,
    )
      .bind(id)
      .first<{ user_id: string; name: string; status: string; author: string; email: string; is_admin: number }>()
    if (!place) return fail(404, 'Local não encontrado.')
    await env.DB.batch(
      approve
        ? [
            env.DB.prepare(`UPDATE places SET status = 'approved' WHERE id = ?`).bind(id),
            env.DB.prepare(`UPDATE photos SET status = 'approved' WHERE place_id = ? AND user_id = ? AND status = 'pending'`).bind(id, place.user_id),
          ]
        : [
            // O local recusado fica registrado para quem enviou saber; as fotos são apagadas.
            env.DB.prepare(`UPDATE places SET status = 'rejected' WHERE id = ?`).bind(id),
            env.DB.prepare('DELETE FROM photos WHERE place_id = ?').bind(id),
          ],
    )
    // Quem enviou recebe o retorno por e-mail, uma vez só (e não quando é o próprio administrador).
    if (mailOn(env) && place.status === 'pending' && place.is_admin !== 1)
      ctx.waitUntil(
        sendMail(
          env,
          place.email,
          approve
            ? placeApprovedMail(place.author, place.name, `${url.origin}/#/local/${id}`)
            : placeRejectedMail(place.author, place.name, text(data.reason, 300), `${url.origin}/#/novo`),
        ),
      )
  } else if (data.kind === 'photo') {
    await env.DB.prepare(approve ? `UPDATE photos SET status = 'approved' WHERE id = ?` : 'DELETE FROM photos WHERE id = ?')
      .bind(id)
      .run()
  } else fail(400, 'Tipo inválido.')
  return json({ ok: true })
}

// ---------- Painel administrativo (só administradores) ----------

interface UserRow {
  id: string
  name: string
  email: string
  is_admin: number
  email_verified: number
  blocked: number
  created_at: number
}

// A conta mais antiga é a do dono do site. Outro administrador não pode suspendê-la,
// excluí-la nem tirar dela a administração.
const ownerId = async (env: Env) =>
  (await env.DB.prepare('SELECT id FROM users ORDER BY created_at, id LIMIT 1').first<{ id: string }>())?.id

async function adminUsers(env: Env, me: User) {
  const [rows, owner] = await Promise.all([
    env.DB.prepare(
      `SELECT u.id, u.name, u.email, u.is_admin, u.email_verified, u.blocked, u.created_at,
              u.google_sub IS NOT NULL AS google,
              (SELECT COUNT(*) FROM places p WHERE p.user_id = u.id) AS places,
              (SELECT COUNT(*) FROM photos f WHERE f.user_id = u.id) AS photos,
              (SELECT MAX(s.expires_at) FROM sessions s WHERE s.user_id = u.id) AS last_session
       FROM users u ORDER BY u.created_at DESC`,
    ).all<UserRow & { google: number; places: number; photos: number; last_session: number | null }>(),
    ownerId(env),
  ])
  return json({
    users: rows.results.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      admin: u.is_admin === 1,
      verified: u.email_verified === 1,
      blocked: u.blocked === 1,
      google: u.google === 1,
      createdAt: u.created_at,
      // A sessão vale 60 dias a partir da última vez que a pessoa entrou.
      lastLoginAt: u.last_session ? u.last_session - SESSION_DAYS * DAY : null,
      places: u.places,
      photos: u.photos,
      me: u.id === me.id,
      owner: u.id === owner,
    })),
  })
}

async function adminUpdateUser(req: Request, env: Env, id: string, me: User) {
  const data = await body(req)
  const target = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(id).first<{ id: string }>()
  if (!target) return fail(404, 'Conta não encontrada.')
  const changes: D1PreparedStatement[] = []
  if (data.name !== undefined) {
    const name = text(data.name, 40)
    if (name.length < 2) fail(400, 'O nome precisa ter pelo menos 2 letras.')
    changes.push(env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, id))
  }
  if (typeof data.verified === 'boolean')
    changes.push(env.DB.prepare('UPDATE users SET email_verified = ? WHERE id = ?').bind(data.verified ? 1 : 0, id))
  if (typeof data.admin === 'boolean' || typeof data.blocked === 'boolean') {
    if (id === me.id) fail(400, 'Você não pode mudar a administração nem suspender a sua própria conta.')
    if (id === (await ownerId(env))) fail(403, 'Esta é a conta do dono do site e não pode ser alterada por outra pessoa.')
    if (typeof data.admin === 'boolean') changes.push(env.DB.prepare('UPDATE users SET is_admin = ? WHERE id = ?').bind(data.admin ? 1 : 0, id))
    if (typeof data.blocked === 'boolean') {
      changes.push(env.DB.prepare('UPDATE users SET blocked = ? WHERE id = ?').bind(data.blocked ? 1 : 0, id))
      // Suspender encerra na hora as sessões abertas e tira a administração.
      if (data.blocked)
        changes.push(
          env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
          env.DB.prepare('UPDATE users SET is_admin = 0 WHERE id = ?').bind(id),
        )
    }
  }
  if (!changes.length) fail(400, 'Nada para alterar.')
  await env.DB.batch(changes)
  return json({ ok: true })
}

// Exclui a conta. Os locais e fotos que a pessoa enviou saem junto ou, com keep, continuam
// no mapa em nome do administrador que excluiu.
async function adminDeleteUser(env: Env, url: URL, id: string, me: User) {
  if (id === me.id) fail(400, 'Você não pode excluir a sua própria conta por aqui.')
  if (id === (await ownerId(env))) fail(403, 'Esta é a conta do dono do site e não pode ser excluída.')
  const target = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(id).first<{ id: string }>()
  if (!target) return fail(404, 'Conta não encontrada.')
  const keep = url.searchParams.get('keep') === '1'
  await env.DB.batch([
    ...(keep
      ? [
          env.DB.prepare('UPDATE places SET user_id = ? WHERE user_id = ?').bind(me.id, id),
          env.DB.prepare('UPDATE photos SET user_id = ? WHERE user_id = ?').bind(me.id, id),
        ]
      : [
          env.DB.prepare('DELETE FROM photos WHERE user_id = ? OR place_id IN (SELECT id FROM places WHERE user_id = ?)').bind(id, id),
          env.DB.prepare('DELETE FROM ratings WHERE place_id IN (SELECT id FROM places WHERE user_id = ?)').bind(id),
          env.DB.prepare('DELETE FROM places WHERE user_id = ?').bind(id),
        ]),
    env.DB.prepare('DELETE FROM ratings WHERE user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM email_tokens WHERE user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id),
  ])
  return json({ ok: true })
}

// Todos os locais enviados, em qualquer situação, com quem enviou e as fotos de cada um.
async function adminPlaces(env: Env, me: User) {
  const [places, photos, ratings] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT p.*, u.name AS author, u.email AS author_email FROM places p JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC`,
    ),
    env.DB.prepare(`SELECT id, place_id, status, credit FROM photos WHERE place_id LIKE 'c-%' ORDER BY created_at`),
    env.DB.prepare(`SELECT place_id, COUNT(*) AS n FROM ratings GROUP BY place_id`),
  ])
  const photosBy = new Map<string, { id: string; status: string; credit?: unknown }[]>()
  for (const f of photos.results) {
    const list = photosBy.get(f.place_id as string) ?? []
    list.push({ id: f.id as string, status: f.status as string, ...creditOut(f.credit) })
    photosBy.set(f.place_id as string, list)
  }
  const ratingsBy = new Map(ratings.results.map((r) => [r.place_id as string, r.n as number]))
  return json({
    places: (places.results as unknown as PlaceRow[]).map((r) => ({
      ...placeOut(r, me),
      authorId: r.user_id,
      authorEmail: r.author_email,
      photos: photosBy.get(r.id) ?? [],
      ratings: ratingsBy.get(r.id) ?? 0,
    })),
  })
}

const PLACE_STATUS = new Set(['pending', 'approved', 'rejected'])

// Edição de um local pelo administrador: todos os dados e, se vier, a situação.
// Mudar a situação por aqui não envia e-mail para quem cadastrou.
async function adminUpdatePlace(req: Request, env: Env, id: string) {
  const data = await body(req)
  const f = readPlaceFields(data)
  const status = data.status === undefined ? null : text(data.status, 20)
  if (status !== null && !PLACE_STATUS.has(status)) fail(400, 'Situação inválida.')
  const place = await env.DB.prepare('SELECT id FROM places WHERE id = ?').bind(id).first<{ id: string }>()
  if (!place) return fail(404, 'Local não encontrado.')
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE places SET name = ?, address = ?, city = ?, neighborhood = ?, state = ?, type = ?, types = ?, lat = ?, lng = ?,
         features = ?, notes = ?, price_day = ?, price_month = ?, status = COALESCE(?, status) WHERE id = ?`,
    ).bind(f.name, f.address, f.city, f.neighborhood, f.state, f.type, f.types, f.lat, f.lng, f.features, f.notes, f.priceDay, f.priceMonth, status, id),
    // Ao publicar o local, as fotos que esperavam junto com ele também aparecem.
    ...(status === 'approved' ? [env.DB.prepare(`UPDATE photos SET status = 'approved' WHERE place_id = ? AND status = 'pending'`).bind(id)] : []),
  ])
  return json({ ok: true })
}

// ---------- Rotas ----------

async function api(req: Request, env: Env, url: URL, ctx: ExecutionContext): Promise<Response> {
  const path = url.pathname.slice('/api'.length)
  const method = req.method
  if (method !== 'GET' && method !== 'HEAD') {
    // Só o próprio site pode fazer alterações em nome de quem está logado.
    const origin = req.headers.get('Origin')
    if (origin && origin !== url.origin) fail(403, 'Origem não permitida.')
  }
  await ensureSchema(env.DB)

  if (method === 'GET' && path === '/auth/google') return googleStart(url, env)
  if (method === 'GET' && path === '/auth/google/callback') return googleCallback(req, url, env)
  if (method === 'POST' && path === '/auth/register') return register(req, env, url, ctx)
  if (method === 'POST' && path === '/auth/verify') return verifyEmail(req, env)
  if (method === 'POST' && path === '/auth/forgot') return forgotPassword(req, env, url, ctx)
  if (method === 'POST' && path === '/auth/reset') return resetPassword(req, env)
  if (method === 'POST' && path === '/auth/login') return login(req, env)
  if (method === 'POST' && path === '/auth/logout') return logout(req, env)
  if (method === 'POST' && path === '/contact') return contact(req, env)

  const me = await currentUser(req, env)
  if (method === 'GET' && path === '/me')
    return json({ user: me && { ...publicUser(me), mustConfirm: needsConfirmation(env, me) }, google: googleOn(env), mail: mailOn(env), rules, pending: me?.admin ? await pendingCount(env) : 0 })
  if (method === 'GET' && path === '/places') return listPlaces(env, me)
  const photoId = path.match(/^\/photos\/(f-[0-9a-f]{16})$/)?.[1]
  if (method === 'GET' && photoId) return servePhoto(env, photoId, me)

  // Daqui para baixo, só com conta.
  const user = me ?? fail(401, 'Entre na sua conta para continuar.')
  if (method === 'POST' && path === '/auth/verify/resend') return resendConfirmation(env, url, user)
  if (method === 'POST' && path === '/places') return createPlace(req, env, user, url, ctx)
  if (method === 'POST' && path === '/photos') return addPhotos(req, env, user, url, ctx)
  if (method === 'POST' && path === '/ratings') return ratePlace(req, env, user)
  const placeId = path.match(/^\/places\/(c-[0-9a-f]{16})$/)?.[1]
  if (method === 'DELETE' && placeId) return removePlace(env, placeId, user)
  if (method === 'DELETE' && photoId) return removePhoto(env, photoId, user)

  if (path.startsWith('/admin/')) {
    if (!user.admin) fail(403, 'Só administradores.')
    if (method === 'GET' && path === '/admin/pending') return pending(env, user)
    if (method === 'POST' && path === '/admin/review') return review(req, env, url, ctx)
    if (method === 'GET' && path === '/admin/users') return adminUsers(env, user)
    const userId = path.match(/^\/admin\/users\/([0-9a-f]{16})$/)?.[1]
    if (method === 'PATCH' && userId) return adminUpdateUser(req, env, userId, user)
    if (method === 'DELETE' && userId) return adminDeleteUser(env, url, userId, user)
    if (method === 'GET' && path === '/admin/places') return adminPlaces(env, user)
    const editId = path.match(/^\/admin\/places\/(c-[0-9a-f]{16})$/)?.[1]
    if (method === 'PATCH' && editId) return adminUpdatePlace(req, env, editId)
  }
  return fail(404, 'Não encontrado.')
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req)
    try {
      return await api(req, env, url, ctx)
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status)
      console.error(e)
      return json({ error: 'Algo deu errado no servidor. Tente de novo em instantes.' }, 500)
    }
  },
} satisfies ExportedHandler<Env>
