<?php
/**
 * Plugin Name: Assistente IA de Recirculação
 * Plugin URI:  https://github.com/lucasdazeredo/primeiroRepositorioLucas
 * Description: Chat com IA no meio dos artigos: o leitor digita a dúvida, o Claude responde com base na matéria e sugere outros artigos do site. Espaço opcional para anúncio. Protótipo para avaliação.
 * Version:     0.2.0
 * Author:      Lucas
 * License:     MIT
 * Text Domain: assistente-ia-recirculacao
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Assistente_IA_Recirculacao {

	const OPTION_KEY   = 'air_settings';
	const RATE_LIMIT   = 10;   // perguntas por IP por hora
	const MAX_QUESTION = 400;  // caracteres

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
		add_action( 'rest_api_init', array( $this, 'register_rest_routes' ) );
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
			'api_key'        => '',  // chave da API da Anthropic (Claude)
			'model'          => 'claude-opus-4-8',
		);
	}

	public function settings() {
		return wp_parse_args( get_option( self::OPTION_KEY, array() ), $this->defaults() );
	}

	private function ai_enabled( $s = null ) {
		$s = $s ?: $this->settings();
		return ! empty( $s['api_key'] );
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
		$out['api_key']        = sanitize_text_field( $input['api_key'] ?? '' );
		$out['model']          = sanitize_text_field( $input['model'] ?? $out['model'] );
		// Código de anúncio precisa aceitar <script> (AdSense); restrito a admins com unfiltered_html.
		$out['ad_code'] = current_user_can( 'unfiltered_html' ) ? ( $input['ad_code'] ?? '' ) : '';
		return $out;
	}

	public function render_settings_page() {
		$s = $this->settings();
		?>
		<div class="wrap">
			<h1>Assistente IA de Recirculação</h1>
			<p>Chat inserido no meio dos artigos. Com a chave da API configurada, o leitor pode digitar dúvidas e o Claude responde com base na matéria, sugerindo outros artigos do site. Sem a chave, o widget funciona em modo roteiro (apenas sugestões automáticas).</p>
			<form method="post" action="options.php">
				<?php settings_fields( 'air_settings_group' ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row">Ativado</th>
						<td><label><input type="checkbox" name="<?php echo esc_attr( self::OPTION_KEY ); ?>[enabled]" value="1" <?php checked( $s['enabled'], 1 ); ?>> Exibir o widget nos posts</label></td>
					</tr>
					<tr>
						<th scope="row"><label for="air_key">Chave da API (Anthropic)</label></th>
						<td>
							<input id="air_key" type="password" class="regular-text" name="<?php echo esc_attr( self::OPTION_KEY ); ?>[api_key]" value="<?php echo esc_attr( $s['api_key'] ); ?>" autocomplete="off">
							<p class="description">Obtenha em platform.claude.com. Deixe vazio para usar o modo roteiro, sem IA em tempo real.</p>
						</td>
					</tr>
					<tr>
						<th scope="row"><label for="air_model">Modelo</label></th>
						<td>
							<input id="air_model" type="text" class="regular-text" name="<?php echo esc_attr( self::OPTION_KEY ); ?>[model]" value="<?php echo esc_attr( $s['model'] ); ?>">
							<p class="description">Padrão: <code>claude-opus-4-8</code>. Para reduzir custo por pergunta, use <code>claude-haiku-4-5</code>.</p>
						</td>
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
	 * REST: o leitor pergunta, o Claude responde
	 * ------------------------------------------------------------------- */

	public function register_rest_routes() {
		register_rest_route( 'air/v1', '/ask', array(
			'methods'             => 'POST',
			'callback'            => array( $this, 'handle_ask' ),
			'permission_callback' => array( $this, 'ask_permission' ),
			'args'                => array(
				'post_id'  => array( 'required' => true, 'type' => 'integer' ),
				'question' => array( 'required' => true, 'type' => 'string' ),
				'history'  => array( 'required' => false, 'type' => 'array' ),
			),
		) );
	}

	public function ask_permission( $request ) {
		// Nonce REST padrão (funciona também para visitantes deslogados).
		$nonce = $request->get_header( 'X-WP-Nonce' );
		if ( ! $nonce || ! wp_verify_nonce( $nonce, 'wp_rest' ) ) {
			return new WP_Error( 'air_bad_nonce', 'Sessão inválida. Recarregue a página.', array( 'status' => 403 ) );
		}
		return $this->check_rate_limit();
	}

	private function check_rate_limit() {
		$ip    = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
		$key   = 'air_rl_' . md5( $ip );
		$count = (int) get_transient( $key );
		if ( $count >= self::RATE_LIMIT ) {
			return new WP_Error( 'air_rate_limited', 'Muitas perguntas em pouco tempo. Tente novamente mais tarde.', array( 'status' => 429 ) );
		}
		set_transient( $key, $count + 1, HOUR_IN_SECONDS );
		return true;
	}

	public function handle_ask( WP_REST_Request $request ) {
		$s = $this->settings();
		if ( ! $this->ai_enabled( $s ) ) {
			return new WP_Error( 'air_no_key', 'IA não configurada.', array( 'status' => 503 ) );
		}

		$post = get_post( (int) $request['post_id'] );
		if ( ! $post || 'publish' !== $post->post_status ) {
			return new WP_Error( 'air_bad_post', 'Artigo não encontrado.', array( 'status' => 404 ) );
		}

		$question = mb_substr( wp_strip_all_tags( (string) $request['question'] ), 0, self::MAX_QUESTION );
		if ( '' === trim( $question ) ) {
			return new WP_Error( 'air_empty', 'Pergunta vazia.', array( 'status' => 400 ) );
		}

		// Candidatas à recirculação: o modelo escolhe as mais relevantes entre elas.
		$candidates = $this->get_related_posts( $post->ID, 12 );

		$result = $this->ask_claude( $s, $post, $question, $candidates, (array) $request->get_param( 'history' ) );

		if ( is_wp_error( $result ) ) {
			// Falha na IA não deve quebrar a experiência: devolve sugestões mesmo assim.
			return rest_ensure_response( array(
				'answer'      => 'Não consegui responder agora, mas separei matérias que podem ajudar:',
				'suggestions' => array_slice( $candidates, 0, (int) $s['suggestions'] ),
				'ai'          => false,
			) );
		}

		$suggestions = array();
		foreach ( (array) $result['suggestion_indexes'] as $i ) {
			if ( isset( $candidates[ $i ] ) && count( $suggestions ) < (int) $s['suggestions'] ) {
				$suggestions[] = $candidates[ $i ];
			}
		}

		return rest_ensure_response( array(
			'answer'      => $result['answer'],
			'suggestions' => $suggestions,
			'ai'          => true,
		) );
	}

	/**
	 * Chamada à API da Anthropic via wp_remote_post (HTTP nativo do WordPress —
	 * um plugin instalado por zip não carrega dependências do Composer).
	 * Saída estruturada (output_config.format) garante JSON válido.
	 */
	private function ask_claude( $s, $post, $question, $candidates, $history ) {
		$excerpt = mb_substr( wp_strip_all_tags( $post->post_content ), 0, 2000 );

		$catalog = '';
		foreach ( $candidates as $i => $c ) {
			$catalog .= $i . '. ' . $c['title'] . "\n";
		}

		$system = 'Você é o assistente de leitores do site "' . get_bloginfo( 'name' ) . '". '
			. 'Responda em português do Brasil, em no máximo 3 frases curtas e diretas, com base no artigo fornecido. '
			. 'Se a resposta não estiver no artigo nem for de conhecimento geral seguro, diga honestamente que a matéria não traz essa informação. '
			. 'Nunca invente datas, valores ou locais. Não dê aconselhamento jurídico ou médico. '
			. 'Depois, escolha até 3 matérias do catálogo (pelos índices) que mais ajudem esse leitor; se nenhuma for relevante, retorne lista vazia.';

		$user = "ARTIGO ATUAL: {$post->post_title}\n\nTRECHO:\n{$excerpt}\n\nCATÁLOGO DE MATÉRIAS:\n{$catalog}\n";

		// Contexto das últimas trocas (enviado pelo navegador, tratado como não confiável).
		foreach ( array_slice( $history, -3 ) as $h ) {
			$q = mb_substr( wp_strip_all_tags( $h['q'] ?? '' ), 0, self::MAX_QUESTION );
			$a = mb_substr( wp_strip_all_tags( $h['a'] ?? '' ), 0, 600 );
			if ( $q && $a ) {
				$user .= "\nPERGUNTA ANTERIOR: {$q}\nSUA RESPOSTA ANTERIOR: {$a}\n";
			}
		}

		$user .= "\nPERGUNTA DO LEITOR: {$question}";

		$body = array(
			'model'         => $s['model'],
			'max_tokens'    => 1024,
			'system'        => $system,
			'messages'      => array(
				array( 'role' => 'user', 'content' => $user ),
			),
			'output_config' => array(
				'effort' => 'low', // widget interativo: latência importa mais que profundidade
				'format' => array(
					'type'   => 'json_schema',
					'schema' => array(
						'type'                 => 'object',
						'properties'           => array(
							'answer'             => array( 'type' => 'string' ),
							'suggestion_indexes' => array(
								'type'  => 'array',
								'items' => array( 'type' => 'integer' ),
							),
						),
						'required'             => array( 'answer', 'suggestion_indexes' ),
						'additionalProperties' => false,
					),
				),
			),
		);

		$response = wp_remote_post( 'https://api.anthropic.com/v1/messages', array(
			'timeout' => 60,
			'headers' => array(
				'Content-Type'      => 'application/json',
				'x-api-key'         => $s['api_key'],
				'anthropic-version' => '2023-06-01',
			),
			'body'    => wp_json_encode( $body ),
		) );

		if ( is_wp_error( $response ) ) {
			return $response;
		}
		if ( 200 !== wp_remote_retrieve_response_code( $response ) ) {
			return new WP_Error( 'air_api_error', wp_remote_retrieve_body( $response ) );
		}

		$data = json_decode( wp_remote_retrieve_body( $response ), true );

		if ( isset( $data['stop_reason'] ) && 'refusal' === $data['stop_reason'] ) {
			return new WP_Error( 'air_refusal', 'Pergunta recusada.' );
		}

		$text = '';
		foreach ( (array) ( $data['content'] ?? array() ) as $block ) {
			if ( isset( $block['type'] ) && 'text' === $block['type'] ) {
				$text = $block['text'];
				break;
			}
		}

		$parsed = json_decode( $text, true );
		if ( ! is_array( $parsed ) || ! isset( $parsed['answer'] ) ) {
			return new WP_Error( 'air_parse_error', 'Resposta inválida.' );
		}

		return array(
			'answer'             => sanitize_text_field( $parsed['answer'] ),
			'suggestion_indexes' => array_map( 'absint', (array) ( $parsed['suggestion_indexes'] ?? array() ) ),
		);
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
		if ( empty( $related ) && ! $this->ai_enabled( $s ) ) {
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
			'ai'          => $this->ai_enabled( $s ),
			'postId'      => get_the_ID(),
			'endpoint'    => esc_url_raw( rest_url( 'air/v1/ask' ) ),
			'nonce'       => wp_create_nonce( 'wp_rest' ),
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
			<form class="air-input" hidden>
				<input type="text" maxlength="<?php echo (int) self::MAX_QUESTION; ?>" placeholder="Digite sua dúvida sobre este assunto…" aria-label="Sua pergunta">
				<button type="submit" aria-label="Enviar">➤</button>
			</form>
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
		.air-input{display:flex;gap:8px;padding:10px 14px;border-top:1px solid #e6e6f0;background:#fff}
		.air-input input{flex:1;border:1px solid #d5d5e4;border-radius:99px;padding:9px 14px;font-size:15px;font-family:inherit;outline:none}
		.air-input input:focus{border-color:#3b3b98}
		.air-input button{border:none;background:#3b3b98;color:#fff;width:40px;height:40px;border-radius:50%;font-size:15px;cursor:pointer;flex:none}
		.air-input button:disabled{opacity:.5;cursor:default}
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
					var form=w.querySelector('.air-input');
					var input=form.querySelector('input');
					var send=form.querySelector('button');
					var history=[];

					function typing(ms){
						var t=document.createElement('div');
						t.className='air-msg air-msg-bot air-typing';
						t.innerHTML='<i></i><i></i><i></i>';
						box.appendChild(t);
						return t;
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
					function cards(list){
						(list||[]).forEach(function(sug,i){
							setTimeout(function(){
								var a=document.createElement('a');
								a.className='air-card';a.href=sug.url;
								a.textContent=sug.title;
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
								r.remove();o.action();
							});
							r.appendChild(b);
						});
						box.appendChild(r);
					}

					function ask(question){
						user(question);
						input.value='';send.disabled=true;input.disabled=true;
						var t=typing();
						fetch(data.endpoint,{
							method:'POST',
							headers:{'Content-Type':'application/json','X-WP-Nonce':data.nonce},
							body:JSON.stringify({post_id:data.postId,question:question,history:history})
						}).then(function(r){return r.json()}).then(function(res){
							t.remove();
							var answer=(res&&res.answer)||'Não consegui responder agora. Tente novamente.';
							bot(answer);
							cards(res&&res.suggestions);
							history.push({q:question,a:answer});
							if(history.length>3)history.shift();
						}).catch(function(){
							t.remove();
							bot('Tive um problema de conexão. Tente novamente em instantes.');
						}).finally(function(){
							send.disabled=false;input.disabled=false;input.focus();
						});
					}

					form.addEventListener('submit',function(e){
						e.preventDefault();
						var q=input.value.trim();
						if(q)ask(q);
					});

					// Abertura do chat
					var t0=typing();
					setTimeout(function(){
						t0.remove();
						if(data.ai){
							bot('Olá! 👋 Sou a IA do portal. Pode digitar qualquer dúvida sobre este assunto que eu respondo na hora.');
							form.hidden=false;
							replies([{label:'Ver matérias relacionadas 📰',action:function(){
								var t=typing();
								setTimeout(function(){t.remove();bot('Separei estas para você:');cards(data.suggestions)},700);
							}}]);
						}else{
							// Modo roteiro (sem chave de API configurada)
							bot('Olá! 👋 Vi que você está lendo sobre este assunto.');
							setTimeout(function(){
								bot('Separei outras matérias que podem te interessar. Quer ver?');
								replies([
									{label:'Sim, me mostra 👀',action:function(){
										var t=typing();
										setTimeout(function(){t.remove();bot('Aqui estão! É só tocar para abrir:');cards(data.suggestions)},700);
									}},
									{label:'Agora não',action:function(){bot('Sem problemas! Continue a leitura. 😉')}}
								]);
							},1100);
						}
					},800);
				});
			});
		})();
		</script>
		<?php
	}
}

Assistente_IA_Recirculacao::instance();
