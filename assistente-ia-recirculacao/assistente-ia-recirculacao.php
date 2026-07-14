<?php
/**
 * Plugin Name: Assistente IA de Recirculação
 * Plugin URI:  https://github.com/lucasdazeredo/primeiroRepositorioLucas
 * Description: Insere um assistente em formato de chat no meio dos artigos, sugerindo outras matérias do site (recirculação) com espaço opcional para anúncio. Protótipo para avaliação.
 * Version:     0.1.0
 * Author:      Lucas
 * License:     MIT
 * Text Domain: assistente-ia-recirculacao
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Assistente_IA_Recirculacao {

	const OPTION_KEY = 'air_settings';

	private static $instance = null;
	private $widget_rendered = false;

	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	private function __construct() {
		add_filter( 'the_content', array( $this, 'inject_widget' ), 20 );
		add_action( 'admin_menu', array( $this, 'add_settings_page' ) );
		add_action( 'admin_init', array( $this, 'register_settings' ) );
	}

	/* ---------------------------------------------------------------------
	 * Configurações
	 * ------------------------------------------------------------------- */

	public function defaults() {
		return array(
			'enabled'        => 1,
			'assistant_name' => 'Assistente do Portal',
			'paragraph'      => 3,   // insere após o N-ésimo parágrafo
			'suggestions'    => 3,   // quantidade de matérias sugeridas
			'ad_code'        => '',  // bloco AdSense/HTML exibido dentro do widget
		);
	}

	public function settings() {
		return wp_parse_args( get_option( self::OPTION_KEY, array() ), $this->defaults() );
	}

	public function add_settings_page() {
		add_options_page(
			'Assistente IA',
			'Assistente IA',
			'manage_options',
			'assistente-ia-recirculacao',
			array( $this, 'render_settings_page' )
		);
	}

	public function register_settings() {
		register_setting( 'air_settings_group', self::OPTION_KEY, array( $this, 'sanitize_settings' ) );
	}

	public function sanitize_settings( $input ) {
		$out                   = $this->defaults();
		$out['enabled']        = empty( $input['enabled'] ) ? 0 : 1;
		$out['assistant_name'] = sanitize_text_field( $input['assistant_name'] ?? $out['assistant_name'] );
		$out['paragraph']      = max( 1, absint( $input['paragraph'] ?? $out['paragraph'] ) );
		$out['suggestions']    = min( 6, max( 1, absint( $input['suggestions'] ?? $out['suggestions'] ) ) );
		// Código de anúncio precisa aceitar <script> (AdSense); restrito a admins com unfiltered_html.
		$out['ad_code'] = current_user_can( 'unfiltered_html' ) ? ( $input['ad_code'] ?? '' ) : '';
		return $out;
	}

	public function render_settings_page() {
		$s = $this->settings();
		?>
		<div class="wrap">
			<h1>Assistente IA de Recirculação</h1>
			<p>Widget em formato de chat inserido no meio dos artigos, sugerindo outras matérias do site.</p>
			<form method="post" action="options.php">
				<?php settings_fields( 'air_settings_group' ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row">Ativado</th>
						<td><label><input type="checkbox" name="<?php echo esc_attr( self::OPTION_KEY ); ?>[enabled]" value="1" <?php checked( $s['enabled'], 1 ); ?>> Exibir o widget nos posts</label></td>
					</tr>
					<tr>
						<th scope="row"><label for="air_name">Nome do assistente</label></th>
						<td><input id="air_name" type="text" class="regular-text" name="<?php echo esc_attr( self::OPTION_KEY ); ?>[assistant_name]" value="<?php echo esc_attr( $s['assistant_name'] ); ?>"></td>
					</tr>
					<tr>
						<th scope="row"><label for="air_par">Inserir após o parágrafo</label></th>
						<td><input id="air_par" type="number" min="1" name="<?php echo esc_attr( self::OPTION_KEY ); ?>[paragraph]" value="<?php echo esc_attr( $s['paragraph'] ); ?>"></td>
					</tr>
					<tr>
						<th scope="row"><label for="air_sug">Matérias sugeridas</label></th>
						<td><input id="air_sug" type="number" min="1" max="6" name="<?php echo esc_attr( self::OPTION_KEY ); ?>[suggestions]" value="<?php echo esc_attr( $s['suggestions'] ); ?>"></td>
					</tr>
					<tr>
						<th scope="row"><label for="air_ad">Código do anúncio (opcional)</label></th>
						<td>
							<textarea id="air_ad" rows="6" class="large-text code" name="<?php echo esc_attr( self::OPTION_KEY ); ?>[ad_code]"><?php echo esc_textarea( $s['ad_code'] ); ?></textarea>
							<p class="description">Cole aqui o bloco do AdSense (ou outro HTML). Se vazio, nenhum anúncio é exibido dentro do widget.</p>
						</td>
					</tr>
				</table>
				<?php submit_button(); ?>
			</form>
		</div>
		<?php
	}

	/* ---------------------------------------------------------------------
	 * Matérias relacionadas
	 * ------------------------------------------------------------------- */

	/**
	 * Busca posts relacionados: primeiro por tags, depois por categoria,
	 * completando com posts recentes se necessário.
	 */
	private function get_related_posts( $post_id, $limit ) {
		$found   = array();
		$exclude = array( $post_id );

		$queries = array();

		$tag_ids = wp_get_post_tags( $post_id, array( 'fields' => 'ids' ) );
		if ( ! empty( $tag_ids ) ) {
			$queries[] = array( 'tag__in' => $tag_ids );
		}

		$cat_ids = wp_get_post_categories( $post_id );
		if ( ! empty( $cat_ids ) ) {
			$queries[] = array( 'category__in' => $cat_ids );
		}

		$queries[] = array(); // fallback: mais recentes

		foreach ( $queries as $extra ) {
			if ( count( $found ) >= $limit ) {
				break;
			}
			$q = new WP_Query( array_merge( array(
				'post_type'           => 'post',
				'post_status'         => 'publish',
				'posts_per_page'      => $limit - count( $found ),
				'post__not_in'        => $exclude,
				'ignore_sticky_posts' => true,
				'no_found_rows'       => true,
			), $extra ) );

			foreach ( $q->posts as $p ) {
				$found[]   = array(
					'title' => get_the_title( $p ),
					'url'   => get_permalink( $p ),
				);
				$exclude[] = $p->ID;
			}
		}

		return $found;
	}

	/* ---------------------------------------------------------------------
	 * Injeção no conteúdo
	 * ------------------------------------------------------------------- */

	public function inject_widget( $content ) {
		$s = $this->settings();

		if ( ! $s['enabled'] || $this->widget_rendered ) {
			return $content;
		}
		if ( ! is_single() || ! in_the_loop() || ! is_main_query() ) {
			return $content;
		}

		$related = $this->get_related_posts( get_the_ID(), (int) $s['suggestions'] );
		if ( empty( $related ) ) {
			return $content;
		}

		$widget = $this->widget_html( $s, $related );

		// Insere após o N-ésimo parágrafo; se o post for curto, anexa ao final.
		$parts    = preg_split( '/(<\/p>)/i', $content, -1, PREG_SPLIT_DELIM_CAPTURE );
		$rebuilt  = '';
		$p_count  = 0;
		$inserted = false;

		foreach ( $parts as $part ) {
			$rebuilt .= $part;
			if ( 0 === strcasecmp( $part, '</p>' ) ) {
				$p_count++;
				if ( ! $inserted && $p_count === (int) $s['paragraph'] ) {
					$rebuilt .= $widget;
					$inserted = true;
				}
			}
		}
		if ( ! $inserted ) {
			$rebuilt .= $widget;
		}

		$this->widget_rendered = true;
		return $rebuilt;
	}

	private function widget_html( $s, $related ) {
		$payload = array(
			'name'        => $s['assistant_name'],
			'suggestions' => $related,
		);

		ob_start();
		$this->print_assets_once();
		?>
		<div class="air-widget" data-air='<?php echo esc_attr( wp_json_encode( $payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) ); ?>'>
			<div class="air-header">
				<span class="air-avatar" aria-hidden="true">✦</span>
				<span class="air-title"><?php echo esc_html( $s['assistant_name'] ); ?></span>
				<span class="air-badge">IA</span>
			</div>
			<div class="air-messages" aria-live="polite"></div>
			<?php if ( ! empty( $s['ad_code'] ) ) : ?>
				<div class="air-ad">
					<span class="air-ad-label">Publicidade</span>
					<?php echo $s['ad_code']; // phpcs:ignore WordPress.Security.EscapeOutput -- bloco de anúncio configurado pelo admin (exige unfiltered_html). ?>
				</div>
			<?php endif; ?>
		</div>
		<?php
		return ob_get_clean();
	}

	/**
	 * CSS/JS embutidos junto ao primeiro widget da página.
	 * Protótipo: em produção, mover para arquivos enfileirados via wp_enqueue_*.
	 */
	private function print_assets_once() {
		static $printed = false;
		if ( $printed ) {
			return;
		}
		$printed = true;
		?>
		<style>
		.air-widget{margin:28px 0;border:1px solid #e2e2ea;border-radius:14px;background:#fafaff;font-family:inherit;overflow:hidden}
		.air-header{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#3b3b98;color:#fff;font-size:14px;font-weight:600}
		.air-avatar{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:rgba(255,255,255,.2)}
		.air-badge{margin-left:auto;font-size:10px;letter-spacing:.08em;background:rgba(255,255,255,.25);padding:2px 8px;border-radius:99px}
		.air-messages{padding:14px;display:flex;flex-direction:column;gap:10px;min-height:60px}
		.air-msg{max-width:85%;padding:9px 13px;border-radius:12px;font-size:15px;line-height:1.45;animation:airIn .25s ease}
		.air-msg-bot{background:#fff;border:1px solid #e6e6f0;border-bottom-left-radius:4px;align-self:flex-start}
		.air-msg-user{background:#3b3b98;color:#fff;border-bottom-right-radius:4px;align-self:flex-end}
		.air-typing{display:inline-flex;gap:4px;padding:12px 14px}
		.air-typing i{width:7px;height:7px;border-radius:50%;background:#b9b9d0;animation:airBlink 1s infinite}
		.air-typing i:nth-child(2){animation-delay:.15s}.air-typing i:nth-child(3){animation-delay:.3s}
		.air-replies{display:flex;flex-wrap:wrap;gap:8px;padding:0 14px 6px}
		.air-replies button{border:1px solid #3b3b98;background:#fff;color:#3b3b98;border-radius:99px;padding:7px 14px;font-size:14px;cursor:pointer}
		.air-replies button:hover{background:#3b3b98;color:#fff}
		.air-card{display:block;background:#fff;border:1px solid #e6e6f0;border-left:4px solid #3b3b98;border-radius:10px;padding:10px 12px;margin:2px 0;font-size:14.5px;font-weight:600;color:#22223b;text-decoration:none;align-self:stretch;animation:airIn .25s ease}
		.air-card small{display:block;font-weight:400;color:#3b3b98;margin-top:2px}
		.air-card:hover{border-color:#3b3b98;box-shadow:0 2px 8px rgba(59,59,152,.12)}
		.air-ad{border-top:1px dashed #d5d5e4;padding:10px 14px;text-align:center}
		.air-ad-label{display:block;font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#9a9ab0;margin-bottom:6px}
		@keyframes airIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
		@keyframes airBlink{0%,80%,100%{opacity:.3}40%{opacity:1}}
		@media (prefers-reduced-motion:reduce){.air-msg,.air-card{animation:none}}
		</style>
		<script>
		(function(){
			function ready(fn){document.readyState!=='loading'?fn():document.addEventListener('DOMContentLoaded',fn)}
			ready(function(){
				document.querySelectorAll('.air-widget').forEach(function(w){
					var data;
					try{data=JSON.parse(w.getAttribute('data-air'))}catch(e){return}
					var box=w.querySelector('.air-messages');

					function typing(cb,ms){
						var t=document.createElement('div');
						t.className='air-msg air-msg-bot air-typing';
						t.innerHTML='<i></i><i></i><i></i>';
						box.appendChild(t);
						setTimeout(function(){t.remove();cb()},ms||900);
					}
					function bot(text){
						var m=document.createElement('div');
						m.className='air-msg air-msg-bot';m.textContent=text;
						box.appendChild(m);
					}
					function user(text){
						var m=document.createElement('div');
						m.className='air-msg air-msg-user';m.textContent=text;
						box.appendChild(m);
					}
					function cards(){
						data.suggestions.forEach(function(s,i){
							setTimeout(function(){
								var a=document.createElement('a');
								a.className='air-card';a.href=s.url;
								a.textContent=s.title;
								var sm=document.createElement('small');
								sm.textContent='Ler matéria →';
								a.appendChild(sm);
								box.appendChild(a);
							},i*350);
						});
					}
					function replies(opts){
						var r=document.createElement('div');
						r.className='air-replies';
						opts.forEach(function(o){
							var b=document.createElement('button');
							b.type='button';b.textContent=o.label;
							b.addEventListener('click',function(){
								r.remove();user(o.label);
								typing(o.action,700);
							});
							r.appendChild(b);
						});
						w.insertBefore(r,w.querySelector('.air-ad'));
					}

					// Roteiro do chat (protótipo, sem chamada de IA em tempo real).
					typing(function(){
						bot('Olá! 👋 Vi que você está lendo sobre este assunto.');
						typing(function(){
							bot('Separei outras matérias que podem te interessar. Quer ver?');
							replies([
								{label:'Sim, me mostra 👀',action:function(){bot('Aqui estão! É só tocar para abrir:');cards()}},
								{label:'Agora não',action:function(){bot('Sem problemas! Continue a leitura. 😉')}}
							]);
						},1100);
					},800);
				});
			});
		})();
		</script>
		<?php
	}
}

Assistente_IA_Recirculacao::instance();
