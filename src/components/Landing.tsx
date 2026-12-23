import { useMemo } from 'react'
import telaMapa from '../assets/tela-mapa.webp'
import { NO_CITY } from '../types'
import { Icon, Logo, type IconName } from './Icons'
import { InfoLinks } from './InfoPages'
import { InstallButton, InstallSection } from './Install'

interface Props {
  total: number
  /** Cidades com locais e a contagem de cada uma. */
  cities: [name: string, count: number][]
  onPickCity(city: string): void
}

const nf = new Intl.NumberFormat('pt-BR')

const PROBLEMS: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'search',
    title: 'A praça existe, a barra não',
    text: 'Muita academia ao ar livre só tem aparelho de alongamento. Você só descobre que falta a barra fixa quando chega lá.',
  },
  {
    icon: 'alert',
    title: 'Barra baixa, bamba ou enferrujada',
    text: 'Altura que não deixa esticar o corpo, estrutura solta, piso ruim. Um lugar minimamente adequado é mais raro do que parece.',
  },
  {
    icon: 'map',
    title: 'Ninguém sabe indicar',
    text: 'Os mapas comuns mostram a praça, não o equipamento. A dica acaba vindo de um grupo de mensagens ou de andar pelo bairro procurando.',
  },
]

const STEPS: { title: string; text: string }[] = [
  {
    title: 'Escolha a cidade e o bairro',
    text: 'Veja no mapa ou na lista os locais da sua região. Com a localização ligada, os mais próximos aparecem primeiro.',
  },
  {
    title: 'Saiba o que tem antes de sair de casa',
    text: 'Barra fixa, paralelas, barras baixas, iluminação à noite, bebedouro. Com foto ou vista da rua quando houver.',
  },
  {
    title: 'Chegue lá e treine',
    text: 'Um toque em "Como chegar" abre o caminho no aplicativo de mapas do seu celular.',
  },
]

export default function Landing({ total, cities, onPickCity }: Props) {
  const named = useMemo(() => cities.filter(([name]) => name !== NO_CITY), [cities])
  const top = useMemo(() => [...named].sort((a, b) => b[1] - a[1]).slice(0, 10), [named])

  return (
    <div className="lp">
      <header className="lp-top">
        <div className="lp-wrap lp-top-row">
          <a className="lp-brand" href="#/" aria-label="Onde Tem Barra">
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

      <main>
        <section className="lp-hero">
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-text">
              <p className="lp-eyebrow">O mapa de quem treina na rua</p>
              <h1>Achar uma barra boa para treinar não devia ser tão difícil.</h1>
              <p className="lp-lead">
                O Onde Tem Barra reúne barras, paralelas e praças com equipamento em cidades do Brasil,
                separadas por cidade e bairro, mostrando o que cada lugar tem de verdade.
              </p>
              <div className="lp-actions">
                <a className="btn btn-primary big" href="#/mapa">
                  <Icon name="map" size={20} /> Abrir o mapa
                </a>
                <InstallButton />
                {named.length > 0 && (
                  <select
                    className="lp-city"
                    aria-label="Escolha sua cidade"
                    value=""
                    onChange={(e) => e.target.value && onPickCity(e.target.value)}
                  >
                    <option value="">Escolha sua cidade</option>
                    {named.map(([name, n]) => (
                      <option key={name} value={name}>
                        {name} ({n})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {total > 0 && named.length > 0 && (
                <dl className="lp-stats">
                  <div>
                    <dt>{nf.format(total)}</dt>
                    <dd>{total === 1 ? 'local no mapa' : 'locais no mapa'}</dd>
                  </div>
                  <div>
                    <dt>{nf.format(named.length)}</dt>
                    <dd>{named.length === 1 ? 'cidade' : 'cidades'}</dd>
                  </div>
                  <div>
                    <dt>Grátis</dt>
                    <dd>e sem cadastro</dd>
                  </div>
                </dl>
              )}
            </div>
            <div className="lp-phone" aria-hidden="true">
              <img src={telaMapa} alt="" width={390} height={844} />
            </div>
          </div>
        </section>

        <section className="lp-section">
          <div className="lp-wrap">
            <h2>Quem treina na rua conhece o problema</h2>
            <p className="lp-sub">
              Calistenia só precisa do peso do corpo e de uma barra. Nas cidades, o difícil é achar a barra.
            </p>
            <ul className="lp-cards">
              {PROBLEMS.map((p) => (
                <li key={p.title} className="lp-card">
                  <span className="lp-card-icon">
                    <Icon name={p.icon} size={22} />
                  </span>
                  <h3>{p.title}</h3>
                  <p>{p.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lp-section lp-alt">
          <div className="lp-wrap">
            <h2>Como o Onde Tem Barra ajuda</h2>
            <ol className="lp-steps">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <span className="lp-step-n">{i + 1}</span>
                  <div>
                    <h3>{s.title}</h3>
                    <p>{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {top.length > 1 && (
          <section className="lp-section">
            <div className="lp-wrap">
              <h2>Comece pela sua cidade</h2>
              <p className="lp-sub">As cidades com mais locais no mapa hoje.</p>
              <ul className="lp-cities">
                {top.map(([name, n]) => (
                  <li key={name}>
                    <button onClick={() => onPickCity(name)}>
                      <Icon name="pin" size={18} />
                      <span>{name}</span>
                      <b>{nf.format(n)}</b>
                    </button>
                  </li>
                ))}
              </ul>
              <a className="lp-more" href="#/lista">
                Ver todas as cidades <Icon name="chevron" size={16} />
              </a>
            </div>
          </section>
        )}

        <InstallSection />

        <section className="lp-section lp-cta">
          <div className="lp-wrap">
            <div className="lp-cta-box">
            <div>
              <h2>Conhece um lugar que não está no mapa?</h2>
              <p>
                Crie sua conta e adicione com foto, endereço e o que tem lá. Depois de uma conferência
                rápida, o local aparece no mapa para todo mundo.
              </p>
            </div>
            <a className="btn btn-primary big" href="#/novo">
              <Icon name="plus" size={20} /> Adicionar local
            </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-row">
          <span className="lp-brand">
            <Logo size={20} color="#2BD67B" />
            <span className="wordmark">
              onde tem <b>barra</b>
            </span>
          </span>
          <InfoLinks />
        </div>
        <div className="lp-wrap">
          <p className="lp-foot-note">
            Mapas e parte dos locais:{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              colaboradores do OpenStreetMap
            </a>
            .
          </p>
        </div>
      </footer>
    </div>
  )
}
