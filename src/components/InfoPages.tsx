import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { sendContactMessage, useSession } from '../api'
import { SITE } from '../siteInfo'
import { Logo } from './Icons'

export type InfoPage = 'about' | 'terms' | 'privacy' | 'contact'

export const INFO_PAGES: { page: InfoPage; path: string; label: string }[] = [
  { page: 'about', path: 'sobre', label: 'Sobre o projeto' },
  { page: 'terms', path: 'termos', label: 'Termos de uso' },
  { page: 'privacy', path: 'privacidade', label: 'Política de privacidade' },
  { page: 'contact', path: 'contato', label: 'Contato' },
]

/** Links das páginas institucionais, usados nos rodapés. */
export function InfoLinks({ current }: { current?: InfoPage }) {
  return (
    <nav className="info-links" aria-label="Sobre o Onde Tem Barra">
      {INFO_PAGES.map((p) => (
        <a key={p.page} href={`#/${p.path}`} aria-current={p.page === current ? 'page' : undefined}>
          {p.label}
        </a>
      ))}
    </nav>
  )
}

/** Marca um dado que ainda falta preencher em `src/siteInfo.ts`. */
const Gap = ({ children }: { children: ReactNode }) => <mark className="info-gap">[{children}]</mark>

const Responsavel = () => (SITE.responsavel ? <>{SITE.responsavel}</> : <Gap>nome do responsável a definir</Gap>)

function Email({ subject }: { subject?: string }) {
  if (!SITE.email) return <Gap>e-mail de contato a definir</Gap>
  const href = `mailto:${SITE.email}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`
  return <a href={href}>{SITE.email}</a>
}

const Ext = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
)

function About() {
  return (
    <>
      <h1>Sobre o projeto</h1>
      <p className="info-lead">
        O Onde Tem Barra é um mapa gratuito de lugares para treinar calistenia no Brasil: barras fixas, paralelas e
        praças com equipamento, organizados por cidade e bairro. Academias pagas que têm equipamento para calistenia
        também entram, sempre identificadas como pagas.
      </p>

      <h2>Por que ele existe</h2>
      <p>
        Calistenia só precisa do peso do corpo e de uma barra. O difícil, nas cidades, é achar a barra. Os mapas comuns
        mostram a praça, mas não dizem se ela tem barra fixa, se a altura serve, se o piso é bom ou se dá para treinar à
        noite. A informação acaba circulando em grupos de mensagens, ou a pessoa descobre andando pelo bairro.
      </p>
      <p>O Onde Tem Barra junta essa informação em um lugar só, aberto para qualquer pessoa consultar.</p>

      <h2>Como funciona</h2>
      <ul>
        <li>
          <b>Uma lista inicial de locais.</b> O app já abre com locais conhecidos, montados a partir dos dados abertos
          do <Ext href="https://www.openstreetmap.org/copyright">OpenStreetMap</Ext>.
        </li>
        <li>
          <b>A comunidade completa o mapa.</b> Quem treina na rua cadastra os lugares que conhece, com fotos atuais, o
          endereço e o que tem lá.
        </li>
        <li>
          <b>Conferência antes de publicar.</b> Cada local enviado passa por uma conferência antes de aparecer para todo
          mundo, para manter o mapa confiável.
        </li>
      </ul>

      <h2>Quem faz</h2>
      <p>
        O Onde Tem Barra é um projeto independente, mantido por <Responsavel />. Não é ligado a prefeituras, academias
        ou fabricantes de equipamento.
      </p>

      <h2>Como ajudar</h2>
      <ul>
        <li>
          <a href="#/novo">Adicione um local</a> que você conhece e que ainda não está no mapa.
        </li>
        <li>Avise quando um lugar mudou, perdeu o equipamento ou tem alguma informação errada.</li>
        <li>Mostre o mapa para quem treina com você.</li>
      </ul>
      <p>
        Dúvidas, sugestões e correções: veja a página de <a href="#/contato">contato</a>.
      </p>

      <h2>Um aviso importante</h2>
      <p>
        As informações são colaborativas e podem estar desatualizadas. Antes de treinar, confira você mesmo o estado do
        equipamento. Treinar é uma decisão e uma responsabilidade de cada pessoa.
      </p>
    </>
  )
}

function Terms() {
  return (
    <>
      <h1>Termos de uso</h1>
      <p className="info-date">Última atualização: {SITE.atualizadoEm}</p>
      <p className="info-lead">
        Estes termos são as regras para usar o Onde Tem Barra. Ao usar o site ou o app, você concorda com eles. Se não
        concordar, por favor não use o serviço.
      </p>

      <h2>1. O que é o Onde Tem Barra</h2>
      <p>
        É um guia colaborativo e gratuito de locais para treinar calistenia no Brasil: espaços públicos e academias pagas com equipamento para calistenia. O serviço é mantido por{' '}
        <Responsavel /> (“nós”).
      </p>

      <h2>2. Quem pode usar</h2>
      <p>
        Consultar o mapa é livre e não exige conta. Para criar uma conta e enviar locais ou fotos, você precisa ter 18
        anos ou mais, ou ter a autorização do seu pai, mãe ou responsável.
      </p>

      <h2>3. Sua conta</h2>
      <ul>
        <li>Informe dados verdadeiros e mantenha a sua senha em segredo.</li>
        <li>Para enviar locais e fotos, pode ser preciso confirmar o seu e-mail pelo link que enviamos a ele.</li>
        <li>Você é responsável pelo que for feito com a sua conta.</li>
        <li>
          Você pode pedir a exclusão da sua conta a qualquer momento pela página de <a href="#/contato">contato</a>.
        </li>
      </ul>

      <h2>4. O que você envia</h2>
      <p>Ao enviar um local, uma foto ou uma informação, você declara que:</p>
      <ul>
        <li>a informação é verdadeira, até onde você sabe;</li>
        <li>a foto foi tirada por você, ou você tem o direito de usá-la;</li>
        <li>
          a foto mostra o lugar e o equipamento, sem expor pessoas que possam ser identificadas, principalmente
          crianças;
        </li>
        <li>
          o local é público ou aberto ao público (uma academia paga que recebe qualquer pessoa vale), e não uma área
          particular;
        </li>
        <li>as avaliações de qualidade e os valores que você informa refletem o que você viu no local.</li>
      </ul>
      <p>
        O que você envia continua sendo seu. Você nos dá uma autorização gratuita, sem exclusividade e por tempo
        indeterminado para guardar, mostrar, reduzir e divulgar esse conteúdo no Onde Tem Barra. O seu nome de exibição
        aparece junto dos locais que você enviar.
      </p>

      <h2>5. O que não é permitido</h2>
      <ul>
        <li>Enviar conteúdo falso, ofensivo, discriminatório, ilegal, de propaganda ou sem relação com o guia.</li>
        <li>Enviar fotos ou dados de outras pessoas sem autorização.</li>
        <li>Criar contas falsas, usar robôs para enviar conteúdo ou tentar burlar a segurança do serviço.</li>
        <li>Copiar em massa o conteúdo enviado pela comunidade para uso comercial sem a nossa autorização.</li>
      </ul>

      <h2>6. Conferência e remoção</h2>
      <p>
        Os locais e as fotos enviados passam por uma conferência antes de aparecerem para todos. Podemos recusar, editar
        ou remover qualquer conteúdo que descumpra estes termos, e suspender ou encerrar contas que insistam no
        descumprimento. Você recebe um e-mail avisando se o seu local foi aprovado ou recusado.
      </p>
      <p>
        Se você encontrar um conteúdo que considera errado, ofensivo ou que viola um direito seu, avise pela página de{' '}
        <a href="#/contato">contato</a>. Vamos analisar e, se for o caso, remover.
      </p>

      <h2>7. Segurança ao treinar</h2>
      <p>
        O Onde Tem Barra apenas indica onde existem equipamentos. Nós não instalamos, não mantemos e não vistoriamos os
        locais. As informações são colaborativas e podem estar erradas ou desatualizadas.
      </p>
      <ul>
        <li>Confira o estado do equipamento antes de usar.</li>
        <li>Treine dentro dos seus limites e procure orientação profissional e médica.</li>
        <li>Avalie você mesmo a segurança do lugar e do horário.</li>
      </ul>
      <p>
        Você usa os locais por sua conta e risco. Na medida permitida pela lei, não respondemos por acidentes, lesões,
        furtos ou outros danos ocorridos nos locais indicados.
      </p>

      <h2>8. Disponibilidade</h2>
      <p>
        O serviço é gratuito e oferecido como está. Ele pode mudar, ficar fora do ar ou ser encerrado, sem garantia de
        funcionamento contínuo.
      </p>

      <h2>9. Mapas e conteúdo de terceiros</h2>
      <p>
        Os mapas e parte dos locais vêm do <Ext href="https://www.openstreetmap.org/copyright">OpenStreetMap</Ext>,
        disponível sob a licença Open Database License. Algumas fotos vêm do Wikimedia Commons, cada uma com a sua
        própria licença e autoria. A marca, o nome e o visual do Onde Tem Barra pertencem ao projeto.
      </p>

      <h2>10. Seus dados</h2>
      <p>
        O tratamento dos seus dados pessoais está descrito na <a href="#/privacidade">Política de privacidade</a>, que
        faz parte destes termos.
      </p>

      <h2>11. Mudanças nestes termos</h2>
      <p>
        Podemos atualizar estes termos. A data no topo mostra a última mudança. Mudanças importantes serão avisadas no
        próprio app. Continuar usando o serviço depois da mudança significa que você aceita a nova versão.
      </p>

      <h2>12. Lei aplicável</h2>
      <p>
        Estes termos seguem as leis do Brasil. Qualquer disputa será resolvida na Justiça brasileira, respeitado o
        direito do consumidor de recorrer ao foro do seu domicílio.
      </p>

      <h2>13. Contato</h2>
      <p>
        Fale com a gente pelo e-mail <Email subject="Termos de uso" /> ou pela página de <a href="#/contato">contato</a>.
      </p>
    </>
  )
}

function Privacy() {
  return (
    <>
      <h1>Política de privacidade</h1>
      <p className="info-date">Última atualização: {SITE.atualizadoEm}</p>
      <p className="info-lead">
        Esta página explica, em linguagem simples, quais dados pessoais o Onde Tem Barra usa, para quê e quais são os
        seus direitos, de acordo com a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).
      </p>

      <h2>1. Quem é o responsável pelos dados</h2>
      <p>
        O controlador dos dados é <Responsavel />. Para qualquer assunto sobre os seus dados pessoais, o canal é o
        e-mail <Email subject="Privacidade e dados pessoais" />.
      </p>

      <h2>2. Quais dados usamos</h2>
      <h3>Se você só consulta o mapa</h3>
      <p>Não pedimos cadastro e não guardamos nenhum dado seu nos nossos servidores.</p>
      <ul>
        <li>
          <b>Localização.</b> Se você permitir, o app usa a sua localização para mostrar os locais mais próximos. Ela é
          usada só no seu aparelho e não é enviada nem guardada nos nossos servidores.
        </li>
        <li>
          <b>Dados guardados no seu aparelho.</b> O navegador guarda no próprio aparelho os locais já carregados, as
          suas confirmações e os seus relatos, para o app abrir mais rápido e funcionar com internet ruim.
        </li>
      </ul>

      <h3>Se você cria uma conta</h3>
      <ul>
        <li>
          <b>Nome de exibição.</b> Aparece publicamente junto dos locais que você enviar.
        </li>
        <li>
          <b>E-mail.</b> Usado para identificar a sua conta e para enviar os avisos dela: confirmação do cadastro,
          criação de nova senha e retorno sobre os locais que você enviou. Não aparece para outros usuários; só quem
          confere os envios, na administração do app, consegue ver.
        </li>
        <li>
          <b>Senha.</b> Guardada apenas de forma embaralhada (hash). Nós não conseguimos ler a sua senha.
        </li>
        <li>
          <b>Entrar com o Google.</b> Se você escolher essa opção, recebemos do Google o seu nome, o seu e-mail e um
          código que identifica a sua conta Google. Não recebemos a sua senha do Google.
        </li>
      </ul>

      <h3>Se você envia locais e fotos</h3>
      <ul>
        <li>
          <b>Locais.</b> Nome, endereço, posição no mapa, equipamentos, observações e, em academias pagas, os valores
          que você informar, com a data do envio e a ligação com a sua conta.
        </li>
        <li>
          <b>Avaliações de qualidade.</b> As notas que você dá a um local, ligadas à sua conta para você poder mudá-las.
          Para os outros aparece só a média das notas, sem o seu nome.
        </li>
        <li>
          <b>Fotos.</b> As fotos são reduzidas no seu aparelho antes do envio. Nesse processo, os dados escondidos do
          arquivo original, como o local exato e o modelo do aparelho, são descartados.
        </li>
      </ul>

      <h3>Se você escreve pela página de contato</h3>
      <ul>
        <li>
          <b>Nome, e-mail e mensagem.</b> São enviados por e-mail para a nossa caixa de contato, para podermos
          responder. Não ficam guardados no banco de dados do app.
        </li>
      </ul>

      <h3>Dados técnicos e de segurança</h3>
      <ul>
        <li>
          <b>Cookie de sessão.</b> Depois que você entra na conta, um cookie mantém o acesso neste aparelho por até 60
          dias, ou até você sair. É o único tipo de cookie que usamos, e ele é necessário para o login funcionar.
        </li>
        <li>
          <b>Links enviados por e-mail.</b> O link de confirmação do cadastro vale 3 dias, e o de nova senha, 1 hora.
          Guardamos apenas um código embaralhado de cada link, apagado quando ele é usado ou perde a validade.
        </li>
        <li>
          <b>Endereço IP.</b> Para barrar abusos, como muitas tentativas de senha ou de mensagens, guardamos por até 2
          dias um código
          derivado do seu endereço IP, que não permite ler o IP original.
        </li>
        <li>
          <b>Registros da hospedagem.</b> O serviço de hospedagem processa dados técnicos de acesso, como endereço IP e
          tipo de navegador, para entregar o site e protegê-lo contra ataques.
        </li>
      </ul>
      <p>Não usamos cookies de propaganda nem ferramentas de rastreamento ou de análise de audiência.</p>

      <h2>3. Para que usamos e com qual base legal</h2>
      <ul>
        <li>
          <b>Criar e manter a sua conta e publicar o que você envia</b>, com o seu nome: execução dos Termos de uso que
          você aceita ao se cadastrar (LGPD, art. 7º, V).
        </li>
        <li>
          <b>Conferir os envios, evitar abusos e proteger o serviço:</b> legítimo interesse (art. 7º, IX).
        </li>
        <li>
          <b>Enviar os e-mails da conta</b> (confirmação, nova senha e retorno sobre os seus locais): execução dos
          Termos de uso (art. 7º, V). Não enviamos propaganda.
        </li>
        <li>
          <b>Responder às suas mensagens e pedidos:</b> execução dos Termos e cumprimento de obrigações legais (art. 7º,
          II e V).
        </li>
        <li>
          <b>Usar a sua localização no aparelho:</b> só com a sua permissão, dada no navegador, que você pode retirar
          quando quiser.
        </li>
      </ul>
      <p>Não vendemos os seus dados e não os usamos para propaganda.</p>

      <h2>4. Com quem os dados são compartilhados</h2>
      <ul>
        <li>
          <b>Cloudflare.</b> Hospeda o site e o banco de dados onde ficam as contas, os locais e as fotos.
        </li>
        <li>
          <b>Resend.</b> Serviço que entrega os e-mails do app. Recebe o seu endereço de e-mail e o conteúdo de cada
          mensagem enviada a você, e também as mensagens escritas pela página de contato.
        </li>
        <li>
          <b>Google.</b> Apenas se você escolher entrar com o Google. O app também carrega as fontes de texto dos
          servidores do Google, e o botão “Como chegar” abre o Google Maps quando você toca nele.
        </li>
        <li>
          <b>OpenStreetMap.</b> As imagens do mapa, a busca de endereços e a busca de locais vêm de serviços do
          OpenStreetMap e da sua comunidade. Quando você busca um endereço, marca um ponto ou procura locais em uma
          área do mapa, o texto buscado ou a posição é enviada a eles.
        </li>
        <li>
          <b>Wikimedia.</b> Algumas fotos de locais são carregadas dos servidores do Wikimedia Commons.
        </li>
        <li>
          <b>Autoridades.</b> Quando houver obrigação legal ou ordem judicial.
        </li>
      </ul>
      <p>
        Ao carregar mapas, fontes e fotos, o seu navegador se conecta a esses serviços, que recebem dados técnicos como
        o seu endereço IP, conforme as políticas de privacidade de cada um.
      </p>

      <h2>5. Transferência para fora do Brasil</h2>
      <p>
        Os serviços acima podem guardar e processar dados em servidores fora do Brasil. Escolhemos fornecedores que
        adotam padrões reconhecidos de segurança e de proteção de dados.
      </p>

      <h2>6. Por quanto tempo guardamos</h2>
      <ul>
        <li>
          <b>Dados da conta:</b> enquanto a conta existir. Depois de um pedido de exclusão, são apagados em até 30 dias.
        </li>
        <li>
          <b>Locais e fotos publicados:</b> enquanto forem úteis para o guia. Ao excluir a sua conta, você pode pedir
          que as suas fotos sejam removidas. As informações do local (endereço e equipamentos) podem continuar no mapa,
          sem ligação com o seu nome.
        </li>
        <li>
          <b>Sessões:</b> até 60 dias. <b>Código de segurança derivado do IP:</b> até 2 dias.{' '}
          <b>Links de confirmação e de nova senha:</b> até 3 dias e até 1 hora.
        </li>
        <li>
          <b>Mensagens de contato:</b> ficam na nossa caixa de e-mail pelo tempo necessário para responder e acompanhar
          o assunto.
        </li>
      </ul>

      <h2>7. Seus direitos</h2>
      <p>A LGPD garante que você pode, a qualquer momento e sem custo:</p>
      <ul>
        <li>confirmar se tratamos dados seus e pedir acesso a eles;</li>
        <li>corrigir dados incompletos, errados ou desatualizados;</li>
        <li>pedir a exclusão da sua conta e dos seus dados;</li>
        <li>pedir uma cópia dos seus dados (portabilidade);</li>
        <li>saber com quem os seus dados foram compartilhados;</li>
        <li>retirar um consentimento que tenha dado e se opor a um tratamento que considere indevido.</li>
      </ul>
      <p>
        Para exercer qualquer um desses direitos, escreva para <Email subject="Meus dados pessoais" />. Respondemos em
        até 15 dias. Você também pode apresentar uma reclamação à{' '}
        <Ext href="https://www.gov.br/anpd">Autoridade Nacional de Proteção de Dados (ANPD)</Ext>.
      </p>

      <h2>8. Crianças e adolescentes</h2>
      <p>
        O cadastro é destinado a maiores de 18 anos, ou a adolescentes com autorização dos responsáveis. Não coletamos
        de propósito dados de crianças. Se você acredita que uma criança criou uma conta, avise para que ela seja
        removida. Fotos em que apareçam crianças identificáveis não são publicadas.
      </p>

      <h2>9. Segurança</h2>
      <p>
        Usamos conexão criptografada (HTTPS), guardamos as senhas apenas em forma de hash e limitamos as tentativas de
        acesso. Nenhum sistema é totalmente seguro. Se houver um incidente que possa trazer risco relevante para você,
        avisaremos você e a ANPD, como a lei determina.
      </p>

      <h2>10. Mudanças nesta política</h2>
      <p>
        Podemos atualizar esta política quando o app mudar. A data no topo mostra a última atualização, e mudanças
        importantes serão avisadas no próprio app.
      </p>
    </>
  )
}

const TOPICS: { title: string; text: string; subject: string }[] = [
  {
    title: 'Corrigir ou sugerir um local',
    text: 'Um lugar mudou, perdeu o equipamento, está no ponto errado do mapa, ou falta um local importante da sua cidade.',
    subject: 'Correção ou sugestão de local',
  },
  {
    title: 'Pedir a remoção de uma foto ou de um conteúdo',
    text: 'Você aparece em uma foto, a foto é sua e foi usada sem autorização, ou há algo ofensivo. Mande o endereço da página do local.',
    subject: 'Remoção de conteúdo',
  },
  {
    title: 'Conta e dados pessoais',
    text: 'Problemas para entrar, pedido de exclusão da conta ou qualquer direito previsto na Política de privacidade.',
    subject: 'Conta e dados pessoais',
  },
  {
    title: 'Parcerias, imprensa e outros assuntos',
    text: 'Grupos de calistenia, prefeituras, reportagens ou qualquer outra conversa sobre o projeto.',
    subject: 'Contato',
  },
]

function ContactForm() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await sendContactMessage(name.trim(), email.trim(), message.trim())
      setSent(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a mensagem agora.')
    } finally {
      setBusy(false)
    }
  }

  if (sent)
    return (
      <div className="info-form info-sent" role="status">
        <h2>Mensagem enviada</h2>
        <p>Obrigado por escrever. A resposta vai chegar no e-mail {email.trim()}.</p>
      </div>
    )

  return (
    <form className="info-form auth-form" onSubmit={submit}>
      <h2>Envie uma mensagem</h2>
      <div className="field">
        <label htmlFor="ct-name" className="label">
          Seu nome
        </label>
        <input id="ct-name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" minLength={2} maxLength={60} required />
      </div>
      <div className="field">
        <label htmlFor="ct-email" className="label">
          Seu e-mail <span className="req">para a resposta</span>
        </label>
        <input id="ct-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" autoComplete="email" maxLength={120} required />
      </div>
      <div className="field">
        <label htmlFor="ct-msg" className="label">
          Mensagem
        </label>
        <textarea id="ct-msg" rows={6} value={message} onChange={(e) => setMessage(e.target.value)} minLength={10} maxLength={2000} required />
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn-primary big" disabled={busy}>
        {busy ? 'Enviando…' : 'Enviar mensagem'}
      </button>
      <p className="small muted">
        Usamos o seu nome e o seu e-mail só para responder. Veja a <a href="#/privacidade">Política de privacidade</a>.
      </p>
    </form>
  )
}

function Contact() {
  // O formulário só aparece quando o app está com o envio de e-mails ligado.
  const { mail } = useSession()
  return (
    <>
      <h1>Contato</h1>
      <p className="info-lead">Achou um erro, quer sugerir um local ou falar sobre o projeto? Escreva para a gente.</p>

      <div className="info-mail">
        <span>E-mail</span>
        <strong>
          <Email subject="Contato" />
        </strong>
        <p>Procuramos responder em até 5 dias úteis.</p>
      </div>

      {mail && <ContactForm />}

      <h2>Sobre o que você pode escrever</h2>
      <ul className="info-topics">
        {TOPICS.map((t) => (
          <li key={t.title}>
            <h3>{t.title}</h3>
            <p>{t.text}</p>
            {SITE.email && (
              <a href={`mailto:${SITE.email}?subject=${encodeURIComponent(t.subject)}`}>Escrever sobre isso</a>
            )}
          </li>
        ))}
      </ul>

      <h2>Quer adicionar um local?</h2>
      <p>
        Não precisa mandar e-mail: <a href="#/novo">adicione direto pelo app</a>, com foto, endereço e o que tem lá.
      </p>
    </>
  )
}

const CONTENT: Record<InfoPage, () => ReactNode> = { about: About, terms: Terms, privacy: Privacy, contact: Contact }

export default function InfoPages({ page }: { page: InfoPage }) {
  // Ao trocar de página pelos links do rodapé, volta para o topo do texto.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page])
  const Content = CONTENT[page]

  return (
    <div className="lp info">
      <header className="lp-top">
        <div className="lp-wrap lp-top-row">
          <a className="lp-brand" href="#/" aria-label="Onde Tem Barra, página inicial">
            <Logo size={24} color="#2BD67B" />
            <span className="wordmark">
              onde tem <b>barra</b>
            </span>
          </a>
          <a className="btn btn-primary lp-top-cta" href="#/mapa">
            Abrir o mapa
          </a>
        </div>
      </header>

      <main className="info-main">
        <article className="info-text">
          <Content />
        </article>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-row">
          <a className="lp-brand" href="#/" aria-label="Onde Tem Barra, página inicial">
            <Logo size={20} color="#2BD67B" />
            <span className="wordmark">
              onde tem <b>barra</b>
            </span>
          </a>
          <InfoLinks current={page} />
        </div>
      </footer>
    </div>
  )
}
