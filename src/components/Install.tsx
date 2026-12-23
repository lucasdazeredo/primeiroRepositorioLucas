import { promptInstall, useInstall, type Device } from '../install'
import { Icon } from './Icons'

const SECTION_ID = 'instalar'

const IOS_STEPS = [
  <>
    Abra <b>ondetembarra.com.br</b> no <b>Safari</b>.
  </>,
  <>
    Toque em <b>Compartilhar</b>, o quadrado com uma seta para cima. Se ele não aparecer, toque antes nos
    três pontinhos.
  </>,
  <>
    Role a lista e toque em <b>Adicionar à Tela de Início</b>. Se não achar, toque em <b>Mais</b>.
  </>,
  <>
    Toque em <b>Adicionar</b>. O ícone do Onde Tem Barra aparece junto dos seus outros apps.
  </>,
]

const ANDROID_STEPS = [
  <>
    Abra <b>ondetembarra.com.br</b> no <b>Chrome</b>.
  </>,
  <>
    Toque nos <b>três pontinhos</b>, no canto de cima.
  </>,
  <>
    Toque em <b>Adicionar à tela inicial</b> e depois em <b>Instalar</b>.
  </>,
]

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="lp-install-steps">
      {items.map((s, i) => (
        <li key={i}>
          <span>{i + 1}</span>
          <p>{s}</p>
        </li>
      ))}
    </ol>
  )
}

/** Botão do topo da página: abre o convite do navegador ou leva ao passo a passo. */
export function InstallButton() {
  const { installed, canPrompt } = useInstall()
  if (installed) return null
  const onClick = () => {
    if (canPrompt) promptInstall()
    else document.getElementById(SECTION_ID)?.scrollIntoView({ behavior: 'smooth' })
  }
  return (
    <button className="btn lp-install-btn big" onClick={onClick}>
      <Icon name="download" size={20} /> Instalar o app
    </button>
  )
}

export function InstallSection() {
  const { installed, canPrompt, device } = useInstall()
  if (installed) return null

  const ios = (
    <li key="ios" className="lp-card">
      <h3>No iPhone ou iPad</h3>
      <Steps items={IOS_STEPS} />
      <p className="lp-install-note">
        Abriu este site por dentro do Instagram ou do WhatsApp? Abra antes no Safari, porque ali a opção não
        aparece.
      </p>
    </li>
  )
  const android = (
    <li key="android" className="lp-card">
      <h3>No Android</h3>
      {canPrompt && device !== 'other' ? (
        <>
          <p>Um toque e o app fica na sua tela inicial.</p>
          <button className="btn btn-dark big self-start" onClick={() => promptInstall()}>
            <Icon name="download" size={20} /> Instalar agora
          </button>
        </>
      ) : (
        <Steps items={ANDROID_STEPS} />
      )}
    </li>
  )
  const computer = canPrompt && device === 'other' && (
    <li key="pc" className="lp-card">
      <h3>Neste computador</h3>
      <p>O app abre em uma janela própria, com atalho na área de trabalho.</p>
      <button className="btn btn-dark big self-start" onClick={() => promptInstall()}>
        <Icon name="download" size={20} /> Instalar agora
      </button>
    </li>
  )
  // Quem está no celular vê só as instruções do próprio aparelho.
  const cards: Record<Device, React.ReactNode[]> = {
    ios: [ios],
    android: [android],
    other: [ios, android, computer],
  }

  return (
    <section className="lp-section lp-alt" id={SECTION_ID}>
      <div className="lp-wrap">
        <h2>Instale como app no celular</h2>
        <p className="lp-sub">
          O Onde Tem Barra fica na tela inicial, abre direto no mapa e em tela cheia. É grátis, não ocupa
          quase nada e não precisa de loja de aplicativos.
        </p>
        <ul className={`lp-cards lp-install lp-install-${cards[device].filter(Boolean).length}`}>{cards[device]}</ul>
      </div>
    </section>
  )
}
