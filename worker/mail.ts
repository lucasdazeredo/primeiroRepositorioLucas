// E-mails do Onde Tem Barra: o envio (pelo Resend) e os textos de cada mensagem.
// O envio só fica ligado quando o segredo RESEND_API_KEY existe no Worker. Sem ele,
// o app funciona como antes: sem confirmação de e-mail e sem "esqueci minha senha".

export interface MailEnv {
  RESEND_API_KEY?: string
  // Remetente, no formato "Nome <endereco@dominio>". O domínio precisa estar verificado no Resend.
  MAIL_FROM?: string
  // Endereço de contato do projeto: recebe as mensagens da página de contato e as respostas
  // de quem recebe um e-mail do app. Se não for informado, vale contato@ondetembarra.com.br.
  CONTACT_EMAIL?: string
  // Só para testes: troca o endereço do serviço de envio.
  MAIL_API_URL?: string
}

export interface Mail {
  subject: string
  text: string
  html: string
}

const DEFAULT_FROM = 'Onde Tem Barra <avisos@ondetembarra.com.br>'
const DEFAULT_CONTACT = 'contato@ondetembarra.com.br'
const RESEND_URL = 'https://api.resend.com/emails'

export const contactEmail = (env: MailEnv) => env.CONTACT_EMAIL || DEFAULT_CONTACT
export const mailOn = (env: MailEnv) => Boolean(env.RESEND_API_KEY)

// Envia um e-mail. Nunca lança erro: uma falha no envio não pode derrubar o cadastro
// nem a aprovação que o disparou. Devolve se o serviço aceitou a mensagem.
export async function sendMail(env: MailEnv, to: string | string[], mail: Mail, replyTo?: string): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean)
  if (!recipients.length) return false
  try {
    const res = await fetch(env.MAIL_API_URL || RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.MAIL_FROM || DEFAULT_FROM,
        to: recipients,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        reply_to: replyTo || contactEmail(env),
      }),
    })
    if (!res.ok) console.error('Envio de e-mail recusado', res.status, (await res.text()).slice(0, 300))
    return res.ok
  } catch (e) {
    console.error('Envio de e-mail falhou', e)
    return false
  }
}

// ---------- Textos ----------

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

interface Layout {
  subject: string
  // O que aparece ao lado do assunto na caixa de entrada.
  preview: string
  title: string
  // Parágrafos em texto puro; são escapados ao montar o HTML.
  lines: string[]
  button?: { label: string; url: string }
  footnote?: string
}

function layout({ subject, preview, title, lines, button, footnote }: Layout): Mail {
  const text = [
    title,
    '',
    ...lines.flatMap((l) => [l, '']),
    ...(button ? [`${button.label}: ${button.url}`, ''] : []),
    ...(footnote ? [footnote, ''] : []),
    'Onde Tem Barra: o mapa de quem treina na rua.',
  ].join('\n')

  const p = (l: string, style = 'margin:0 0 16px;font-size:16px;line-height:1.55;color:#1c2b24') =>
    `<p style="${style}">${esc(l).replace(/\n/g, '<br>')}</p>`
  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f1e8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1e8">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
<tr><td style="padding:0 4px 14px;font-size:18px;font-weight:700;color:#0f3d2e">Onde Tem Barra</td></tr>
<tr><td style="background:#ffffff;border-radius:16px;padding:28px 24px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0f3d2e">${esc(title)}</h1>
${lines.map((l) => p(l)).join('\n')}
${
  button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px"><tr><td style="background:#0b7a48;border-radius:12px">
<a href="${esc(button.url)}" style="display:inline-block;padding:14px 22px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">${esc(button.label)}</a>
</td></tr></table>
${p('Se o botão não abrir, copie este endereço e cole no navegador:', 'margin:0 0 6px;font-size:13px;line-height:1.5;color:#5f6b65')}
<p style="margin:0 0 16px;font-size:13px;line-height:1.5;word-break:break-all"><a href="${esc(button.url)}" style="color:#0b7a48">${esc(button.url)}</a></p>`
    : ''
}
${footnote ? p(footnote, 'margin:0;font-size:13px;line-height:1.5;color:#5f6b65') : ''}
</td></tr>
<tr><td style="padding:14px 4px 0;font-size:12.5px;line-height:1.5;color:#5f6b65">O mapa de quem treina na rua.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`
  return { subject, text, html }
}

export const confirmEmailMail = (name: string, url: string): Mail =>
  layout({
    subject: 'Confirme seu e-mail no Onde Tem Barra',
    preview: 'Falta um toque para a sua conta ficar pronta.',
    title: `Olá, ${name}!`,
    lines: ['Sua conta no Onde Tem Barra foi criada. Confirme que este e-mail é seu para poder enviar locais e fotos para o mapa.'],
    button: { label: 'Confirmar meu e-mail', url },
    footnote: 'O link vale por 3 dias. Se você não criou esta conta, é só ignorar esta mensagem.',
  })

export const resetPasswordMail = (name: string, url: string): Mail =>
  layout({
    subject: 'Crie uma nova senha no Onde Tem Barra',
    preview: 'Recebemos um pedido para trocar a senha da sua conta.',
    title: 'Nova senha',
    lines: [`Olá, ${name}. Recebemos um pedido para trocar a senha da sua conta. Toque no botão para escolher uma senha nova.`],
    button: { label: 'Criar nova senha', url },
    footnote: 'O link vale por 1 hora e só funciona uma vez. Se não foi você que pediu, ignore esta mensagem: sua senha continua a mesma.',
  })

export const placeApprovedMail = (name: string, placeName: string, url: string): Mail =>
  layout({
    subject: `Seu local entrou no mapa: ${placeName}`,
    preview: 'O local que você enviou foi aprovado e já aparece para todo mundo.',
    title: 'Seu local está no mapa',
    lines: [`Olá, ${name}. O local "${placeName}", que você enviou, foi aprovado e já aparece para todo mundo.`, 'Obrigado por ajudar quem treina na rua a encontrar onde treinar.'],
    button: { label: 'Ver o local', url },
  })

export const placeRejectedMail = (name: string, placeName: string, reason: string, url: string): Mail =>
  layout({
    subject: `Sobre o local que você enviou: ${placeName}`,
    preview: 'O local que você enviou não foi aprovado desta vez.',
    title: 'Seu local não foi aprovado',
    lines: [
      `Olá, ${name}. O local "${placeName}", que você enviou, não foi aprovado desta vez.`,
      ...(reason ? [`Motivo: ${reason}`] : []),
      'Você pode enviar de novo, com fotos que mostrem bem os equipamentos e a posição certa no mapa.',
    ],
    button: { label: 'Enviar outro local', url },
  })

export const adminPendingMail = (count: number, url: string): Mail =>
  layout({
    subject: count === 1 ? 'Há 1 envio esperando sua aprovação' : `Há ${count} envios esperando sua aprovação`,
    preview: 'Locais ou fotos novas aguardam conferência.',
    title: 'Envios para conferir',
    lines: [
      count === 1
        ? 'Chegou um envio novo no Onde Tem Barra e ele espera a sua aprovação para aparecer no mapa.'
        : `Há ${count} envios no Onde Tem Barra esperando a sua aprovação para aparecer no mapa.`,
    ],
    button: { label: 'Abrir a fila de aprovação', url },
    footnote: 'Este aviso chega no máximo uma vez por hora.',
  })

// Mensagem escrita por uma pessoa na página de contato, repassada ao endereço de contato do projeto.
export const adminMessageMail = (from: { name: string; email: string }, message: string): Mail =>
  layout({
    subject: `Mensagem de ${from.name} pelo Onde Tem Barra`,
    preview: message.slice(0, 90),
    title: 'Nova mensagem',
    lines: [`De: ${from.name} (${from.email})`, message],
    footnote: 'Para responder, é só responder a este e-mail: a resposta vai para quem escreveu.',
  })
