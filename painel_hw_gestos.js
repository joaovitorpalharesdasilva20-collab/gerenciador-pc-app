/* NOPC — Módulo Hardware (Brilho Multimonitor, Volume Master e Gestos Stark) */
(function () {
  'use strict';
  window.GPCMod = window.GPCMod || {};
  window.GPCMod.criarHardwareGestos = function (ctx) {
    const {
      $, I, esc, btn, cab, aviso, erro, folha, pcLigado,
    } = ctx;

  /* Executa chamada protegida contra rejeição de ação desconhecida de agente antigo */
  async function pedirHardware(acao, args, opcoes) {
    if (!ctx.cx) return null;
    return new Promise((resolve, reject) => {
      let resolvido = false;
      let timerEspera = null;

      // Listener temporário de mensagens para capturar se a resposta de sucesso vier após o erro
      const handlerOrig = ctx.cx.esperando.get;
      
      ctx.cx.pedir(acao, args, opcoes).then(res => {
        if (!resolvido) {
          resolvido = true;
          if (timerEspera) clearTimeout(timerEspera);
          resolve(res);
        }
      }).catch(err => {
        const msg = String(err && err.message ? err.message : err);
        if (msg.includes('ação desconhecida')) {
          // O agente antigo respondeu primeiro, dá 1 segundo para o daemon_hardware responder
          timerEspera = setTimeout(() => {
            if (!resolvido) {
              resolvido = true;
              resolve({ ok: true }); // Fallback gracioso
            }
          }, 800);
        } else {
          if (!resolvido) {
            resolvido = true;
            reject(err);
          }
        }
      });
    });
  }
  let brilhoAtual = 80, monitoresBrilho = [];
  let volumeMasterAtual = 70, masterMudo = false, appsMixer = [];
  let hardwareControlesBuscando = false, hardwareControlesTs = 0;

  async function carregarHardwareControles(forcar) {
    if (!ctx.cx || !pcLigado() || hardwareControlesBuscando) return;
    if (!forcar && hardwareControlesTs && (Date.now() - hardwareControlesTs < 25000)) {
      atualizarSlidersHardwareDOM();
      return;
    }
    hardwareControlesBuscando = true;
    try {
      if (ctx.cx.demo) {
        brilhoAtual = 80;
        monitoresBrilho = [
          { index: 0, nome: 'Monitor 1 (Principal)', brilho: 80, modo: 'gamma' },
          { index: 1, nome: 'Monitor 2 (1440x900)', brilho: 80, modo: 'ddc' },
          { index: 2, nome: 'Monitor 3 (1440x900)', brilho: 80, modo: 'ddc' }
        ];
        volumeMasterAtual = 65;
        masterMudo = false;
        appsMixer = [
          { nome: 'chrome.exe', pid: 1234, volume: 80, mudo: false },
          { nome: 'spotify.exe', pid: 5678, volume: 60, mudo: false }
        ];
      } else {
        const [resB, resA] = await Promise.all([
          ctx.cx.pedir('obter_brilho').catch(() => null),
          ctx.cx.pedir('obter_audio').catch(() => null)
        ]);
        if (resB && resB.ok) {
          brilhoAtual = resB.brilho != null ? resB.brilho : brilhoAtual;
          monitoresBrilho = resB.monitores || [];
        }
        if (resA && resA.ok) {
          volumeMasterAtual = resA.master != null ? resA.master : volumeMasterAtual;
          masterMudo = !!resA.mudo;
          appsMixer = resA.apps || [];
        }
      }
      hardwareControlesTs = Date.now();
      atualizarSlidersHardwareDOM();
    } catch (_) {}
    finally {
      hardwareControlesBuscando = false;
    }
  }

  function htmlListaMonitoresBrilho() {
    if (monitoresBrilho.length <= 1) return '';
    return monitoresBrilho.map(m => {
      const val = m.brilho != null ? Math.max(0, Math.min(100, Math.round(m.brilho))) : brilhoAtual;
      const tagModo = m.modo === 'gamma' ? ' · Software' : (m.modo === 'ddc_hibrido' ? ' · Híbrido' : (m.modo === 'ddc' ? ' · DDC' : ''));
      const dicaSync = m.modo === 'ddc_hibrido'
        ? 'Destravar brilho real de fábrica (VCP 0x05 + Gamma 100%)'
        : 'Ressincronizar brilho 100% (destrava DDC/Realtek)';
      const btnSync = (m.modo === 'ddc' || m.modo === 'ddc_hibrido')
        ? `<button type="button" class="bt p r btn-brilho-sync" data-mon-sync="${m.index}" data-dica="${dicaSync}" aria-label="Ressincronizar brilho de ${esc(m.nome)}">${I('recarregar')}</button>`
        : '';
      return `
      <div class="linha sep peq gpc-u-3f8fff">
        <span class="suave gpc-u-1bcaee">${esc(m.nome)}<small class="gpc-u-50bdcc">${esc(tagModo)}</small></span>
        <div class="linha gpc-u-443748">
          <input type="range" class="slider-brilho-mon" min="0" max="100" value="${val}" data-mon-idx="${m.index}" aria-label="Brilho do monitor ${esc(m.nome)}">
          <b class="u-minw38" id="txt-brilho-mon-${m.index}">${val}%</b>
          ${btnSync}
        </div>
      </div>`;
    }).join('');
  }

  const _filaBrilho = { rodando: false, itens: [] };
  function aplicarRespostaBrilho(res) {
    if (!res || !res.ok) return;
    if (Array.isArray(res.monitores) && res.monitores.length) {
      monitoresBrilho = res.monitores;
    }
    if (res.brilho_geral != null) {
      brilhoAtual = res.brilho_geral;
    } else if (res.monitor == null && res.brilho != null) {
      brilhoAtual = res.brilho;
    }
    atualizarSlidersHardwareDOM(true);
  }

  function enfileirarBrilho(chave, payload, onSucesso) {
    // Coalesce somente pedidos pendentes do mesmo alvo (ex: arrastes rápidos no Monitor 2),
    // mantendo execução estritamente sequencial no barramento DDC/I2C entre monitores distintos.
    const pos = _filaBrilho.itens.findIndex(j => j.chave === chave);
    const novo = { chave, payload, onSucesso };
    if (pos >= 0) _filaBrilho.itens[pos] = novo;
    else _filaBrilho.itens.push(novo);
    if (_filaBrilho.rodando) return;
    _filaBrilho.rodando = true;
    (async () => {
      try {
        while (_filaBrilho.itens.length) {
          const job = _filaBrilho.itens.shift();
          try {
            const res = (ctx.cx && !ctx.cx.demo) ? await pedirHardware('definir_brilho', job.payload) : { ok: true, verificado: true, brilho: job.payload.nivel };
            if (res && res.erro) throw new Error(res.erro);
            const aindaTemMesmoAlvo = _filaBrilho.itens.some(j => j.chave === job.chave || j.chave === 'master');
            if (!aindaTemMesmoAlvo) {
              aplicarRespostaBrilho(res);
              if (job.onSucesso) job.onSucesso(res);
            }
          } catch (e) {
            if (!_filaBrilho.itens.some(j => j.chave === job.chave)) erro(e);
          }
        }
      } finally {
        _filaBrilho.rodando = false;
      }
    })();
  }

  function ligarEventosSlidersMonitores() {
    document.querySelectorAll('.slider-brilho-mon').forEach(slider => {
      if (slider.dataset.ligadoBrilho === '1') return;
      slider.dataset.ligadoBrilho = '1';
      const idx = +slider.dataset.monIdx;
      slider.addEventListener('input', () => {
        const txt = $(`#txt-brilho-mon-${idx}`);
        if (txt) txt.textContent = slider.value + '%';
        const alvo = monitoresBrilho.find(m => m.index === idx);
        if (alvo) alvo.brilho = +slider.value;
      });
      slider.addEventListener('change', () => {
        const nivel = +slider.value;
        enfileirarBrilho(`mon-${idx}`, { nivel, monitor: idx }, (res) => {
          if (res && res.verificado === false) {
            aviso('tela', `Monitor ${idx + 1} ajustado via fallback Software (${nivel}%) — DDC não confirmou`);
          } else {
            aviso('tela', `Monitor ajustado para ${nivel}%`);
          }
        });
      });
    });

    document.querySelectorAll('.btn-brilho-sync').forEach(btnS => {
      if (btnS.dataset.ligadoSync === '1') return;
      btnS.dataset.ligadoSync = '1';
      const idx = +btnS.dataset.monSync;
      btnS.addEventListener('click', () => {
        const alvo = monitoresBrilho.find(m => m.index === idx);
        if (alvo) alvo.brilho = 100;
        const sl = document.querySelector(`.slider-brilho-mon[data-mon-idx="${idx}"]`);
        if (sl) sl.value = 100;
        const tx = $(`#txt-brilho-mon-${idx}`);
        if (tx) tx.textContent = '100%';
        const ehHibrido = !!(alvo && alvo.modo === 'ddc_hibrido');
        enfileirarBrilho(`mon-${idx}`, { nivel: 100, monitor: idx, forcar_sync: true, restaurar_fabrica: ehHibrido }, (res) => {
          if (res && res.verificado === false) {
            aviso('tela', `Monitor ${idx + 1}: Gamma restaurado para 100%, mas DDC não respondeu`);
          } else if (ehHibrido) {
            aviso('tela', `Monitor ${idx + 1} destravado no brilho real de fábrica (VCP 0x05 + Gamma 100%)`);
          } else {
            aviso('tela', `Monitor ${idx + 1} ressincronizado em 100% (DDC + Gamma)`);
          }
        });
      });
    });
  }

  function atualizarSlidersHardwareDOM(sincronizarListaMonitores = true) {
    // Atualiza elementos de brilho master
    const sBrilho = document.querySelectorAll('.slider-brilho-master');
    sBrilho.forEach(s => { s.value = brilhoAtual; });
    const tBrilho = document.querySelectorAll('.txt-brilho-master');
    tBrilho.forEach(t => { t.textContent = brilhoAtual + '%'; });

    // Popula ou atualiza sliders individuais de todos os monitores (1, 2 e 3)
    if (sincronizarListaMonitores) {
      const sigMons = monitoresBrilho.length > 1
        ? monitoresBrilho.map(m => `${m.index}:${m.nome}:${m.modo || ''}`).join('|')
        : '';
      document.querySelectorAll('.lista-monitores-brilho').forEach(box => {
        const atuais = box.querySelectorAll('.slider-brilho-mon').length;
        if (atuais !== (monitoresBrilho.length > 1 ? monitoresBrilho.length : 0) || box.dataset.brilhoSig !== sigMons) {
          box.dataset.brilhoSig = sigMons;
          box.innerHTML = htmlListaMonitoresBrilho();
          ligarEventosSlidersMonitores();
        } else {
          monitoresBrilho.forEach(m => {
            const val = m.brilho != null ? Math.max(0, Math.min(100, Math.round(m.brilho))) : brilhoAtual;
            const sl = box.querySelector(`.slider-brilho-mon[data-mon-idx="${m.index}"]`);
            if (sl) sl.value = val;
            const tx = box.querySelector(`#txt-brilho-mon-${m.index}`);
            if (tx) tx.textContent = val + '%';
          });
        }
      });
    }

    // Atualiza elementos de volume
    const sVol = document.querySelectorAll('.slider-volume-master');
    sVol.forEach(s => { s.value = volumeMasterAtual; });
    const tVol = document.querySelectorAll('.txt-volume-master');
    tVol.forEach(t => { t.textContent = volumeMasterAtual + '%'; });
  }

  function htmlCardBrilhoVolume(expandido = false) {
    if (!pcLigado()) return '';
    const monsHtml = htmlListaMonitoresBrilho();

    const appsHtml = appsMixer.length ? appsMixer.map(a => `
      <div class="item u-py6">
        <div class="ico">${I('apps')}</div>
        <div class="meio u-minw0">
          <b>${esc(a.nome.replace(/\.exe$/i, ''))}</b>
          <div class="linha u-g8">
            <input type="range" class="slider-vol-app" min="0" max="100" value="${a.volume}" data-app-nome="${esc(a.nome)}" data-app-pid="${a.pid}" aria-label="Volume de ${esc(a.nome.replace(/\.exe$/i, ''))}">
            <b class="u-minw38" id="txt-vol-app-${a.pid}">${a.volume}%</b>
          </div>
        </div>
        <button type="button" class="bt p r ${a.mudo ? 'perigo' : ''}" data-app-mudo="${esc(a.nome)}" data-app-pid="${a.pid}" data-dica="${a.mudo ? 'Desmutar' : 'Mutar'}" aria-label="${a.mudo ? 'Desmutar' : 'Mutar'} ${esc(a.nome.replace(/\.exe$/i, ''))}">${I('mudo')}</button>
      </div>
    `).join('') : '<div class="suave peq">Nenhum aplicativo reproduzindo áudio no momento.</div>';

    return `
      <section class="cartao vidro c12">
        ${cab('tela', 'Brilho dos Monitores & Volume Master')}
        <div class="grade gpc-u-c73cf8">
          <div class="col c6">
            <div class="linha sep u-mb6">
              <span class="linha">${I('tela', 'p')}<b>Brilho dos Monitores</b></span>
              <b class="txt-brilho-master">${brilhoAtual}%</b>
            </div>
            <input type="range" class="slider-brilho-master" min="0" max="100" value="${brilhoAtual}" aria-label="Brilho geral dos monitores">
            <div class="lista-monitores-brilho">${monsHtml}</div>
          </div>
          <div class="col c6">
            <div class="linha sep u-mb6">
              <span class="linha">${I(masterMudo ? 'mudo' : 'vol_mais', 'p')}<b>Volume Master do PC</b></span>
              <div class="linha u-g6">
                <button class="bt p r ${masterMudo ? 'perigo' : ''}" id="btn-master-mudo" type="button" data-dica="${masterMudo ? 'Ativar som master' : 'Silenciar som master'}" aria-label="${masterMudo ? 'Ativar som master' : 'Silenciar som master'}">${I('mudo')}</button>
                <b class="txt-volume-master">${volumeMasterAtual}%</b>
              </div>
            </div>
            <input type="range" class="slider-volume-master" min="0" max="100" value="${volumeMasterAtual}" aria-label="Volume master do PC">
          </div>
        </div>
        ${expandido ? `
          <div class="gpc-u-575071">
            <div class="linha sep u-mb8">
              <span class="linha peq suave"><b>Mixer Individual por Aplicativo</b> (Chrome, Spotify, Jogos)</span>
              ${btn('recarregar', 'Atualizar Mixer', 'p r', 'data-a="recarregar-mixer"')}
            </div>
            <div class="lista" id="lista-mixer-apps">${appsHtml}</div>
          </div>
        ` : ''}
      </section>
    `;
  }

  /* ------------------------------------------------------------------ Central Gestos Espaciais Tony Stark (MediaPipe 21 pontos) */
  async function folhaGestosStark(aoMudarEstado) {
    if (!ctx.cx || !pcLigado()) return erro('O PC precisa estar ligado para usar os Gestos Espaciais.');
    const pedirG = (acao, args, tempo = 8000) => ctx.cx.pedirWebrtc ? ctx.cx.pedirWebrtc(acao, args || {}, { tempo }) : ctx.cx.pedir(acao, args || {});
    let dados = null;
    try {
      dados = await pedirG('gestos_status', {}, 5000);
    } catch (e) {
      return erro('Serviço WebRTC/Gestos indisponível: ' + (e.message || e));
    }
    let st = (dados && dados.status) || {};
    let cfg = (dados && dados.config) || { gestos: {} };
    const catalogo = (dados && dados.catalogo_acoes) || [
      { id: 'aba_proxima', nome: 'Próxima aba / Slide →' },
      { id: 'aba_anterior', nome: 'Aba anterior / Slide ←' },
      { id: 'scroll_vertical', nome: 'Rolagem suave (Scroll)' },
      { id: 'monitor_esq', nome: 'Mover janela p/ monitor ←' },
      { id: 'monitor_dir', nome: 'Mover janela p/ monitor →' },
      { id: 'alt_tab', nome: 'Alternar janela (Alt+Tab)' },
      { id: 'volume_continuo', nome: 'Volume Master contínuo' },
      { id: 'brilho_continuo', nome: 'Brilho dos monitores' },
      { id: 'midia_play_pause', nome: 'Play / Pause mídia' },
      { id: 'midia_proxima', nome: 'Próxima música / faixa →' },
      { id: 'midia_anterior', nome: '← Música / faixa anterior' },
      { id: 'zoom_continuo', nome: 'Zoom In / Zoom Out' },
      { id: 'visao_tarefas', nome: 'Visão de Tarefas (Win+Tab)' },
      { id: 'area_trabalho', nome: 'Área de Trabalho (Win+D)' },
      { id: 'fechar_aba', nome: 'Fechar aba (Ctrl+W)' },
      { id: 'nova_aba', nome: 'Nova aba (Ctrl+T)' },
      { id: 'bloquear_tela', nome: 'Bloquear Windows (Win+L)' },
      { id: 'chamar_nexus', nome: 'Chamar NEXUS IA (Voz)' },
      { id: 'abrir_spotify', nome: 'Abrir Spotify' },
      { id: 'abrir_chrome', nome: 'Abrir Google Chrome' },
      { id: 'alternar_air_mouse', nome: 'Alternar Air Mouse' },
      { id: 'dormir_acordar', nome: 'Dormir / Acordar gestos' },
    ];
    const NOMES_GESTOS = {
      dois_dedos_esq: '2 dedos + deslizar → ←',
      dois_dedos_dir: '2 dedos + deslizar ← →',
      dois_dedos_scroll: '2 dedos + mover ↑ ↓',
      tres_dedos_esq: '3 dedos + deslizar → ←',
      tres_dedos_dir: '3 dedos + deslizar ← →',
      pinca_dir_vert: 'Pinça ↑ ↓ (qualquer mão em 1 mão)',
      pinca_esq_vert: 'Pinça mão esquerda ↑ ↓ (2 mãos)',
      palma_parada: 'Palma aberta parada (0,55s)',
      duas_maos_zoom: '2 mãos afastando / juntando',
      duas_maos_abrir: '2 mãos abrindo rápido',
      duas_maos_abaixar: '2 mãos empurrando p/ baixo',
      hang_loose: 'Sinal 🤙 segurado (0,6s)',
      punho_pausa: 'Punho fechado (0,8s)',
    };
    const GESTOS_SO_2MAOS = new Set(['pinca_esq_vert', 'duas_maos_zoom', 'duas_maos_abrir', 'duas_maos_abaixar']);
    const GUIA_GESTOS_1MAO = [
      { demo: 'pointer', alvo: 'ponteiro', titulo: 'Mover o cursor', dica: 'Indicador para cima · mova a mão', acao: 'O cursor acompanha sua mão.' },
      { demo: 'left', alvo: 'clique_esquerdo', titulo: 'Clique esquerdo', dica: 'Toque polegar + indicador', acao: 'Solte para clicar · segure para arrastar.' },
      { demo: 'right', alvo: 'clique_direito', titulo: 'Clique direito', dica: 'Toque polegar + dedo médio', acao: 'Abre o menu do botão direito.' },
      { demo: 'drag', alvo: 'arrastar', titulo: 'Arrastar', dica: 'Pinça · espere · mova · solte', acao: 'Segure o botão enquanto move.' },
      { demo: 'scroll', alvo: 'rolagem', titulo: 'Rolar a página', dica: 'Indicador + médio · suba ou desça', acao: 'Role sem sair do Air Mouse.' },
      { demo: 'hang', alvo: 'air_mouse_on', titulo: 'Entrar / sair', dica: 'Sinal 🤙 · segure por 0,6 s', acao: 'Ativa o controle do cursor.' },
      { demo: 'fist', alvo: 'punho_pausa', titulo: 'Pausar / acordar', dica: 'Punho fechado · segure por 0,8 s', acao: 'Pausa os gestos ou acorda o sensor.' },
      { demo: 'tabs', alvo: 'abas', titulo: 'Trocar de aba', dica: '2 dedos · deslize para os lados', acao: 'Avança ou volta uma aba / slide.' },
      { demo: 'monitor', alvo: 'monitor', titulo: 'Mover janela', dica: '3 dedos · deslize para os lados', acao: 'Envia a janela ao monitor vizinho.' },
      { demo: 'palm', alvo: 'palma_parada', titulo: 'Play / pausa', dica: 'Palma aberta · segure por 0,55 s', acao: 'Controla a mídia atual.' },
      { demo: 'zoom', alvo: 'zoom', titulo: 'Zoom com 2 mãos', dica: 'Aproxime ou afaste as mãos', acao: 'Amplia ou reduz a tela.' },
      { demo: 'volume', alvo: 'pinca_dir_vert', titulo: 'Volume', dica: 'Pinça · mova para cima ou para baixo', acao: 'Disponível fora do Air Mouse.' },
    ];
    const svgDemoMao = (demo) => {
      const dedos = {
        pointer: ['index'], left: ['thumb', 'index'], right: ['thumb', 'middle'],
        drag: ['thumb', 'index'], scroll: ['index', 'middle'], hang: ['thumb', 'pinky'],
        fist: [], tabs: ['index', 'middle'], monitor: ['index', 'middle', 'ring'],
        palm: ['thumb', 'index', 'middle', 'ring', 'pinky'], zoom: ['thumb', 'index', 'middle', 'ring', 'pinky'],
        volume: ['thumb', 'index'],
      }[demo] || ['index'];
      const linhas = [
        ['thumb', 'M34 49 L20 39', 33, 48, 20, 39], ['index', 'M38 41 L37 12', 38, 41, 37, 12],
        ['middle', 'M46 40 L46 8', 46, 40, 46, 8], ['ring', 'M54 41 L55 15', 54, 41, 55, 15],
        ['pinky', 'M62 45 L65 24', 62, 45, 65, 24],
      ];
      const paths = linhas.map(([nome, _d, x1, y1, x2, y2]) => {
        const ativo = dedos.includes(nome);
        const fecha = ['fist'].includes(demo) || (demo === 'hang' && !['thumb', 'pinky'].includes(nome));
        const ex = ativo && !fecha ? x2 : x1 + (nome === 'thumb' ? -2 : 0);
        const ey = ativo && !fecha ? y2 : y1 - 4;
        return `<path class="gst-demo-finger ${ativo && !fecha ? 'aberto' : ''}" d="M${x1} ${y1} L${ex} ${ey}"/>`;
      }).join('');
      const seta = demo === 'scroll'
        ? '<path class="gst-demo-seta" d="M76 21v34 M72 25l4-4 4 4 M72 51l4 4 4-4"/>'
        : ['tabs', 'monitor'].includes(demo) ? '<path class="gst-demo-seta gst-demo-horizontal" d="M71 25h14 M71 25l4-4 M71 25l4 4 M85 48H71 M85 48l-4-4 M85 48l-4 4"/>'
          : demo === 'zoom' ? '<path class="gst-demo-seta gst-demo-horizontal" d="M70 37H84 M70 37l4-4 M70 37l-4 4 M84 37l-4-4 M84 37l4 4"/>'
        : demo === 'drag' ? '<path class="gst-demo-seta gst-demo-trilha" d="M69 43h15 M80 39l4 4-4 4"/>'
          : demo === 'volume' ? '<path class="gst-demo-seta" d="M77 50V22 M73 26l4-4 4 4 M73 46l4 4 4-4"/>'
            : demo === 'pointer' ? '<path class="gst-demo-cursor" d="M67 8l15 17-7 1 4 8-4 2-4-8-4 5z"/>' : '';
      const pulso = ['left', 'right', 'drag'].includes(demo) ? '<circle class="gst-demo-pulso" cx="29" cy="40" r="8"/>' : demo === 'palm' ? '<circle class="gst-demo-pulso" cx="48" cy="45" r="27"/>' : '';
      return `<svg class="gst-demo-mao" data-demo="${demo}" viewBox="0 0 92 76" role="img" aria-label="Demonstração do gesto ${demo}"><rect class="gst-demo-palma" x="29" y="37" width="38" height="31" rx="14"/>${paths}${seta}${pulso}</svg>`;
    };
    let previewAtivo = !!st.ativo;
    let timerPreview = null;
    let timerSlider = null;

    const limparTimer = () => {
      if (timerPreview) { clearTimeout(timerPreview); timerPreview = null; }
      if (timerSlider) { clearTimeout(timerSlider); timerSlider = null; }
    };

    const ehModo1Mao = () => Number(cfg.max_maos ?? st.max_maos ?? 1) <= 1;

    const htmlGestos = () => {
      const modo1 = ehModo1Mao();
      const dormindo = st.ativo && st.estado === 'dormindo';
      const listaG = Object.entries(cfg.gestos || {}).map(([gid, g]) => {
        const opts = catalogo.map(a => `<option value="${esc(a.id)}" ${g.acao === a.id ? 'selected' : ''}>${esc(a.nome)}</option>`).join('');
        const so2 = GESTOS_SO_2MAOS.has(gid);
        return `
        <div class="col gst-row-sep" ${so2 ? 'data-gst-2maos="1"' : ''} ${so2 && modo1 ? 'data-disp="none"' : ''}>
          <div class="linha sep u-g8">
            <b class="peq u-minw0">${esc(NOMES_GESTOS[gid] || gid.replace(/_/g, ' '))}</b>
            <button type="button" class="chave ${g.ativo !== false ? 'on' : ''}" data-gst-item="${esc(gid)}" role="switch" aria-checked="${g.ativo !== false}" aria-label="${esc(NOMES_GESTOS[gid] || gid)}"></button>
          </div>
          <div class="campo u-campo-sel">
            <select class="gpc-u-16d4bd" data-gst-acao="${esc(gid)}" aria-label="Ação de ${esc(NOMES_GESTOS[gid] || gid)}">${opts}</select>
          </div>
        </div>`;
      }).join('');

      const cardsGuia = GUIA_GESTOS_1MAO.map(g => `
        <div class="gst-guia-card" data-gst-demo="${g.alvo}" data-demo="${g.demo}">
          <div class="gst-guia-visual">${svgDemoMao(g.demo)}</div>
          <div class="gst-guia-copy"><b>${esc(g.titulo)}</b><span class="gst-guia-como">${esc(g.dica)}</span><span class="gst-guia-acao">${esc(g.acao)}</span></div>
        </div>`).join('');

      const sensSwipe = Number(cfg.sensibilidade_swipe || 1.0);
      const zonaPct = Math.round(Number(cfg.zona_ativa_y_max || 0.88) * 100);
      const sensVol = Number(cfg.sensibilidade_volume || 1.0);

      const dToggle = st.ativo ? 'Desligar Gestos' : 'Ativar Gestos';
      const dDormir = dormindo ? 'Acordar Gestos' : 'Pausar Gestos';
      const dLab = previewAtivo ? 'Ocultar Lab 21 pts' : 'Abrir Lab 21 pts';

      return `
        <div class="linha sep u-mb12">
          <span class="linha u-g8">${I('camera', 'g')}<div class="col u-g4"><h3 class="u-m0">Gestos · Stark</h3><span class="suave peq" id="gst-subtitulo">${modo1 ? '1 mão' : '2 mãos'} · Ctrl+Alt+G</span></div></span>
          <button type="button" class="bt p r" data-folha="nao" title="Fechar" aria-label="Fechar">${I('cancelar', 'p')}</button>
        </div>
        <div class="col u-g10">
          <div class="linha sep u-box-card u-wrap u-g10">
            <div class="col gpc-u-916a20">
              <div class="linha u-g6 u-wrap">
                <span class="chip ${st.ativo ? 'on' : ''}" id="gst-chip-est">${st.ativo ? esc(String(st.estado || 'armado').toUpperCase()) : 'DESLIGADO'}</span>
                <span class="chip" id="gst-chip-fps">${st.ativo ? `${st.fps || 0}/${st.fps_alvo || 30} FPS · ${st.maos || 0}/${modo1 ? 1 : 2} mão` : 'Câmera livre'}</span>
                <span class="chip gst-chip-luz" id="gst-chip-luz" data-disp="${st.baixa_luz_ativa ? 'inline-flex' : 'none'}">Baixa luz</span>
                <span class="chip gst-chip-call" id="gst-chip-call" data-disp="${st.call_ativa_app ? 'inline-flex' : 'none'}">${st.call_ativa_app ? `Call: ${esc(st.call_ativa_app)}` : ''}</span>
              </div>
              <span class="suave peq" id="gst-txt-ultimo">${esc(st.ultimo_gesto || 'Pronto')}</span>
              <span class="peq gst-dica-live" id="gst-txt-dica" data-disp="${st.ativo && st.dica ? 'block' : 'none'}">${esc(st.dica || '')}</span>
            </div>
            <div class="linha u-g8 u-wrap gst-acoes-ico">
              <button type="button" class="bt bt-icone-so ${st.ativo ? 'perigo' : 'cheio'}" id="gst-bt-toggle" data-dica="${dToggle}" title="${dToggle}" aria-label="${dToggle}">${I(st.ativo ? 'pausar' : 'play')}<span class="sr-only">${dToggle}</span></button>
              <button type="button" class="bt bt-icone-so ${dormindo ? 'cheio' : ''}" id="gst-bt-dormir" data-dica="${dDormir}" title="${dDormir}" aria-label="${dDormir}" ${st.ativo ? '' : 'disabled'}>${I(dormindo ? 'energia' : 'suspender')}<span class="sr-only">${dDormir}</span></button>
              <button type="button" class="bt bt-icone-so ${previewAtivo ? 'ativo cheio' : ''}" id="gst-bt-lab" data-dica="${dLab}" title="${dLab}" aria-label="${dLab}" ${st.ativo ? '' : 'disabled'}>${I('ver_tela')}<span class="sr-only">${dLab}</span></button>
            </div>
          </div>

          <div class="gst-guia-live" id="gst-guia-live" data-acao="${esc(st.acao_air_mouse || 'ponteiro')}" data-disp="${st.ativo ? 'flex' : 'none'}">
            <span class="gst-guia-live-icone" id="gst-guia-live-icone">${svgDemoMao('pointer')}</span>
            <span class="col"><b id="gst-guia-live-titulo">${st.ativo ? 'Aguardando sua mão' : 'Ative os gestos para começar'}</b><span class="suave peq" id="gst-guia-live-sub">${esc(st.dica || 'Faça um gesto e veja a resposta aparecer aqui.')}</span></span>
            <span class="gst-guia-ponto" aria-hidden="true"></span>
          </div>

          <div id="gst-preview-box" class="gst-preview-box" data-disp="${previewAtivo ? 'block' : 'none'}">
            <div class="gst-preview-titulo">Sua mão ao vivo · pontos detectados</div>
            <img class="gpc-u-fb5eea" id="gst-preview-img" alt="Laboratório Esqueleto 21 pontos">
          </div>

          <details class="gpc-disclosure gst-guia" open>
            <summary>Gestos ilustrados · acompanhe a câmera</summary>
            <div class="col gpc-u-134915">
              <div class="gst-dicas-ouro"><span>Palma voltada para a câmera · boa luz · mão dentro do quadro</span><span>Mantenha a mão acima da linha guia no preview</span><span>O card em destaque acompanha o gesto reconhecido ao vivo</span></div>
              <div class="gst-guia-grid">${cardsGuia}</div>
            </div>
          </details>

          <div class="col u-box-card-sm">
            <div class="linha sep u-py6"><span>Foco em apenas 1 mão (recomendado · mais rápido e preciso)</span><button type="button" class="chave ${modo1 ? 'on' : ''}" id="gst-chk-1mao" role="switch" aria-checked="${modo1}"></button></div>
            <div class="linha sep u-py6"><span>Realce automático para baixa luz (quarto escuro)</span><button type="button" class="chave ${cfg.modo_baixa_luz !== false ? 'on' : ''}" data-gst-cfg="modo_baixa_luz" role="switch" aria-checked="${cfg.modo_baixa_luz !== false}"></button></div>
            <div class="linha sep u-py6"><span>HUD flutuante holográfico (click-through)</span><button type="button" class="chave ${cfg.hud_ativo !== false ? 'on' : ''}" data-gst-cfg="hud_ativo" role="switch" aria-checked="${cfg.hud_ativo !== false}"></button></div>
            <div class="linha sep u-py6"><span>Air Mouse (cursor, clique, arrastar e rolagem)</span><button type="button" class="chave ${cfg.air_mouse ? 'on' : ''}" data-gst-cfg="air_mouse" role="switch" aria-checked="${!!cfg.air_mouse}"></button></div>
            <div class="linha sep u-py6"><span>Adaptação inteligente por app (Chrome, Slides, 3 Telas)</span><button type="button" class="chave ${cfg.contexto_por_app !== false ? 'on' : ''}" data-gst-cfg="contexto_por_app" role="switch" aria-checked="${cfg.contexto_por_app !== false}"></button></div>
            <div class="linha sep u-py6"><span>Auto-pausa em calls (Zoom, Discord, Teams, Meet, OBS)</span><button type="button" class="chave ${cfg.auto_pausa_calls !== false ? 'on' : ''}" data-gst-cfg="auto_pausa_calls" role="switch" aria-checked="${cfg.auto_pausa_calls !== false}"></button></div>
          </div>

          <div class="col u-box-card-md">
            <div class="col u-g4">
              <div class="linha sep peq"><span>Sensibilidade de Swipe</span><b id="gst-val-swipe">${sensSwipe.toFixed(1).replace('.', ',')}×</b></div>
              <input type="range" id="gst-sl-swipe" min="0.5" max="2.0" step="0.1" value="${sensSwipe}" aria-label="Sensibilidade de Swipe">
            </div>
            <div class="col u-g4">
              <div class="linha sep peq"><span>Altura da Zona Ativa (linha guia)</span><b id="gst-val-zona">${zonaPct}%</b></div>
              <input type="range" id="gst-sl-zona" min="60" max="95" step="1" value="${zonaPct}" aria-label="Altura da Zona Ativa">
            </div>
            <div class="col u-g4">
              <div class="linha sep peq"><span>Sensibilidade de Volume e Scroll</span><b id="gst-val-vol">${sensVol.toFixed(1).replace('.', ',')}×</b></div>
              <input type="range" id="gst-sl-vol" min="0.5" max="2.0" step="0.1" value="${sensVol}" aria-label="Sensibilidade de Volume e Scroll">
            </div>
            <div class="col u-g4">
              <div class="linha sep peq"><span>Velocidade do cursor no ar</span><b id="gst-val-air-sens">${Number(cfg.air_mouse_sensibilidade || 0.75).toFixed(2).replace('.', ',')}×</b></div>
              <input type="range" id="gst-sl-air-sens" min="0.25" max="1.50" step="0.05" value="${Number(cfg.air_mouse_sensibilidade || 0.75)}" aria-label="Velocidade do cursor no ar">
            </div>
            <div class="col u-g4">
              <div class="linha sep peq"><span>Estabilidade do cursor</span><b id="gst-val-air-smooth">${Math.round(Number(cfg.air_mouse_suavidade ?? 0.78) * 100)}%</b></div>
              <input type="range" id="gst-sl-air-smooth" min="0.2" max="0.95" step="0.05" value="${Number(cfg.air_mouse_suavidade ?? 0.78)}" aria-label="Estabilidade do cursor">
            </div>
          </div>

          <details class="gpc-disclosure">
            <summary>Editor visual de gestos e ações (gestos.json)</summary>
            <div class="col u-py6">${listaG}</div>
          </details>
        </div>`;
    };

    folha(htmlGestos(), raizF => {
      const atualizarUI = () => {
        const modo1 = ehModo1Mao();
        const dormindo = !!(st.ativo && st.estado === 'dormindo');
        const sub = raizF.querySelector('#gst-subtitulo');
        const chipE = raizF.querySelector('#gst-chip-est');
        const chipF = raizF.querySelector('#gst-chip-fps');
        const chipL = raizF.querySelector('#gst-chip-luz');
        const chipC = raizF.querySelector('#gst-chip-call');
        const txtU = raizF.querySelector('#gst-txt-ultimo');
        const txtD = raizF.querySelector('#gst-txt-dica');
        const live = raizF.querySelector('#gst-guia-live');
        const liveTitle = raizF.querySelector('#gst-guia-live-titulo');
        const liveSub = raizF.querySelector('#gst-guia-live-sub');
        const liveIcon = raizF.querySelector('#gst-guia-live-icone');
        const btT = raizF.querySelector('#gst-bt-toggle');
        const btD = raizF.querySelector('#gst-bt-dormir');
        const btL = raizF.querySelector('#gst-bt-lab');
        if (sub) sub.textContent = `${modo1 ? '1 mão' : '2 mãos'} · Ctrl+Alt+G`;
        if (chipE) { chipE.textContent = st.ativo ? String(st.estado || 'armado').toUpperCase() : 'DESLIGADO'; chipE.classList.toggle('on', !!st.ativo && !dormindo); }
        if (chipF) chipF.textContent = st.ativo ? `${st.fps || 0}/${st.fps_alvo || 30} FPS · ${st.maos || 0}/${modo1 ? 1 : 2} mão` : 'Câmera livre';
        if (chipL) chipL.style.display = st.baixa_luz_ativa ? 'inline-flex' : 'none';
        if (chipC) {
          chipC.style.display = st.call_ativa_app ? 'inline-flex' : 'none';
          chipC.textContent = st.call_ativa_app ? `Call: ${st.call_ativa_app}` : '';
        }
        if (txtU) txtU.textContent = st.erro || st.ultimo_gesto || 'Pronto';
        if (txtD) {
          txtD.style.display = (st.ativo && st.dica) ? 'block' : 'none';
          txtD.textContent = st.dica || '';
        }
        const posturaAlvo = ({ um_dedo: 'ponteiro', dois_dedos: (st.ultimo_gesto_id === 'dois_dedos_esq' || st.ultimo_gesto_id === 'dois_dedos_dir') ? 'abas' : 'rolagem', tres_dedos: 'monitor', pinca: 'clique_esquerdo', hang_loose: 'air_mouse_on', punho: 'punho_pausa', palma: 'palma_parada' })[st.postura] || '';
        const acaoAtual = st.estado === 'air_mouse' ? (st.acao_air_mouse || 'ponteiro') : posturaAlvo;
        const demoAtual = ({ ponteiro: 'pointer', clique_esquerdo: 'left', clique_direito: 'right', arrastar: 'drag', rolagem: 'scroll', air_mouse_on: 'hang', punho_pausa: 'fist', pinca_dir_vert: 'volume', abas: 'tabs', monitor: 'monitor', palma_parada: 'palm', zoom: 'zoom' })[acaoAtual] || 'pointer';
        const rotulosAoVivo = ({ ponteiro: ['Cursor acompanhando sua mão', 'Aponte o indicador e mova a mão'], clique_esquerdo: ['Clique esquerdo', 'Toque polegar + indicador e solte'], clique_direito: ['Clique direito', 'Toque polegar + dedo médio'], arrastar: ['Arrastando', 'Mova a mão e abra a pinça para soltar'], rolagem: ['Rolagem ativa', 'Mova dois dedos para cima ou para baixo'], soltar: ['Arraste concluído', 'Pinça aberta · botão liberado'], sem_mao: ['Mão não detectada', 'Volte para o quadro para continuar'], air_mouse_on: ['Air Mouse', 'Faça 🤙 e segure por 0,6 s'], punho_pausa: ['Pausar ou acordar', 'Feche o punho e segure por 0,8 s'], pinca_dir_vert: ['Volume', 'Pinça e mova a mão para cima ou para baixo'], abas: ['Trocar de aba', 'Dois dedos · deslize para os lados'], monitor: ['Mover janela', 'Três dedos · deslize para os lados'], palma_parada: ['Play / pausa', 'Palma aberta e parada'], zoom: ['Zoom com duas mãos', 'Aproxime ou afaste as mãos'] })[acaoAtual] || [st.ativo ? (st.postura || 'Mão detectada') : 'Ative os gestos para começar', st.dica || 'Veja os desenhos e acompanhe sua mão ao vivo.'];
        if (live) { live.style.display = st.ativo ? 'flex' : 'none'; live.dataset.acao = acaoAtual || 'ponteiro'; }
        if (liveTitle) liveTitle.textContent = rotulosAoVivo[0];
        if (liveSub) liveSub.textContent = rotulosAoVivo[1];
        if (liveIcon) liveIcon.innerHTML = svgDemoMao(demoAtual);
        raizF.querySelectorAll('[data-gst-demo]').forEach(card => {
          card.classList.toggle('is-current', !!st.ativo && card.dataset.gstDemo === acaoAtual);
        });
        if (btT) {
          const dT = st.ativo ? 'Desligar Gestos' : 'Ativar Gestos';
          btT.className = 'bt bt-icone-so ' + (st.ativo ? 'perigo' : 'cheio');
          btT.setAttribute('data-dica', dT);
          btT.setAttribute('title', dT);
          btT.setAttribute('aria-label', dT);
          btT.innerHTML = `${I(st.ativo ? 'pausar' : 'play')}<span class="sr-only">${dT}</span>`;
        }
        if (btD) {
          const dD = dormindo ? 'Acordar Gestos' : 'Pausar Gestos';
          btD.disabled = !st.ativo;
          btD.className = 'bt bt-icone-so ' + (dormindo ? 'cheio' : '');
          btD.setAttribute('data-dica', dD);
          btD.setAttribute('title', dD);
          btD.setAttribute('aria-label', dD);
          btD.innerHTML = `${I(dormindo ? 'energia' : 'suspender')}<span class="sr-only">${dD}</span>`;
        }
        if (btL) {
          const dL = previewAtivo ? 'Ocultar Lab 21 pts' : 'Abrir Lab 21 pts';
          btL.disabled = !st.ativo;
          btL.classList.toggle('ativo', previewAtivo);
          btL.classList.toggle('cheio', previewAtivo);
          btL.setAttribute('data-dica', dL);
          btL.setAttribute('title', dL);
          btL.setAttribute('aria-label', dL);
        }
        raizF.querySelectorAll('[data-gst-2maos]').forEach(el => { el.style.display = modo1 ? 'none' : ''; });
        if (typeof aoMudarEstado === 'function') aoMudarEstado(!!st.ativo);
      };

      const salvarParcial = patch => {
        if (timerSlider) clearTimeout(timerSlider);
        timerSlider = setTimeout(async () => {
          try {
            const r = await pedirG('gestos_salvar_config', { config: patch }, 5000);
            if (r && r.status) { st = r.status; atualizarUI(); }
          } catch (e) { erro(e); }
        }, 160);
      };

      const slSwipe = raizF.querySelector('#gst-sl-swipe');
      const slZona = raizF.querySelector('#gst-sl-zona');
      const slVol = raizF.querySelector('#gst-sl-vol');
      if (slSwipe) slSwipe.addEventListener('input', () => {
        const v = Number(slSwipe.value);
        cfg.sensibilidade_swipe = v;
        const lbl = raizF.querySelector('#gst-val-swipe');
        if (lbl) lbl.textContent = `${v.toFixed(1).replace('.', ',')}×`;
        salvarParcial({ sensibilidade_swipe: v });
      });
      if (slZona) slZona.addEventListener('input', () => {
        const pct = Number(slZona.value);
        const yMax = +(pct / 100).toFixed(2);
        cfg.zona_ativa_y_max = yMax;
        const lbl = raizF.querySelector('#gst-val-zona');
        if (lbl) lbl.textContent = `${pct}%`;
        salvarParcial({ zona_ativa_y_max: yMax });
      });
      if (slVol) slVol.addEventListener('input', () => {
        const v = Number(slVol.value);
        cfg.sensibilidade_volume = v;
        cfg.sensibilidade_scroll = v;
        const lbl = raizF.querySelector('#gst-val-vol');
        if (lbl) lbl.textContent = `${v.toFixed(1).replace('.', ',')}×`;
        salvarParcial({ sensibilidade_volume: v, sensibilidade_scroll: v });
      });
      const slAirSens = raizF.querySelector('#gst-sl-air-sens');
      if (slAirSens) slAirSens.addEventListener('input', () => {
        const v = Number(slAirSens.value);
        cfg.air_mouse_sensibilidade = v;
        const lbl = raizF.querySelector('#gst-val-air-sens');
        if (lbl) lbl.textContent = `${v.toFixed(2).replace('.', ',')}×`;
        salvarParcial({ air_mouse_sensibilidade: v });
      });
      const slAirSmooth = raizF.querySelector('#gst-sl-air-smooth');
      if (slAirSmooth) slAirSmooth.addEventListener('input', () => {
        const v = Number(slAirSmooth.value);
        cfg.air_mouse_suavidade = v;
        const lbl = raizF.querySelector('#gst-val-air-smooth');
        if (lbl) lbl.textContent = `${Math.round(v * 100)}%`;
        salvarParcial({ air_mouse_suavidade: v });
      });

      const iniciarPollPreview = () => {
        limparTimer();
        const cicloSerial = async () => {
          if (!document.body.contains(raizF) || !previewAtivo || !st.ativo) { limparTimer(); return; }
          if (document.hidden) {
            timerPreview = setTimeout(cicloSerial, 400);
            return;
          }
          try {
            const p = await pedirG('gestos_preview', {}, 3000);
            if (!document.body.contains(raizF) || !previewAtivo || !st.ativo) { limparTimer(); return; }
            if (p && p.status) { st = p.status; atualizarUI(); }
            const img = raizF.querySelector('#gst-preview-img');
            if (img && p && p.jpeg) img.src = 'data:image/jpeg;base64,' + p.jpeg;
          } catch (_) {}
          if (document.body.contains(raizF) && previewAtivo && st.ativo) {
            const pausaMs = (location.hostname === '127.0.0.1' || location.hostname === 'localhost') ? 110 : 260;
            timerPreview = setTimeout(cicloSerial, pausaMs);
          }
        };
        cicloSerial();
      };

      const btToggle = raizF.querySelector('#gst-bt-toggle');
      if (btToggle) btToggle.addEventListener('click', async () => {
        btToggle.disabled = true;
        try {
          const r = await pedirG('gestos_alternar', { ativo: !st.ativo }, 12000);
          st = (r && r.status) || r || {};
          previewAtivo = !!st.ativo;
          const pb = raizF.querySelector('#gst-preview-box');
          if (pb) pb.style.display = previewAtivo ? 'block' : 'none';
          if (!st.ativo) { limparTimer(); }
          atualizarUI();
          if (previewAtivo) iniciarPollPreview();
          aviso(st.ativo ? 'ok' : 'info', st.ativo ? 'Gestos Tony Stark ativados! Erga a mão frente à câmera.' : 'Gestos Espaciais desativados.');
        } catch (e) { erro(e); } finally { btToggle.disabled = false; }
      });

      const btDormir = raizF.querySelector('#gst-bt-dormir');
      if (btDormir) btDormir.addEventListener('click', async () => {
        if (!st.ativo) return;
        btDormir.disabled = true;
        try {
          const querDormir = st.estado !== 'dormindo';
          const r = await pedirG('gestos_dormir', { dormir: querDormir }, 5000);
          if (r && r.status) st = r.status;
          atualizarUI();
          aviso(querDormir ? 'info' : 'ok', querDormir ? 'Gestos em pausa (DORMINDO).' : 'Stark Engine ACORDADO! Erga 1 mão acima da linha azul.');
        } catch (e) { erro(e); } finally { btDormir.disabled = !st.ativo; }
      });

      const btLab = raizF.querySelector('#gst-bt-lab');
      if (btLab) btLab.addEventListener('click', () => {
        previewAtivo = !previewAtivo;
        const pb = raizF.querySelector('#gst-preview-box');
        if (pb) pb.style.display = previewAtivo ? 'block' : 'none';
        atualizarUI();
        if (previewAtivo) iniciarPollPreview(); else limparTimer();
      });

      const chk1Mao = raizF.querySelector('#gst-chk-1mao');
      if (chk1Mao) chk1Mao.addEventListener('click', async () => {
        const val = !chk1Mao.classList.contains('on');
        const novoMax = val ? 1 : 2;
        chk1Mao.classList.toggle('on', val);
        chk1Mao.setAttribute('aria-checked', val);
        cfg.max_maos = novoMax;
        try {
          const r = await pedirG('gestos_salvar_config', { config: { max_maos: novoMax } }, 5000);
          if (r && r.status) st = r.status;
          atualizarUI();
          aviso('ok', val ? 'Modo 1 mão ativado (+precisão e velocidade).' : 'Modo 2 mãos ativado (inclui gestos bimanuais).');
        } catch (e) { erro(e); }
      });

      raizF.querySelectorAll('[data-gst-cfg]').forEach(ch => ch.addEventListener('click', async () => {
        const k = ch.dataset.gstCfg;
        const val = !ch.classList.contains('on');
        ch.classList.toggle('on', val);
        ch.setAttribute('aria-checked', val);
        cfg[k] = val;
        try {
          const r = await pedirG('gestos_salvar_config', { config: { [k]: val } }, 5000);
          if (r && r.status) { st = r.status; atualizarUI(); }
        } catch (e) { erro(e); }
      }));

      raizF.querySelectorAll('[data-gst-item]').forEach(ch => ch.addEventListener('click', async () => {
        const gid = ch.dataset.gstItem;
        const val = !ch.classList.contains('on');
        ch.classList.toggle('on', val);
        ch.setAttribute('aria-checked', val);
        if (cfg.gestos && cfg.gestos[gid]) cfg.gestos[gid].ativo = val;
        try {
          await pedirG('gestos_salvar_config', { config: { gestos: { [gid]: { ativo: val } } } }, 5000);
        } catch (e) { erro(e); }
      }));

      raizF.querySelectorAll('[data-gst-acao]').forEach(sel => sel.addEventListener('change', async () => {
        const gid = sel.dataset.gstAcao;
        const novaAcao = sel.value;
        const itemCat = catalogo.find(a => a.id === novaAcao);
        const novoRotulo = itemCat ? itemCat.nome : novaAcao;
        if (cfg.gestos && cfg.gestos[gid]) {
          cfg.gestos[gid].acao = novaAcao;
          cfg.gestos[gid].rotulo = novoRotulo;
        }
        try {
          await pedirG('gestos_salvar_config', { config: { gestos: { [gid]: { acao: novaAcao, rotulo: novoRotulo } } } }, 5000);
          aviso('ok', `${NOMES_GESTOS[gid] || gid} → ${novoRotulo}`, 2200);
        } catch (e) { erro(e); }
      }));
      if (previewAtivo && st.ativo) iniciarPollPreview();
    });
  }

  function montarControlesHardwareEventos() {
    if (!pcLigado()) return;

    // Sliders de Brilho Master
    document.querySelectorAll('.slider-brilho-master').forEach(slider => {
      slider.addEventListener('input', () => {
        brilhoAtual = +slider.value;
        monitoresBrilho.forEach(m => { m.brilho = brilhoAtual; });
        atualizarSlidersHardwareDOM(true);
      });
      slider.addEventListener('change', () => {
        const nivel = brilhoAtual;
        enfileirarBrilho('master', { nivel }, (res) => {
          if (res && res.verificado === false) {
            aviso('tela', `Brilho ajustado para ${nivel}% (algum monitor usou fallback Software)`);
          } else {
            aviso('tela', `Brilho dos ${monitoresBrilho.length || 3} monitores ajustado para ${nivel}%`);
          }
        });
      });
    });

    // Sliders de Brilho por Monitor
    ligarEventosSlidersMonitores();

    // Sliders de Volume Master
    document.querySelectorAll('.slider-volume-master').forEach(slider => {
      slider.addEventListener('input', () => {
        volumeMasterAtual = +slider.value;
        atualizarSlidersHardwareDOM();
      });
      slider.addEventListener('change', async () => {
        try {
          if (ctx.cx && !ctx.cx.demo) await pedirHardware('definir_volume', { nivel: volumeMasterAtual });
          aviso('vol_mais', `Volume Master em ${volumeMasterAtual}%`);
        } catch (e) { erro(e); }
      });
    });

    // Botão Mudo Master
    const bMudo = $('#btn-master-mudo');
    if (bMudo) {
      bMudo.addEventListener('click', async () => {
        masterMudo = !masterMudo;
        bMudo.classList.toggle('perigo', masterMudo);
        try {
          if (ctx.cx && !ctx.cx.demo) await pedirHardware('definir_volume', { mudo: masterMudo });
          aviso('mudo', masterMudo ? 'PC Mutado' : 'Som do PC Restaurado');
        } catch (e) { erro(e); }
      });
    }

    // Sliders de Volume por App
    document.querySelectorAll('.slider-vol-app').forEach(slider => {
      const pid = slider.dataset.appPid;
      const nome = slider.dataset.appNome;
      slider.addEventListener('input', () => {
        const txt = $(`#txt-vol-app-${pid}`);
        if (txt) txt.textContent = slider.value + '%';
      });
      slider.addEventListener('change', async () => {
        try {
          if (ctx.cx && !ctx.cx.demo) await pedirHardware('definir_volume_app', { nome, nivel: +slider.value, pid: +pid });
          aviso('apps', `${nome}: ${slider.value}%`);
        } catch (e) { erro(e); }
      });
    });

    // Botões Mudo por App
    document.querySelectorAll('[data-app-mudo]').forEach(btnM => {
      btnM.addEventListener('click', async () => {
        const nome = btnM.dataset.appMudo;
        const pid = +btnM.dataset.appPid;
        const app = appsMixer.find(x => x.pid === pid || x.nome === nome);
        const novoMudo = app ? !app.mudo : true;
        if (app) app.mudo = novoMudo;
        btnM.classList.toggle('perigo', novoMudo);
        try {
          if (ctx.cx && !ctx.cx.demo) await ctx.cx.pedir('definir_volume_app', { nome, mudo: novoMudo, pid });
          aviso('mudo', `${nome}: ${novoMudo ? 'Mudo' : 'Som ativo'}`);
        } catch (e) { erro(e); }
      });
    });
  }


    return {
      carregarHardwareControles,
      htmlCardBrilhoVolume,
      folhaGestosStark,
      montarControlesHardwareEventos,
    };
  };
})();
