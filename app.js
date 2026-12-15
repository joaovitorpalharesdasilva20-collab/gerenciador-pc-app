/* Gerenciador PC - painel */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const I = window.icone;
  const VERSAO = '2.21.1';

  /* ------------------------------------------------------------------ carregamento sob demanda (lazy-load) */
  const _scriptsCarregados = new Map();
  function carregarScript(src) {
    if (_scriptsCarregados.has(src)) return _scriptsCarregados.get(src);
    const p = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = () => ok();
      s.onerror = () => { _scriptsCarregados.delete(src); falha(new Error('Falha ao carregar ' + src)); };
      document.head.appendChild(s);
    });
    _scriptsCarregados.set(src, p);
    return p;
  }
  const garantirTelaWebRTC = () => (window.TelaWebRTC && window.WebcamWebRTC) ? Promise.resolve() : carregarScript('tela_webrtc.js?v=14');
  const garantirHardware2D = () => window.Hardware2D ? Promise.resolve() : carregarScript('hardware2d.js?v=7');
  async function garantirHardware3D() {
    if (window.Hardware3D) return;
    await carregarScript('lib/three.min.js');
    await Promise.all([carregarScript('lib/GLTFLoader.js'), carregarScript('lib/three-postprocessing.js')]);
    await carregarScript('hardware3d.js?v=10');
  }
  const garantirCapitulosAjuda = () => (window.GPC_CAPITULOS && window.GPC_CAPITULOS.length) ? Promise.resolve() : carregarScript('video/capitulos.js');
  const garantirFinancas = () => window.GPCFinancas ? Promise.resolve() : carregarScript('financas.js?v=8');
  const garantirNexus = () => window.GPCNexus ? Promise.resolve() : carregarScript('nexus.js?v=4');
  window.GPC_GARANTIR_3D = garantirHardware3D;

  /* ------------------------------------------------------------------ armazenamento local */
  const ler = (k, padrao) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
  const prefs = Object.assign({ voz: true, verTela: false, internet: true, vozNome: '', falarRespostas: true, falarSempre: true, vozPremium: false, aprender: true, travaTempo: 1, travaAcoes: true, confirmacaoDupla: false }, ler('gpc_prefs', {}));
  const salvarPrefs = () => gravar('gpc_prefs', prefs);
  if (!prefs.v13) { prefs.internet = true; prefs.v13 = true; salvarPrefs(); }  // 1.3: o assistente pesquisa na internet quando precisar
  let par = null;   // carregados em iniciar() (podem estar criptografados pela trava)
  let chat = [];
  let infoPC = ler('gpc_info', null);
  const salvarChat = () => {
    // Preserva até os 2 prints mais recentes no histórico salvo para não estourar cota do localStorage
    let imgsMantidas = 0;
    const compacto = chat.slice(-60).reverse().map(m => {
      if (m && Array.isArray(m.imagens) && m.imagens.length) {
        if (imgsMantidas < 2) { imgsMantidas++; return m; }
        const copia = Object.assign({}, m);
        delete copia.imagens;
        return copia;
      }
      return m;
    }).reverse();
    Trava.salvar('chat', compacto).catch(() => { });
  };
  const salvarPar = () => { Trava.salvar('par', par).catch(() => { }); };

  /* ------------------------------------------------------------------ estado da aplicação */
  let cx = null, pagina = 'inicio', timers = new Map(), ligandoAte = 0, historico = null, ultimoHistorico = 0;
  const cache = {};
  const cacheTs = {};
  let hw3dLimparTimer = null, hw3dObserver = null, forcar3dImediato = false, preaquecendoCache = false;
  let ultimaFoiVoz = false, pensando = false, reiniciandoServidor = false;

  /* Cache instantâneo stale-while-revalidate (localStorage por device_id; bloqueado sob Trava PIN) */
  const _snapChave = k => (par && par.d) ? `gpc_snap_${par.d}_${k}` : null;
  const _travaAtivaSeg = () => !!(window.Trava && typeof Trava.ativa === 'function' && Trava.ativa());
  function limparTodosSnapshots() {
    try {
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith('gpc_snap_')) localStorage.removeItem(k);
      });
    } catch (_) { }
    Object.keys(cache).forEach(k => { cache[k] = null; });
    Object.keys(cacheTs).forEach(k => { cacheTs[k] = 0; });
    memoriaCache = null;
    memoriaCarregadaEm = 0;
    resumoFinCache = null;
    resumoFinTs = 0;
  }
  function lerSnap(k, maxIdadeMs) {
    if (_travaAtivaSeg()) return null;
    const ch = _snapChave(k);
    if (!ch) return null;
    try {
      const o = JSON.parse(localStorage.getItem(ch) || 'null');
      if (!o || !o.v || !o.ts) return null;
      if (maxIdadeMs && (Date.now() - o.ts > maxIdadeMs)) return null;
      return o;
    } catch (_) { return null; }
  }
  function gravarSnap(k, v) {
    if (_travaAtivaSeg()) return;
    const ch = _snapChave(k);
    if (!ch || v == null) return;
    try { localStorage.setItem(ch, JSON.stringify({ ts: Date.now(), v })); } catch (_) { }
  }
  function hidratarSnapshots() {
    if (!par || !par.d || _travaAtivaSeg()) return;
    const s = lerSnap('saude', 6 * 3600 * 1000);
    if (s && !cache.saude) { cache.saude = s.v; cacheTs.saude = s.ts; }
    const a = lerSnap('arm', 12 * 3600 * 1000);
    if (a && !cache.arm) { cache.arm = a.v; cacheTs.arm = a.ts; }
    const ap = lerSnap('apps', 24 * 3600 * 1000);
    if (ap && !cache.apps) { cache.apps = ap.v; cacheTs.apps = ap.ts; }
    const at = lerSnap('atalhos', 24 * 3600 * 1000);
    if (at && !cache.atalhos) { cache.atalhos = at.v; cacheTs.atalhos = at.ts; }
    const mem = lerSnap('memoria', 24 * 3600 * 1000);
    if (mem && !memoriaCache) { memoriaCache = mem.v; }
    const finPermitido = !(window.Trava && Trava.ativa && Trava.ativa()) && localStorage.getItem('gpc_fin_discreto') !== '1';
    if (finPermitido) {
      const fr = lerSnap('fin_resumo', 6 * 3600 * 1000);
      if (fr && !resumoFinCache) { resumoFinCache = fr.v; resumoFinTs = 0; }
    }
  }
  function agendarPreaquecimento() {
    if (preaquecendoCache || !cx || cx.demo || !pcLigado()) return;
    preaquecendoCache = true;
    const executar = () => {
      if (!cx || cx.demo || !pcLigado() || document.hidden) return;
      if (!cache.saude || Date.now() - (cacheTs.saude || 0) > 60000) {
        if (!saudeBuscando) {
          saudeBuscando = true;
          cx.pedir('saude').then(s => {
            cache.saude = s; cacheTs.saude = Date.now(); gravarSnap('saude', s);
            if (pagina === 'saude' && !document.querySelector('#fundo.on')) { if (!atualizarSaudeDOM(s)) render(); }
          }).catch(() => { }).finally(() => { saudeBuscando = false; });
        }
      }
    };
    const agendar = () => {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(executar, { timeout: 3500 });
      else setTimeout(executar, 1800);
    };
    setTimeout(agendar, 1500);
  }

  
  const TODAS_FERRAMENTAS = [
    { id: 'tela', nome: 'Tela do PC', icone: 'tela', desc: 'Visualização da área de trabalho e cliques' },
    { id: 'mouse', nome: 'Mouse e Teclado', icone: 'mouse', desc: 'Touchpad, atalhos e digitação remota' },
    { id: 'webcam', nome: 'Webcam ao Vivo', icone: 'camera', desc: 'Câmera do PC ao vivo no celular e tela cheia' },
    { id: 'saude', nome: 'Saúde do PC', icone: 'saude', desc: 'CPU, RAM, temperatura e processos' },
    { id: 'armazenamento', nome: 'Armazenamento', icone: 'armazenamento', desc: 'Espaço em disco e limpeza de cache' },
    { id: 'apps', nome: 'Programas', icone: 'apps', desc: 'Gerenciador de programas e desinstalação' },
    { id: 'assistente', nome: 'Assistente IA', icone: 'assistente', desc: 'Conversa inteligente e comandos de voz' },
    { id: 'memoria', nome: 'Memória da IA', icone: 'memoria', desc: 'Lembranças e preferências que a IA aprendeu' },
    { id: 'controle', nome: 'Controles', icone: 'controle', desc: 'Atalhos rápidos, volume e energia' },
    { id: 'financas', nome: 'Finanças', icone: 'financas', desc: 'Mercado Pago: saldo, gastos, lucros e projeção 30d' },
    { id: 'relatorio', nome: 'Relatório', icone: 'relatorio', desc: 'Exportação e resumo técnico da máquina' },
    { id: 'manual', nome: 'Manual / Ajuda', icone: 'manual', desc: 'Guia de uso e tutorial em vídeo' }
  ];

  function ferramentasOcultas() {
    return Array.isArray(prefs.ferramentasOcultas) ? prefs.ferramentasOcultas : [];
  }

  function ferramentaVisivel(id) {
    if (id === 'inicio' || id === 'ajustes' || id === 'menu') return true;
    return !ferramentasOcultas().includes(id);
  }

  function alternarVisibilidadeFerramenta(id, forcarVisivel) {
    let ocultas = ferramentasOcultas().slice();
    if (forcarVisivel === true) {
      ocultas = ocultas.filter(x => x !== id);
    } else if (forcarVisivel === false) {
      if (!ocultas.includes(id)) ocultas.push(id);
    } else {
      if (ocultas.includes(id)) {
        ocultas = ocultas.filter(x => x !== id);
      } else {
        ocultas.push(id);
      }
    }
    prefs.ferramentasOcultas = ocultas;
    salvarPrefs();
    render();
  }

  async function sincronizarFerramentasComPC() {
    try {
      const hdrs = typeof window.gpcAuthHeaders === 'function'
        ? window.gpcAuthHeaders({ 'Content-Type': 'application/json' })
        : { 'Content-Type': 'application/json' };
      await fetch('/api/config', {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify({ ferramentas_ocultas: ferramentasOcultas() })
      });
      return true;
    } catch (_) { return false; }
  }

  const PAGINAS = ['inicio', 'tela', 'mouse', 'webcam', 'saude', 'armazenamento', 'apps', 'assistente', 'memoria', 'controle', 'financas', 'relatorio', 'manual', 'ajustes'];
  const iconePagina = p => p === 'webcam' ? 'camera' : p;
  const BARRA = ['inicio', 'tela', 'mouse', 'saude', 'menu'];

  /* ------------------------------------------------------------------ formatação */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bytes = (b, casas) => {
    if (b == null || isNaN(b)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; b = +b;
    while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
    return b.toFixed(casas != null ? casas : (b >= 100 || i < 2 ? 0 : 1)).replace('.', ',') + ' ' + u[i];
  };
  const velocidade = b => b == null ? '—' : bytes(b, 1) + '/s';
  const n1 = v => v == null || isNaN(v) ? '—' : (+v).toFixed(v >= 100 ? 0 : 1).replace('.', ',').replace(',0', '');
  const duracao = s => {
    if (s == null) return '—'; s = Math.max(0, Math.floor(s));
    const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
    return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
  };
  const ha = ts => { const s = (Date.now() - ts) / 1000; return s < 60 ? 'agora' : 'há ' + duracao(s); };
  const ehFormatoPC = () => window.GPCFormato ? window.GPCFormato.ehPC() : window.innerWidth >= 860;
  const ehFormatoCelular = () => !ehFormatoPC();
  const btn = (ic, dica, cls, attrs) => `<button class="bt ${cls || ''}" data-dica="${esc(dica)}" title="${esc(dica)}" aria-label="${esc(dica)}" ${attrs || ''}>${I(ic)}</button>`;
  const btnLbl = (ic, rotulo, dica, cls, attrs) => `<button type="button" class="bt bt-icone-so bt-rot-pc ${cls || ''}" data-dica="${esc(dica || rotulo)}" title="${esc(dica || rotulo)}" aria-label="${esc(dica || rotulo)}" ${attrs || ''}>${I(ic)}<span class="pc-rotulo">${esc(rotulo || dica || '')}</span></button>`;
  const btnRow = (ic, rotulo, dica, cls, attrs) => `<button type="button" class="bt bt-icone-so bt-row-pc ${cls || ''}" data-dica="${esc(dica || rotulo)}" title="${esc(dica || rotulo)}" aria-label="${esc(dica || rotulo)}" ${attrs || ''}>${I(ic)}<span class="pc-rotulo">${esc(rotulo || dica || '')}</span></button>`;
  const faixaNivel = (pct, warn, crit) => pct == null ? '' : (pct >= (crit || 85) ? 'nivel-critico' : (pct >= (warn || 65) ? 'nivel-aviso' : 'nivel-ok'));
  const barra = (pct, cls) => `<div class="barra ${cls || ''}"><i data-w="${Math.max(0, Math.min(100, pct || 0))}%"></i></div>`;
  const cab = (ic, dica, direita) => `<div class="cab"><div class="titulo" data-dica="${esc(dica)}" aria-hidden="true">${I(ic)}</div><h3 class="cab-txt">${esc(dica)}</h3><div class="esp"></div>${direita || ''}</div>`;
  const carregando = () => `<div class="vazio"><span class="digitando"><i></i><i></i><i></i></span></div>`;
  function skeleton(tipo) {
    if (tipo === 'saude') {
      return `<div class="grade" aria-busy="true" aria-label="Carregando saúde do PC">
        <section class="cartao vidro c4"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-circ"></div><div class="sk-barra cheia"></div></div></section>
        <section class="cartao vidro c8"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-num"></div><div class="sk-bloco gpc-u-9720f2"></div></div></section>
        <section class="cartao vidro c6"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-num"></div><div class="sk-barra cheia"></div></div></section>
        <section class="cartao vidro c6"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-barra cheia"></div><div class="sk-barra"></div><div class="sk-barra curta"></div></div></section>
      </div>`;
    }
    if (tipo === 'arm') {
      return `<div class="grade" aria-busy="true" aria-label="Carregando armazenamento">
        <section class="cartao vidro c6"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-num"></div><div class="sk-barra cheia"></div></div></section>
        <section class="cartao vidro c6"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-num"></div><div class="sk-barra cheia"></div></div></section>
        <section class="cartao vidro c12"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-item"><div class="sk-ico"></div><div class="sk-box u-f1"><div class="sk-barra"></div><div class="sk-barra curta"></div></div></div></div></section>
      </div>`;
    }
    if (tipo === 'apps') {
      const linhaSk = `<div class="sk-item"><div class="sk-ico"></div><div class="sk-box u-f1"><div class="sk-barra"></div><div class="sk-barra curta"></div></div></div>`;
      return `<div class="col" aria-busy="true" aria-label="Carregando aplicativos">${linhaSk}${linhaSk}${linhaSk}${linhaSk}${linhaSk}</div>`;
    }
    if (tipo === 'financas') {
      return `<div class="grade" aria-busy="true" aria-label="Carregando finanças">
        <section class="cartao vidro c12"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-barra"></div></div></section>
        <section class="cartao vidro c6"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-num"></div></div></section>
        <section class="cartao vidro c6"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-num"></div></div></section>
        <section class="cartao vidro c12"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-bloco"></div></div></section>
      </div>`;
    }
    if (tipo === 'memoria') {
      return `<div class="grade" aria-busy="true" aria-label="Carregando memória">
        <section class="cartao vidro c8"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-bloco gpc-u-fdbadd"></div></div></section>
        <section class="cartao vidro c4"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-barra cheia"></div><div class="sk-barra"></div></div></section>
      </div>`;
    }
    return carregando();
  }
  const vazio = (ic, texto) => `<div class="vazio">${I(ic, 'g')}<span>${esc(texto)}</span></div>`;

  function grafico(valores, opcoes) {
    opcoes = opcoes || {};
    const vs = (valores || []).filter(v => v != null && !isNaN(v));
    if (vs.length < 2) return '';
    const L = 300, A = opcoes.altura || 60, max = opcoes.max || Math.max(...vs, 1), min = opcoes.min != null ? opcoes.min : 0;
    const pts = vs.map((v, i) => [i / (vs.length - 1) * L, A - 3 - ((v - min) / Math.max(max - min, 1)) * (A - 8)]);
    const linha = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    return `<svg class="${opcoes.cls || ''}" viewBox="0 0 ${L} ${A}" preserveAspectRatio="none" aria-hidden="true"><path d="${linha} L ${L} ${A} L 0 ${A} Z" fill="currentColor" fill-opacity=".10"/><path class="gpc-u-7f3889" d="${linha}" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
  }

  function anel(pct, tamanho, espessura, centro) {
    const r = (tamanho - espessura) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct || 0));
    return `<svg class="gpc-u-bd293c" width="${tamanho}" height="${tamanho}" viewBox="0 0 ${tamanho} ${tamanho}" aria-hidden="true">
      <circle cx="${tamanho / 2}" cy="${tamanho / 2}" r="${r}" fill="none" stroke="currentColor" stroke-opacity=".14" stroke-width="${espessura}"/>
      <circle class="gpc-u-7f3889" cx="${tamanho / 2}" cy="${tamanho / 2}" r="${r}" fill="none" stroke-width="${espessura}" stroke-linecap="round" stroke-dasharray="${c * p / 100} ${c}" transform="rotate(-90 ${tamanho / 2} ${tamanho / 2})"/>
      ${centro ? `<text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" fill="currentColor" class="u-svg-num" font-weight="700" font-size="${tamanho / 3.4}">${centro}</text>` : ''}</svg>`;
  }

  /* ------------------------------------------------------------------ avisos, dicas e folhas */
  function aviso(ic, texto, ms) {
    const box = $('#avisos');
    if (!box) return;
    const ehErro = ic === 'erro';
    // Evita empilhamento de toasts informativos e deduplica alertas de erro idênticos
    if (!ehErro) {
      box.querySelectorAll('.aviso:not(.erro-persist)').forEach(n => n.remove());
    } else {
      const txtNorm = String(texto || '').trim();
      box.querySelectorAll('.aviso.erro-persist').forEach(n => {
        if ((n.dataset.msg || '') === txtNorm) n.remove();
      });
      const atuais = box.querySelectorAll('.aviso.erro-persist');
      if (atuais.length >= 2) atuais[0].remove();
    }
    const el = document.createElement('div');
    const icCls = (ic === 'ok' || ic === 'confirmar') ? 'ic-bounce' : '';
    el.className = 'aviso' + (ehErro ? ' erro-persist' : '');
    if (ehErro) el.dataset.msg = String(texto || '').trim();
    el.setAttribute('role', ehErro ? 'alert' : 'status');
    el.innerHTML = `<span class="${icCls} u-ifx">${I(ic)}</span><span class="u-f1">${esc(texto)}</span>`
      + (ehErro ? `<button type="button" class="aviso-fechar" aria-label="Fechar alerta">✕</button>` : '');
    if (ehErro) {
      const bf = el.querySelector('.aviso-fechar');
      if (bf) bf.addEventListener('click', () => el.remove());
      box.appendChild(el);
      return; // Apple Accessibility: alertas de erro permanecem visíveis até o usuário fechar
    }
    box.appendChild(el);
    setTimeout(() => el.remove(), ms || 3200);
  }
  const erro = e => aviso('erro', e && e.message ? e.message : String(e));

  let resolverFolha = null;
  let ultimoFocoFolha = null;
  let ultimoFocoSel = null;
  function focaveisEm(raiz) {
    if (!raiz) return [];
    return Array.from(raiz.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'))
      .filter(el => el.offsetParent !== null && !el.hidden);
  }
  function seletorFoco(el) {
    if (!el || !(el instanceof HTMLElement)) return null;
    if (el.id) return '#' + CSS.escape(el.id);
    if (el.dataset && el.dataset.a) return `[data-a="${CSS.escape(el.dataset.a)}"]`;
    if (el.dataset && el.dataset.ir) return `[data-ir="${CSS.escape(el.dataset.ir)}"]`;
    return null;
  }
  function folha(html, aoMontar, classe) {
    ultimoFocoFolha = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ultimoFocoSel = seletorFoco(ultimoFocoFolha);
    document.querySelectorAll('#avisos .aviso').forEach(a => {
      if (a.textContent && a.textContent.includes('Novo por aqui')) a.remove();
    });
    $('#folha').className = 'vidro' + (classe ? ' ' + classe : '');
    $('#folha').innerHTML = html;
    $('#fundo').classList.add('on');
    aoMontar && aoMontar($('#folha'));
    const focs = focaveisEm($('#folha'));
    if (focs.length && window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
      try { focs[0].focus({ preventScroll: true }); } catch (_) {}
    }
    return new Promise(ok => { resolverFolha = ok; });
  }
  function restaurarFocoFolha(alvo, sel) {
    const el = (alvo && document.contains(alvo)) ? alvo : (sel ? document.querySelector(sel) : null);
    if (el && typeof el.focus === 'function') {
      try { el.focus({ preventScroll: true }); } catch (_) {}
    }
  }
  function fecharFolha(valor) {
    const v = $('#folha video'); if (v) { v.pause(); Voz.parar(); }
    $('#fundo').classList.remove('on');
    const alvoFoco = ultimoFocoFolha; ultimoFocoFolha = null;
    const selFoco = ultimoFocoSel; ultimoFocoSel = null;
    restaurarFocoFolha(alvoFoco, selFoco);
    const r = resolverFolha; resolverFolha = null;
    r && r(valor);
    if (selFoco) setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) restaurarFocoFolha(null, selFoco);
    }, 0);
  }
  $('#fundo').addEventListener('click', e => { if (e.target.id === 'fundo') fecharFolha(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const popAberto = $('.crd-pop.aberto');
      if (popAberto) { fecharPopoversCrd(); return; }
      if ($('#fundo.on')) { fecharFolha(false); return; }
      $('.visor.expandido') && $('.visor.expandido').classList.remove('expandido');
      return;
    }
    // Ativação acessível por Enter/Espaço em controles [role="button"] (ex.: cartão da Ponte) sem repetição acidental
    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
      const act = document.activeElement;
      if (act && act.getAttribute('role') === 'button' && !['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA'].includes(act.tagName)) {
        e.preventDefault();
        act.click();
        return;
      }
    }
    // Evita acionamento repetido segurando Enter/Espaço em botões de energia ou confirmação
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) {
      const act = document.activeElement;
      if (act && (act.closest('[data-energia], [data-esp], [data-folha="sim"]') || act.matches('[data-energia], [data-esp], [data-folha="sim"]'))) {
        e.preventDefault();
        return;
      }
    }
    // Focus Trap dentro de modais (#folha) e popovers abertos (.crd-pop.aberto) conforme Apple HIG Focus and Selection
    if (e.key === 'Tab') {
      const trapRaiz = $('#fundo.on') ? $('#folha') : $('.crd-pop.aberto');
      if (trapRaiz) {
        const focs = focaveisEm(trapRaiz);
        if (!focs.length) return;
        const prim = focs[0], ult = focs[focs.length - 1];
        if (e.shiftKey && (document.activeElement === prim || !trapRaiz.contains(document.activeElement))) { e.preventDefault(); ult.focus(); }
        else if (!e.shiftKey && (document.activeElement === ult || !trapRaiz.contains(document.activeElement))) { e.preventDefault(); prim.focus(); }
        return;
      }
    }
    // Navegação direcional por setas em Grupos de Foco (Apple iPadOS/macOS Focus Groups)
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      const act = document.activeElement;
      if (!act || ['INPUT', 'TEXTAREA', 'SELECT'].includes(act.tagName)) return;
      const grupo = act.closest('#barra, #trilho, .segmentos, .menu-grade, .crd-pop.aberto, .crd-bar, #crd-dock-mob, .escala-seg, .hw-abas, .diagrama-hw-abas-esq, .hw-modo-grupo');
      if (!grupo) return;
      const itens = focaveisEm(grupo);
      const idx = itens.indexOf(act);
      if (idx < 0 || itens.length < 2) return;
      const passo = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
      e.preventDefault();
      itens[(idx + passo + itens.length) % itens.length].focus();
    }
  });

  /** Ação perigosa: pergunta e, com a trava ligada ou Modo Assistivo, confirma duas vezes / identidade. */
  async function confirmar(ic, titulo, texto) {
    if (!await perguntar(ic, titulo, texto)) return false;
    if (prefs.confirmacaoDupla) {
      if (!await perguntar(ic, 'Confirmação final', 'Modo Assistivo ativo: confirme novamente para ' + String(titulo || 'continuar').replace(/\?$/, '').toLowerCase() + '.')) return false;
    }
    return verificarIdentidade();
  }
  /** Pergunta simples de sim/não. */
  async function perguntar(ic, titulo, texto) {
    const p = folha(`<div class="grande"><div class="ico">${I(ic)}</div><h3>${esc(titulo)}</h3>${texto ? `<div class="suave">${esc(texto)}</div>` : ''}</div>
      <div class="acoes">${btn('cancelar', 'Cancelar', 'g r', 'data-folha="nao"')}${btn('confirmar', 'Confirmar', 'g r cheio', 'data-folha="sim"')}</div>`);
    if (ultimaFoiVoz && prefs.voz && Voz.suportaOuvir) {
      Voz.falar(titulo + '? Diga sim ou não.', async () => {
        if (!resolverFolha) return;
        try { const r = Voz.confirmou(await Voz.ouvir()); if (r !== null && resolverFolha) fecharFolha(r); } catch (e) { }
      });
    }
    return !!(await p);
  }

  /* ------------------------------------------------------------------ trava: PIN, Face ID e digital */
  const ehApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  const icBio = () => ehApple ? 'biometria' : /Android/.test(navigator.userAgent) ? 'digital' : 'biometria';
  const nomeBio = () => ehApple ? 'Face ID / Touch ID' : /Android/.test(navigator.userAgent) ? 'Digital ou rosto' : 'Windows Hello';

  async function verificarIdentidade(forcar) {
    if (!Trava.ativa() || (!prefs.travaAcoes && !forcar)) return true;
    if (Trava.temBiometria()) { try { await Trava.confirmarBiometria(); return true; } catch (e) { } }
    return pedirPin('Confirme com o seu PIN');
  }

  function htmlTeclado(comBio) {
    const t = n => `<button type="button" class="tecla" data-tecla="${n}" aria-label="${n}">${n}</button>`;
    return `<div class="pontos" aria-hidden="true">${'<i></i>'.repeat(6)}</div><div class="msg-pin" role="alert"></div>
      <div class="teclado">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(t).join('')}
      ${comBio ? `<button type="button" class="tecla esp" data-tecla="bio" data-dica="${esc(nomeBio())}" aria-label="${esc(nomeBio())}">${I(icBio(), 'g')}</button>` : '<span></span>'}
      ${t(0)}<button type="button" class="tecla esp" data-tecla="apagar" data-dica="Apagar" aria-label="Apagar">${I('apagar')}</button></div>`;
  }
  /** Liga o teclado numérico. aoCompletar(pin) devolve true (ok) ou uma mensagem de erro. */
  function montarTeclado(raiz, aoCompletar, aoBio) {
    let pin = '', ocupado = false;
    const pontos = raiz.querySelectorAll('.pontos i'), msg = raiz.querySelector('.msg-pin');
    const desenhar = () => pontos.forEach((p, i) => p.classList.toggle('on', i < pin.length));
    const digitar = async t => {
      if (ocupado) return;
      if (t === 'bio') return aoBio && aoBio();
      if (t === 'apagar') { pin = pin.slice(0, -1); return desenhar(); }
      if (pin.length >= 6) return;
      pin += t; desenhar(); if (navigator.vibrate) navigator.vibrate(5);
      if (pin.length === 6) {
        ocupado = true; msg.textContent = '';
        const r = await aoCompletar(pin);
        ocupado = false;
        if (r !== true) { msg.textContent = r || ''; raiz.querySelector('.pontos').classList.add('erro'); setTimeout(() => raiz.querySelector('.pontos').classList.remove('erro'), 450); pin = ''; desenhar(); }
      }
    };
    raiz.addEventListener('click', e => { const b = e.target.closest('[data-tecla]'); if (b) { e.stopPropagation(); digitar(b.dataset.tecla); } });
    const teclas = e => { if (!raiz.isConnected) return document.removeEventListener('keydown', teclas); if (/^\d$/.test(e.key)) digitar(e.key); else if (e.key === 'Backspace') digitar('apagar'); };
    document.addEventListener('keydown', teclas);
  }

  function pedirPin(titulo) {
    const p = folha(`<div class="grande"><div class="ico">${I('pin')}</div><h3>${esc(titulo)}</h3></div>${htmlTeclado(false)}
      <div class="acoes">${btn('cancelar', 'Cancelar', 'g r', 'data-folha="nao"')}</div>`);
    montarTeclado($('#folha'), async pin => { try { await Trava.destravarPin(pin); fecharFolha(true); return true; } catch (e) { return e.message; } });
    return p;
  }

  async function criarPin() {
    let primeiro = null;
    const p = folha(`<div class="grande"><div class="ico">${I('pin')}</div><h3 id="titulo-pin">Crie um PIN de 6 números</h3></div>${htmlTeclado(false)}
      <div class="acoes">${btn('cancelar', 'Cancelar', 'g r', 'data-folha="nao"')}</div>`);
    montarTeclado($('#folha'), async pin => {
      if (!primeiro) { primeiro = pin; $('#titulo-pin').textContent = 'Repita o PIN'; return ''; }
      if (pin !== primeiro) { primeiro = null; $('#titulo-pin').textContent = 'Crie um PIN de 6 números'; return 'Os PINs não conferem'; }
      fecharFolha(pin); return true;
    });
    return p;
  }

  let travaAberta = null;
  function mostrarTrava() {
    if (travaAberta) return travaAberta;
    const el = $('#trava');
    el.innerHTML = `<div class="caixa-trava">
      <div class="orbe ligado gpc-u-56935c"><div class="miolo gpc-u-30bea2">${I('trava', 'gg')}</div></div>
      <b class="u-fs-lg">NOPC</b>${htmlTeclado(Trava.temBiometria())}
      <button type="button" class="link-suave" data-esqueci="1">Esqueci o PIN</button></div>`;
    el.classList.add('on');
    document.body.classList.add('travado');
    travaAberta = new Promise(ok => {
      const pronto = () => { el.classList.remove('on'); el.innerHTML = ''; document.body.classList.remove('travado'); travaAberta = null; ok(); };
      const bio = async () => { try { await Trava.destravarBiometria(); pronto(); } catch (e) { const m = el.querySelector('.msg-pin'); if (m && e.name !== 'NotAllowedError') m.textContent = e.message; } };
      montarTeclado(el, async pin => { try { await Trava.destravarPin(pin); pronto(); return true; } catch (e) { return e.message; } }, bio);
      el.querySelector('[data-esqueci]').addEventListener('click', async () => {
        if (!window.confirm('Sem o PIN não dá para abrir os dados guardados. Apagar o pareamento deste aparelho e começar de novo?')) return;
        limparTodosSnapshots(); Trava.apagarTudo(); par = null; chat = []; pronto();
      });
      if (Trava.temBiometria()) setTimeout(bio, 350);
    });
    return travaAberta;
  }
  let escondidoEm = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      escondidoEm = Date.now();
      return;
    }
    if (Trava.ativa() && escondidoEm && Date.now() - escondidoEm > (+prefs.travaTempo || 0) * 60000) {
      Trava.bloquear();
      mostrarTrava();
    }
    // Ao focar ou reabrir a aba, revalida túnel apenas em servidor local (evita 404 em hospedagem estática)
    try {
      const hostRemoto = /\.(pages\.dev|github\.io|vercel\.app|netlify\.app)$/i.test(location.hostname) || (cx && cx.modoRemotoEstatico);
      if (!hostRemoto) {
        fetch('/api/local?garantir=0&t=' + Date.now(), { cache: 'no-store' }).catch(() => {});
      }
      if (typeof folhaConectarAtiva !== 'undefined' && folhaConectarAtiva && $('#fundo.on')) {
        const btnSrv = $('#bt-atualizar-servidor');
        if (btnSrv) btnSrv.click();
      }
    } catch (e) { }
  });

  // dicas: passe o mouse (desktop) ou segure o dedo 380ms (celular) sobre qualquer ícone para ver o nome da função
  const dica = $('#dica');
  let dicaTimer = null;
  let dicaAutoHide = null;
  let toqueDicaTimer = null;
  let toqueStartX = 0, toqueStartY = 0;
  let toqueMostrouDica = false;
  let suprimirClickAte = 0;

  function mostrarDica(el, porToque, tx, ty) {
    if (!el || !dica) return;
    const t = el.getAttribute('data-dica') || el.getAttribute('aria-label');
    if (!t) return;
    clearTimeout(dicaAutoHide);
    dica.textContent = t;
    dica.classList.toggle('toque-on', !!porToque);
    dica.classList.add('on');
    let r = el.isConnected ? el.getBoundingClientRect() : null;
    if (!r || (r.width === 0 && r.height === 0)) {
      if (tx != null && ty != null) r = { left: tx - 24, top: ty - 24, right: tx + 24, bottom: ty + 24, width: 48, height: 48 };
      else return esconderDica();
    }
    const w = dica.offsetWidth || 120;
    const h = dica.offsetHeight || 34;
    let x = r.left + r.width / 2 - w / 2;
    x = Math.max(10, Math.min(window.innerWidth - w - 10, x));
    const margem = porToque ? 14 : 10;
    let y = r.top - h - margem;
    if (y < 10) y = r.bottom + margem;
    if (y + h > window.innerHeight - 10) y = Math.max(10, window.innerHeight - h - 10);
    dica.style.left = Math.round(x) + 'px';
    dica.style.top = Math.round(y) + 'px';
  }
  const esconderDica = () => {
    clearTimeout(dicaTimer);
    clearTimeout(dicaAutoHide);
    clearTimeout(toqueDicaTimer);
    dica.classList.remove('on', 'toque-on');
  };

  // Desktop: passar o mouse mostra o nome da função (suprime title nativo para evitar tooltip duplo)
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(dicaTimer);
    const el = e.target.closest('[data-dica]');
    if (!el) { esconderDica(); return; }
    if (el.hasAttribute('title')) {
      if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', el.getAttribute('title'));
      el.removeAttribute('title');
    }
    dicaTimer = setTimeout(() => mostrarDica(el, false), 650);
  });
  document.addEventListener('pointerout', e => {
    if (e.pointerType !== 'mouse') return;
    const de = e.target.closest('[data-dica]');
    const para = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('[data-dica]') : null;
    if (de && de !== para) esconderDica();
  });
  document.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') esconderDica();
  }, { passive: true });
  document.addEventListener('scroll', esconderDica, { passive: true, capture: true });
  window.addEventListener('blur', esconderDica);

  // Celular (touch): pressionar um pouco (~380ms) mostra o nome da função SEM disparar o clique ao soltar
  document.addEventListener('touchstart', e => {
    clearTimeout(toqueDicaTimer);
    toqueMostrouDica = false;
    if (e.touches.length !== 1) { esconderDica(); return; }
    const el = e.target.closest('[data-dica]');
    if (!el) { esconderDica(); return; }
    const t0 = e.touches[0];
    toqueStartX = t0.clientX;
    toqueStartY = t0.clientY;
    toqueDicaTimer = setTimeout(() => {
      toqueMostrouDica = true;
      suprimirClickAte = Date.now() + 900;
      mostrarDica(el, true, toqueStartX, toqueStartY);
      if (navigator.vibrate) try { navigator.vibrate(14); } catch (_) {}
    }, 380);
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (!toqueDicaTimer || e.touches.length !== 1) return;
    const t0 = e.touches[0];
    if (Math.hypot(t0.clientX - toqueStartX, t0.clientY - toqueStartY) > 12) {
      clearTimeout(toqueDicaTimer);
      toqueDicaTimer = null;
    }
  }, { passive: true });

  const fimToqueDica = () => {
    clearTimeout(toqueDicaTimer);
    toqueDicaTimer = null;
    if (toqueMostrouDica) {
      toqueMostrouDica = false;
      suprimirClickAte = Date.now() + 450;
      clearTimeout(dicaAutoHide);
      dicaAutoHide = setTimeout(() => dica.classList.remove('on', 'toque-on'), 1200);
    }
  };
  document.addEventListener('touchend', fimToqueDica, { passive: true });
  document.addEventListener('touchcancel', fimToqueDica, { passive: true });
  document.addEventListener('contextmenu', e => {
    if (e.target.closest && e.target.closest('[data-dica]') && (toqueMostrouDica || Date.now() < suprimirClickAte)) {
      e.preventDefault();
    }
  });
  document.addEventListener('click', e => {
    if (Date.now() < suprimirClickAte) {
      e.preventDefault();
      e.stopImmediatePropagation();
      suprimirClickAte = 0;
    }
  }, true);

  /* ------------------------------------------------------------------ estado do PC */
  const ESTADOS = {
    ligado: ['Ligado', 'estado_ligado'], repouso: ['Em repouso', 'estado_repouso'], desligado: ['Desligado', 'estado_desligado'],
    reiniciando: ['Reiniciando', 'estado_reiniciando'], sem_sinal: ['Sem sinal', 'estado_sem_sinal'], ligando: ['Ligando', 'ligar'], conectando: ['Conectando', 'conexao']
  };
  function estadoPC() {
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && cx && (cx.httpAtivo || cx.online)) return 'ligado';
    if (!cx || !cx.online) return 'conectando';
    const e = cx.estado;
    if (ligandoAte > Date.now() && (!e || e.estado !== 'ligado')) return 'ligando';
    if (!e) return cx && cx.httpAtivo ? 'ligado' : 'sem_sinal';
    if (e.estado === 'ligado' && Date.now() - e.ts > 150000) return (cx && cx.httpAtivo) ? 'ligado' : 'sem_sinal';
    return ESTADOS[e.estado] ? e.estado : 'sem_sinal';
  }
  const pcLigado = () => estadoPC() === 'ligado';
  const URL_PWA_FIXA = 'https://joaovitorpalharesdasilva20-collab.github.io/gerenciador-pc-app';
  const KEY_LINK_FIXO = 'gpc_link_fixo';
  function obterLinkFixoSalvo() {
    try {
      const salvo = (localStorage.getItem(KEY_LINK_FIXO) || '').trim();
      if (/^https?:\/\/.+/i.test(salvo)) return salvo.replace(/\/+$/, '');
    } catch (_) { }
    if (location.protocol.startsWith('http') && !/trycloudflare\.com$/i.test(location.hostname) && !/^(localhost|127\.0\.0\.1)$/i.test(location.hostname)) {
      return (location.origin + location.pathname).replace(/\/+$/, '');
    }
    return URL_PWA_FIXA;
  }
  function salvarLinkFixo(raw) {
    const limpo = String(raw || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\/.+/i.test(limpo)) throw new Error('Informe um endereço válido começando com https://');
    localStorage.setItem(KEY_LINK_FIXO, limpo);
    return limpo;
  }
  function linkPwaPermanente() {
    try {
      const base = obterLinkFixoSalvo();
      const cod = par && window.Conexao && typeof window.Conexao.gerarCodigo === 'function'
        ? window.Conexao.gerarCodigo(par)
        : (location.hash && location.hash.startsWith('#par=') ? location.hash.slice(5) : '');
      return cod ? `${base}/#par=${cod}` : `${base}/`;
    } catch (_) { return `${URL_PWA_FIXA}/`; }
  }
  const espOnline = () => {
    if (!cx) return false;
    if (cx.demo) return true;
    const agoraS = Date.now() / 1000;
    const normTs = v => { const n = Number(v || 0); return n > 1e12 ? n / 1000 : n; };
    if (cx.esp && cx.esp.online) {
      const ts = normTs(cx.esp.ts || cx.esp.bateria_ts || 0);
      if (ts === 0 || (agoraS - ts) < 600) return true;
    }
    if (cx.espNos && Object.values(cx.espNos).some(n => {
      if (!n || !n.online) return false;
      const ts = normTs(n.ts || n.bateria_ts || 0);
      return ts === 0 || (agoraS - ts) < 600;
    })) return true;
    const pb = (cx.resumo && cx.resumo.ponte_bateria) || (cx.estado && cx.estado.ponte_bateria);
    if (pb) {
      const tsPb = normTs(pb.ts || pb.timestamp || 0);
      if (tsPb > 0 && (agoraS - tsPb) < 600) return true;
      if (Array.isArray(pb.pontes) && pb.pontes.some(p => p && p.online)) return true;
    }
    return false;
  };

  function bateriaPonte() {
    const agoraS = Date.now() / 1000;
    const normTs = v => { const n = Number(v || 0); return n > 1e12 ? Math.round(n / 1000) : n; };
    const candidatos = [];
    const esp = cx && cx.esp;
    if (esp) {
      const nv = esp.bateria_nivel != null ? esp.bateria_nivel : (esp.bateria && esp.bateria.nivel != null ? esp.bateria.nivel : null);
      if (nv != null && !isNaN(Number(nv))) {
        const tsEsp = normTs(esp.bateria_ts || (esp.bateria && esp.bateria.ts) || esp.ts || 0);
        candidatos.push({
          nivel: Math.max(0, Math.min(100, Math.round(Number(nv)))),
          carregando: Boolean(esp.bateria_carregando != null ? esp.bateria_carregando : (esp.bateria && esp.bateria.carregando)),
          fonte_energia: esp.fonte_energia || (esp.bateria && esp.bateria.fonte_energia) || null,
          ts: tsEsp,
          online: Boolean(esp.online) && (cx.demo || (tsEsp > 0 && (agoraS - tsEsp) < 300)),
          modelo: esp.modelo || 'Motorola',
          temp_c: esp.bateria_temp != null ? esp.bateria_temp : (esp.bateria && esp.bateria.temp_c != null ? esp.bateria.temp_c : null),
          papel: esp.papel || 'primaria',
          pontes: [],
          fonte: 'ponte-mqtt'
        });
      }
    }
    const pushPC = (pb, fonte) => {
      if (pb && pb.nivel != null && !isNaN(Number(pb.nivel))) {
        const tsPc = normTs(pb.ts || pb.timestamp || 0);
        candidatos.push({
          nivel: Math.max(0, Math.min(100, Math.round(Number(pb.nivel)))),
          carregando: Boolean(pb.carregando),
          fonte_energia: pb.fonte_energia || null,
          ts: tsPc,
          online: tsPc > 0 && (agoraS - tsPc) < 300,
          modelo: pb.modelo || 'Motorola',
          temp_c: pb.temp_c != null ? pb.temp_c : null,
          papel: pb.papel || 'primaria',
          pontes: Array.isArray(pb.pontes) ? pb.pontes : [],
          fonte
        });
      }
    };
    if (cx && cx.resumo && cx.resumo.ponte_bateria) pushPC(cx.resumo.ponte_bateria, 'pc-resumo');
    if (cx && cx.estado && cx.estado.ponte_bateria) pushPC(cx.estado.ponte_bateria, 'pc-estado');

    // Monta visão ao vivo do cluster a partir de esp/nos/+ (funciona 24/7 mesmo com o PC desligado)
    let pontesLista = [];
    const nosObj = cx && cx.espNos ? cx.espNos : null;
    const nosChaves = nosObj ? Object.keys(nosObj) : [];
    if (nosChaves.length) {
      pontesLista = nosChaves.map(nid => {
        const n = nosObj[nid] || {};
        const tsNo = normTs(n.bateria_ts || (n.bateria && n.bateria.ts) || n.ts || 0);
        const nvRaw = n.bateria_nivel != null ? n.bateria_nivel : (n.bateria && n.bateria.nivel != null ? n.bateria.nivel : null);
        const tempRaw = n.bateria_temp != null ? n.bateria_temp : (n.bateria && n.bateria.temp_c != null ? n.bateria.temp_c : null);
        const noOnline = Boolean(n.online) && (cx.demo || (agoraS - normTs(n.ts || 0)) < 180);
        const prio = n.prioridade != null ? Number(n.prioridade) : (n.papel === 'primaria' ? 0 : 1);
        return {
          no_id: n.no_id || nid,
          modelo: n.modelo || nid,
          papel: n.papel || (prio === 0 ? 'primaria' : 'reserva'),
          prioridade: prio,
          online: noOnline,
          nivel: nvRaw != null && !isNaN(Number(nvRaw)) ? Math.max(0, Math.min(100, Math.round(Number(nvRaw)))) : null,
          carregando: Boolean(n.bateria_carregando != null ? n.bateria_carregando : (n.bateria && n.bateria.carregando)),
          fonte_energia: n.fonte_energia || (n.bateria && n.bateria.fonte_energia) || null,
          temp_c: tempRaw != null && !isNaN(Number(tempRaw)) ? Number(tempRaw) : null,
          ts: tsNo,
          ip: n.ip || null,
          versao: n.versao || null,
          bot_failover_ativo: Boolean(n.bot_failover_ativo)
        };
      }).sort((a, b) => a.prioridade - b.prioridade);
      const ativo = pontesLista.find(p => p.online && p.nivel != null && p.papel === 'reserva-ativa')
        || pontesLista.find(p => p.online && p.nivel != null)
        || pontesLista.find(p => p.nivel != null);
      if (ativo) {
        candidatos.push({
          nivel: ativo.nivel,
          carregando: ativo.carregando,
          fonte_energia: ativo.fonte_energia || null,
          ts: ativo.ts,
          online: ativo.online,
          modelo: ativo.modelo,
          temp_c: ativo.temp_c,
          papel: ativo.papel,
          pontes: [],
          fonte: 'cluster-mqtt'
        });
      }
    } else {
      const listaPc = candidatos.find(c => c.pontes && c.pontes.length)?.pontes || [];
      pontesLista = listaPc.map((x, idx) => {
        const tsX = normTs(x.ts || 0);
        return {
          no_id: x.no_id || `no-${idx}`,
          modelo: x.modelo || 'Android',
          papel: x.papel || (idx === 0 ? 'primaria' : 'reserva'),
          prioridade: x.prioridade != null ? Number(x.prioridade) : idx,
          online: x.online != null ? Boolean(x.online) : (tsX ? (agoraS - tsX) < 300 : true),
          nivel: x.nivel != null ? Math.round(Number(x.nivel)) : null,
          carregando: Boolean(x.carregando),
          fonte_energia: x.fonte_energia || null,
          temp_c: x.temp_c != null ? Number(x.temp_c) : null,
          ts: tsX,
          bot_failover_ativo: Boolean(x.bot_failover_ativo)
        };
      }).sort((a, b) => a.prioridade - b.prioridade);
    }

    const pontesTotal = pontesLista.length;
    const pontesOnline = pontesLista.filter(p => p.online).length;
    const botFailoverNo = pontesLista.find(p => p.online && p.bot_failover_ativo) || null;

    if (!candidatos.length) {
      return { disponivel: false, nivel: null, carregando: false, fonte_energia: null, ts: 0, modelo: 'Motorola', temp_c: null, papel: 'primaria', pontes: pontesLista, pontesOnline, pontesTotal, botFailoverNo, online: espOnline(), alertaBaixa: false, alertaTemp: false, alertaUsbPc: false, classeCor: 'off' };
    }
    candidatos.sort((a, b) => ((b.online ? 1 : 0) - (a.online ? 1 : 0)) || ((b.ts || 0) - (a.ts || 0)));
    const best = candidatos[0];
    const fresco = best.ts > 0 && (agoraS - best.ts) < 900;
    const online = (pontesTotal > 0 ? pontesOnline > 0 : (espOnline() && (best.ts === 0 || fresco))) || fresco;
    const alertaTemp = best.temp_c != null && Number(best.temp_c) >= 42;
    const fonteEnergia = best.fonte_energia || (pontesLista.find(p => p.online && p.modelo === best.modelo)?.fonte_energia) || null;
    const alertaUsbPc = fonteEnergia === 'usb' || pontesLista.some(p => p.online && p.fonte_energia === 'usb');
    const classeCor = alertaTemp ? 'critico' : (best.carregando ? 'ok' : (best.nivel >= 50 ? 'ok' : (best.nivel >= 20 ? 'aviso' : 'critico')));
    return {
      disponivel: true,
      nivel: best.nivel,
      carregando: best.carregando,
      fonte_energia: fonteEnergia,
      ts: best.ts,
      modelo: best.modelo,
      temp_c: best.temp_c,
      papel: best.papel,
      pontes: pontesLista,
      pontesOnline,
      pontesTotal,
      botFailoverNo,
      online,
      alertaBaixa: best.nivel < 20 && !best.carregando,
      alertaTemp,
      alertaUsbPc,
      classeCor
    };
  }

  function ehAppInstalado() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }

  function htmlCardPonteMotorola() {
    const bp = bateriaPonte();
    const online = bp.online;
    const pctTxt = bp.disponivel ? `${bp.nivel}%` : '—';
    const tempTxt = bp.temp_c != null ? ` · ${bp.temp_c}°C` : '';
    const failoverTag = bp.pontesTotal > 1
      ? `<span class="chip ${bp.pontesOnline >= 2 ? 'on' : ''}" data-live="ponte-failover-chip">Failover ${bp.pontesOnline}/${bp.pontesTotal}</span>`
      : (bp.papel === 'reserva-ativa' ? `<span class="chip on">Reserva Ativa</span>` : '');
    const botTag = bp.botFailoverNo
      ? `<span class="chip on">🤖 Bot Reserva</span>`
      : '';
    const estadoTxt = !bp.disponivel
      ? (online ? 'Ponte online · aguardando leitura da bateria…' : 'Ponte offline ou sem leitura recente')
      : (bp.fonte_energia === 'usb' ? 'Carregando na USB do PC' : (bp.carregando ? 'Carregando na tomada' : (bp.alertaBaixa ? 'Bateria baixa — conecte o carregador!' : 'Na bateria · pronto para Wake-on-LAN')));
    const quandoTxt = bp.ts ? `Atualizado ${ha(bp.ts * 1000)}` : (online ? 'Conectada 24/7' : '');
    return `
      <section class="cartao vidro c12 card-ponte-bat ${(bp.alertaBaixa || bp.alertaTemp) ? 'alerta-critico' : ''}" data-a="ponte-detalhe" role="button" tabindex="0" aria-label="Detalhes da bateria da Ponte">
        <div class="ponte-bat-linha">
          <div class="ponte-bat-ico ${bp.classeCor}">${I('bateria')}</div>
          <div class="ponte-bat-info">
            <div class="ponte-bat-topo">
              <b>Ponte ${esc(bp.modelo)}</b>
              <span class="chip ${online ? 'on' : ''}">${online ? '● Online 24/7' : 'Offline'}</span>
              ${failoverTag}${botTag}
            </div>
            <span class="suave peq" data-live="ponte-bat-estado">${esc(estadoTxt + tempTxt)}${quandoTxt ? ' · ' + esc(quandoTxt) : ''}</span>
          </div>
          <div class="ponte-bat-num ${bp.classeCor}">
            <span data-live="ponte-bat-pct">${esc(pctTxt)}</span>${bp.carregando ? I('raio', 'p') : ''}
          </div>
        </div>
        ${bp.disponivel ? `<div class="barra fina ponte-bat-barra ${bp.classeCor}"><i data-live-bar="ponte-bat" data-w="${bp.nivel}%"></i></div>` : ''}
        ${bp.alertaUsbPc ? `<div class="ponte-usb-aviso"><span class="linha u-g6">${I('raio', 'p')}<span>Carregando na USB do PC (passa para bateria quando o PC desligar)</span></span></div>` : ''}
        ${bp.alertaTemp ? `<div class="ponte-bat-alerta"><span class="linha u-g6">${I('temp', 'p')}<span>Temperatura alta na ponte (${bp.temp_c}°C)! Verifique o carregador/ventilação.</span></span></div>` : ''}
        ${bp.alertaBaixa ? `<div class="ponte-bat-alerta"><span class="linha u-g6">${I('alerta', 'p')}<span>Bateria da ponte abaixo de 20% fora do carregador.${bp.pontesTotal > 1 ? ` Cluster ${bp.pontesOnline}/${bp.pontesTotal} assume automaticamente se desligar.` : ` Conecte o ${esc(bp.modelo)} na tomada.`}</span></span></div>` : ''}
      </section>`;
  }

  function folhaPonteDetalhe() {
    const bp = bateriaPonte();
    const online = bp.online;
    const esp = cx && cx.esp;
    const ipTxt = (esp && esp.ip) ? esp.ip : 'Rede local';
    const verTxt = (esp && esp.versao) ? String(esp.versao).replace(/^android-/, 'v') : 'ADB/MQTT';
    const rotuloPapel = x => {
      if (x.papel === 'reserva-ativa') return `Reserva Ativa · T${x.prioridade}`;
      if (x.papel === 'primaria' || x.prioridade === 0) return 'Primária · T0';
      return `Reserva · T${x.prioridade}`;
    };
    const energiaTxt = !bp.disponivel ? '—'
      : (bp.fonte_energia === 'usb' ? '🔌 USB do PC (bateria se desligar)'
        : (bp.fonte_energia === 'ac' ? '⚡ Tomada (AC)'
          : (bp.fonte_energia === 'wireless' ? '⚡ Carregamento sem fio'
            : (bp.carregando ? '⚡ Carregando' : '🔋 Na bateria'))));
    const listaCluster = bp.pontes && bp.pontes.length
      ? `<div class="ponte-detalhe-box u-mt10"><b class="u-fs-xs-85">Cluster de Pontes (${bp.pontesOnline}/${bp.pontesTotal} online)</b>${bp.pontes.map(x => `<div class="linha sep"><span><i class="ponte-no-dot ${x.online ? 'on' : ''}"></i>${esc(x.modelo || 'Android')} <small class="suave">(${esc(rotuloPapel(x))})</small>${x.fonte_energia === 'usb' ? '<small class="ponte-usb-tag">🔌 USB</small>' : ''}${x.bot_failover_ativo ? ' <small class="chip on u-pad-chip">🤖 Bot</small>' : ''}</span><b>${x.online ? (x.nivel != null ? x.nivel + '%' : 'ON') : 'Offline'}${x.online && x.carregando ? ' ⚡' : ''}${x.online && x.temp_c != null ? ` · ${x.temp_c}°C` : ''}</b></div>`).join('')}</div>`
      : '';
    folha(`<div class="grande">
        <div class="ico">${I('bateria')}</div>
        <h3>Ponte ${esc(bp.modelo)}</h3>
        <p class="suave u-mt6-0">${online ? `Conectada 24/7 (Wake-on-LAN ativo${bp.pontesTotal > 1 ? ` · ${bp.pontesOnline}/${bp.pontesTotal} nós` : ''})` : 'Sem sinal recente da ponte'}</p>
      </div>
      <div class="ponte-detalhe-box">
        <div class="linha sep"><span>Nível de bateria</span><b class="ponte-txt-${bp.classeCor}">${bp.disponivel ? bp.nivel + '%' : 'Aguardando leitura'}</b></div>
        <div class="linha sep"><span>Energia</span><b>${energiaTxt}</b></div>
        ${bp.temp_c != null ? `<div class="linha sep"><span>Temperatura</span><b class="${bp.alertaTemp ? 'ponte-txt-critico' : ''}">${bp.temp_c}°C</b></div>` : ''}
        ${bp.botFailoverNo ? `<div class="linha sep"><span>Bot Telegram</span><b class="ponte-txt-ok">🤖 Failover em ${esc(bp.botFailoverNo.modelo)}</b></div>` : ''}
        <div class="linha sep"><span>Última leitura</span><b>${bp.ts ? ha(bp.ts * 1000) : '—'}</b></div>
        <div class="linha sep"><span>Rede / Versão</span><b>${esc(ipTxt)} · ${esc(verTxt)}</b></div>
      </div>
      ${listaCluster}
      ${bp.alertaUsbPc ? `<div class="ponte-usb-aviso u-mt10">🔌 Um celular da ponte está carregando na USB do PC. Para 24/7 sem descarregar com o PC desligado, prefira um carregador de tomada.</div>` : ''}
      ${bp.alertaBaixa ? `<div class="ponte-bat-alerta u-mt12">⚠️ Bateria crítica (${bp.nivel}%). ${bp.pontesTotal > 1 ? `Cluster ${bp.pontesOnline}/${bp.pontesTotal} pronto para assumir!` : `Conecte o ${esc(bp.modelo)} na tomada!`}</div>` : ''}
      <div id="wol-teste-res" class="wol-teste-res" hidden></div>
      <div class="acoes u-mt16">
        ${online ? `<button type="button" class="bt" data-a="testar-wol-cluster" data-dica="Testar Wake-on-LAN" aria-label="Testar Wake-on-LAN">${I('wol')}<span>Testar WoL</span></button>` : ''}
        ${!pcLigado() ? `<button type="button" class="bt cheio" data-a="ligar" data-dica="Ligar PC à distância" aria-label="Ligar PC à distância">${I('ligar')}<span>Ligar PC</span></button>` : ''}
        <button type="button" class="bt" data-folha="nao">Fechar</button>
      </div>`);
  }

  function folhaGuiaIphone() {
    const urlFixa = obterLinkFixoSalvo();
    const ehTemp = /trycloudflare\.com$/i.test(location.hostname);
    folha(`<div class="grande">
        <div class="ico">${I('qrcode')}</div>
        <h3>Instalar como App no iPhone</h3>
        <p class="suave u-mt6-0">Tenha o ícone do NOPC na Tela de Início sem barras do navegador.</p>
      </div>
      ${ehTemp ? `<div class="ponte-bat-alerta u-my12">⚠️ Você abriu pelo túnel temporário <b>trycloudflare.com</b> (ele cai quando o PC desliga). Use o <b>link fixo permanente</b> abaixo no Safari!</div>` : ''}
      <ol class="guia-iphone-passos">
        <li>Abra o <b>link fixo permanente</b> abaixo no <b>Safari</b> (ou Chrome no iOS 16.4+).</li>
        <li>Toque no botão <b>Compartilhar</b> (quadrado com seta para cima ⬆️).</li>
        <li>Role e toque em <b>Adicionar à Tela de Início</b> → <b>Adicionar</b>.</li>
        <li>Abra pelo novo ícone <b>PC</b> na sua tela principal e cole o código de pareamento uma única vez.</li>
      </ol>
      <div class="campo u-mt10"><input type="url" id="url-app-fixo" value="${esc(urlFixa)}" placeholder="https://..." aria-label="Endereço fixo do aplicativo"></div>
      <div class="acoes u-mt14 u-wrap">
        <button type="button" class="bt" data-a="salvar-link-fixo" aria-label="Salvar link fixo">${I('ok', 'p')}<span>Salvar link fixo</span></button>
        <button type="button" class="bt cheio" data-a="copiar-url-app" aria-label="Copiar Link Fixo">${I('copiar', 'p')}<span>Copiar link</span></button>
        <button type="button" class="bt" data-folha="nao">Fechar</button>
      </div>`);
  }

  /* ------------------------------------------------------------------ navegação */
  function irPara(p) {
    if (p === 'menu') return abrirMenu();
    if (!PAGINAS.includes(p)) p = 'inicio';
    const anterior = pagina;
    pagina = p;
    if (anterior === 'webcam' && p !== 'webcam') { camAtiva = false; camAuto = false; }
    if (p === 'webcam') { camAtiva = true; camAuto = true; }
    if (location.hash !== '#/' + p) history.replaceState(null, '', '#/' + p);
    timers.forEach(t => clearInterval(t)); timers.clear();
    render();
    window.scrollTo({ top: 0 });
  }
  window.abrirMonitorTela = function (numMonitor) {
    const m = parseInt(numMonitor, 10);
    if (m >= 0 && m <= 3) telaMonitor = m;
    irPara('tela');
  };
  // um timer por nome e por página: render() chama montar() várias vezes e não pode criar timers repetidos
  const repetir = (nome, fn, ms) => { if (!timers.has(nome)) timers.set(nome, setInterval(() => { if (!document.hidden) fn(); }, ms)); };

  function nomePagina(p) {
    const f = TODAS_FERRAMENTAS.find(x => x.id === p);
    return f ? f.nome : nomeIcone(p);
  }

  function abrirMenu() {
    const pagsVisiveis = PAGINAS.filter(p => ferramentaVisivel(p));
    const descPorId = {};
    TODAS_FERRAMENTAS.forEach(f => { descPorId[f.id] = f.desc; });
    descPorId.inicio = 'Energia, status e visão geral';
    descPorId.ajustes = 'Pareamento, IA, trava e tema';
    const cards = pagsVisiveis.map(p => `
      <button type="button" class="menu-card icone-so ${p === pagina ? 'ativo' : ''}" data-ir="${p}" data-dica="${esc(nomePagina(p))}" aria-label="${esc(nomePagina(p))}">
        <span class="menu-ico">${I(iconePagina(p))}</span>
      </button>`).join('');
    const bannerIphone = !ehAppInstalado() ? `
      <button type="button" class="banner-instalar-iphone" data-a="guia-iphone" data-dica="Instalar como App no iPhone" aria-label="Instalar como App no iPhone">
        <span>📲</span>
        <div><b>Colocar como App no iPhone</b><small>Toque para ver o passo a passo no Safari / Chrome</small></div>
      </button>` : '';
    folha(`<div class="linha sep u-mb14">
        <span class="linha" data-dica="Todas as Funções" aria-label="Todas as Funções">${I('menu', 'g')}</span>
        <div class="linha u-g6">
          ${btn('pincel', 'Aparência e Tema', 'p r', 'data-a="aparencia"')}
          ${btn('qrcode', 'Conectar / PWA', 'p r', 'data-a="qr-celular"')}
          ${btn('ajustes', 'Personalizar', 'p r', 'data-a="personalizar-ferramentas"')}
        </div>
      </div>
      ${bannerIphone}
      <div class="menu-grade icone-so">${cards}</div>`);
  }

  const ROTULOS_BARRA = { inicio: 'Início', tela: 'Tela', mouse: 'Mouse', saude: 'Saúde', menu: 'Menu' };
  const ROTULOS_TRILHO = {
    inicio: 'Painel Central', tela: 'Tela 60 FPS', mouse: 'Mouse', webcam: 'Webcam',
    saude: 'Saúde', armazenamento: 'Discos', apps: 'Apps', assistente: 'NEXUS IA',
    memoria: 'Memória', controle: 'Controles', financas: 'Finanças',
    relatorio: 'Relatório', manual: 'Manual', ajustes: 'Ajustes'
  };
  const SUBTITULOS_PAG = {
    inicio: 'Controle do PC, monitoramento de recursos e atalhos rápidos',
    tela: 'Espelhamento em 60 FPS, seleção de monitores e entrada remota',
    mouse: 'Trackpad de precisão, gestos táteis e teclado remoto',
    webcam: 'Transmissão ao vivo, modo Sentinela e captura instantânea',
    saude: 'Telemetria em tempo real, hardware 3D, GPU e otimização',
    armazenamento: 'Discos físicos, partições e limpeza inteligente de arquivos',
    apps: 'Aplicativos instalados, inicialização e processos ativos',
    assistente: 'Assistente de voz local NEXUS e automação por comandos',
    memoria: 'Fatos salvos, contexto operacional e histórico de aprendizado',
    controle: 'Brilho de monitores, volume, mídia, gestos Stark e ponte',
    financas: 'Saldo, projeções de 30 dias, categorias e recorrentes',
    relatorio: 'Diagnóstico consolidado e exportação do sistema',
    manual: 'Guia interativo de ícones, comandos de voz e atalhos',
    ajustes: 'Pareamento, aparência WAVES, segurança e ferramentas visíveis'
  };
  const GRUPOS_TRILHO = [
    { titulo: 'OPERAÇÃO', itens: ['inicio', 'tela', 'mouse', 'webcam'] },
    { titulo: 'SISTEMA', itens: ['saude', 'armazenamento', 'apps', 'controle'] },
    { titulo: 'INTELIGÊNCIA', itens: ['assistente', 'memoria', 'financas'] },
    { titulo: 'UTILITÁRIOS', itens: ['relatorio', 'manual', 'ajustes'] }
  ];
  try {
    if (localStorage.getItem('gpc_sidebar_col') === '1') document.documentElement.dataset.sidebar = 'compacta';
  } catch (_) { }

  function renderNav() {
    const bp = bateriaPonte();
    const btTrilho = p => {
      const badge = (p === 'controle' && bp.pontesOnline > 0) ? `<span class="trilho-badge">${bp.pontesOnline}</span>` : '';
      return `<button class="nav ${p === pagina ? 'ativo' : ''}" data-ir="${p}" data-dica="${esc(nomePagina(p))}" title="${esc(nomePagina(p))}" aria-label="${esc(nomePagina(p))}"${p === pagina ? ' aria-current="page"' : ''}>${I(iconePagina(p))}<span class="pc-rotulo trilho-rotulo">${esc(ROTULOS_TRILHO[p] || nomePagina(p))}</span>${badge}</button>`;
    };
    const btBarra = p => `<button class="nav nav-tab ${p === pagina ? 'ativo' : ''}" data-ir="${p}" data-dica="${esc(nomePagina(p))}" aria-label="${esc(nomePagina(p))}"${p === pagina ? ' aria-current="page"' : ''}>${I(iconePagina(p))}</button>`;
    const barraVisivel = BARRA.filter(p => p === 'menu' || p === 'inicio' || ferramentaVisivel(p));
    const foraDaBarra = !barraVisivel.includes(pagina);
    const gruposHtml = GRUPOS_TRILHO.map(g => {
      const vis = g.itens.filter(p => p === 'ajustes' || p === 'inicio' || ferramentaVisivel(p));
      if (!vis.length) return '';
      return `<div class="trilho-grupo-lbl pc-rotulo">${esc(g.titulo)}</div>${vis.map(btTrilho).join('')}`;
    }).join('');
    $('#trilho').innerHTML = `
      <div class="trilho-topo">
        <div class="trilho-brand-wrap">
          <span class="trilho-logo-mark" aria-hidden="true">${I('nopc')}</span>
          <div class="trilho-marca pc-rotulo">
            <div class="trilho-marca-linha"><b>NOPC</b><span class="trilho-ver">v${esc(VERSAO)}</span></div>
          </div>
        </div>
        <button type="button" class="trilho-colapsar" data-a="sidebar-toggle" data-dica="Recolher ou expandir menu" title="Recolher ou expandir menu" aria-label="Recolher ou expandir menu">${I('menu', 'p')}</button>
      </div>
      ${gruposHtml}`;
    $('#barra').innerHTML = barraVisivel.map(p => p === 'menu'
      ? `<button class="nav nav-tab ${foraDaBarra ? 'ativo' : ''}" data-ir="menu" data-dica="Mais funções" aria-label="Mais funções">${I('menu')}</button>`
      : btBarra(p)).join('');
  }

  function renderTopo() {
    const est = estadoPC(), [rotulo] = ESTADOS[est];
    const nome = (cx && cx.estado && cx.estado.nome) || (par && par.n) || 'NOPC';
    const clsPonto = est === 'ligado' ? 'on' : est === 'ligando' ? 'alerta' : '';
    const subTitulo = `${rotulo}${cx && cx.demo ? ' · demo' : (cx && cx.modoRemotoEstatico ? ' · PWA' : '')}`;
    const bp = bateriaPonte();
    const clsContagem = bp.pontesOnline >= bp.pontesTotal ? 'ok' : (bp.pontesOnline >= 2 ? 'aviso' : 'critico');
    const badgeNos = bp.pontesTotal > 1 ? `<em class="ponte-contagem ${clsContagem}" aria-label="${bp.pontesOnline} de ${bp.pontesTotal} pontes online">${bp.pontesOnline}/${bp.pontesTotal}</em>` : '';
    const dicaPonte = (bp.disponivel ? `Ponte ${bp.modelo}: ${bp.nivel}%${bp.carregando ? ' (Carregando)' : ''}` : `Ponte ${bp.modelo}: ${bp.online ? 'online' : 'offline'}`) + (bp.pontesTotal > 1 ? ` · ${bp.pontesOnline}/${bp.pontesTotal} pontes online` : '');
    const pillPonteBat = `
      <button type="button" class="luz-ponte-bat ${bp.classeCor} ${bp.alertaBaixa ? 'pulsando' : ''}" data-a="ponte-detalhe" data-dica="${esc(dicaPonte)}" aria-label="Bateria da ponte Motorola">
        ${I('bateria', 'p')}<span>${bp.disponivel ? `${bp.nivel}%` : (bp.online ? 'ON' : 'OFF')}</span>${bp.disponivel && bp.carregando ? I('raio', 'p') : ''}${badgeNos}
      </button>`;
    const ehPC = ehFormatoPC();
    const tituloPag = pagina === 'inicio' ? 'Painel Central' : nomePagina(pagina);
    const blocoEsq = ehPC
      ? `<div class="nome topo-waves-head">
          <b title="${esc(tituloPag)}">${esc(tituloPag)}</b>
        </div>`
      : `<div class="pag" data-dica="${esc(nomePagina(pagina))}" role="img" aria-label="${esc(nomePagina(pagina))}">${I(iconePagina(pagina))}</div>
        <div class="nome">
          <b title="${esc(nome)}">${esc(nome)}</b>
          <span><i class="status-ponto ${clsPonto}" aria-hidden="true"></i><span data-live="topo-status">${esc(subTitulo)}</span></span>
        </div>`;
    const pillPc = ehPC
      ? `<span class="topo-pc-pill" title="${esc(nome)}"><i class="status-ponto ${clsPonto}" aria-hidden="true"></i><span>${esc(nome)}</span><em data-live="topo-status">${esc(subTitulo)}</em></span>`
      : '';
    $('#topo').innerHTML = `
      ${blocoEsq}
      <div class="luzes">
        ${pillPc}
        ${pillPonteBat}
        ${prefs.voz ? `<button type="button" class="luz voz-topo" data-a="voz-rapida" data-dica="Falar comando de voz" aria-label="Falar comando de voz">${I('microfone')}</button>` : ''}
        <button type="button" class="luz luz-assist-topo ${pagina === 'assistente' ? 'on' : ''}" data-ir="assistente" data-dica="Assistente IA" aria-label="Assistente IA">${I('assistente')}</button>
        <button type="button" class="luz ocultar-mobile" data-a="qr-celular" data-dica="Conectar celular por QR Code" aria-label="Conectar celular por QR Code">${I('qrcode')}</button>
        <button type="button" class="luz ajuda ocultar-mobile ${viuAjuda() ? '' : 'chamando'}" data-a="ajuda" data-dica="Ajuda em vídeo" aria-label="Ajuda em vídeo">${I('ajuda')}</button>
        <div class="luz luz-nuvem-topo ${cx && cx.online ? 'on' : ''}" data-dica="${cx && cx.online ? 'Conexão segura ativa' : 'Sem conexão com o servidor'}" role="img" aria-label="Conexão">${I('conexao')}</div>
        <div class="luz ocultar-mobile ${espOnline() ? 'on' : ''}" data-dica="${espOnline() ? 'Ponte de ligação online' : 'Ponte de ligação offline'}" role="img" aria-label="Ponte">${I('ponte')}</div>
        <button type="button" class="luz luz-reiniciar-srv ${reiniciandoServidor ? 'girando' : ''}" data-a="servidor-reiniciar" data-dica="Reiniciar servidor NOPC" title="Reiniciar servidor NOPC" aria-label="Reiniciar servidor NOPC" ${reiniciandoServidor ? 'disabled' : ''}>${I('reiniciar')}</button>
      </div>`;
  }

  function usuarioEditando() {
    if ($('#fundo.on')) return true;
    const el = document.activeElement;
    if (!el) return false;
    const tag = (el.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function atualizarTelemetriaDOM() {
    if (pagina !== 'inicio') return false;
    const setTxt = (k, val) => { const el = document.querySelector(`#pagina [data-live="${k}"]`); if (el) el.textContent = val; };
    const setBar = (k, pct) => {
      const el = document.querySelector(`#pagina [data-live-bar="${k}"]`);
      if (el && pct != null && !isNaN(pct)) el.style.width = Math.max(0, Math.min(100, pct)) + '%';
    };
    const bp = bateriaPonte();
    if (bp.disponivel) {
      setTxt('ponte-bat-pct', `${bp.nivel}%`);
      setBar('ponte-bat', bp.nivel);
      const qTxt = bp.ts ? ` · Atualizado ${ha(bp.ts * 1000)}` : '';
      const eTxt = bp.carregando ? 'Carregando na tomada' : (bp.alertaBaixa ? 'Bateria baixa — conecte o carregador!' : 'Na bateria · pronto para Wake-on-LAN');
      const tTxt = bp.temp_c != null ? ` · ${bp.temp_c}°C` : '';
      setTxt('ponte-bat-estado', eTxt + tTxt + qTxt);
      if (bp.pontesTotal > 1) setTxt('ponte-failover-chip', `Failover ${bp.pontesOnline}/${bp.pontesTotal}`);
    }
    const r = cx && cx.resumo;
    if (!r || !pcLigado()) return bp.disponivel;
    if (!document.querySelector('#pagina [data-live="cpu"]')) return false;
    setTxt('uptime', `ligado há ${duracao(r.uptime_s)}`);
    setTxt('cpu', n1(r.cpu));
    setBar('cpu', r.cpu);
    setTxt('ram', n1(r.ram_pct));
    setTxt('ram-extra', bytes(r.ram_usada));
    setBar('ram', r.ram_pct);
    setTxt('temp', r.temp_cpu != null ? String(Math.round(r.temp_cpu)) : '—');
    setBar('temp', r.temp_cpu);
    setTxt('disco', r.disco_sistema_pct != null ? n1(r.disco_sistema_pct) : '—');
    setBar('disco', r.disco_sistema_pct);
    setTxt('rede', velocidade(r.rede_down));
    setTxt('rede-extra', '↑ ' + velocidade(r.rede_up));
    setTxt('uptime-val', duracao(r.uptime_s));
    return true;
  }

  let estadoDesenhado = null;  // estado do PC quando a página foi desenhada
  let ultimaPaginaRenderizada = null;
  function render() {
    esconderDica();
    const mesmaPagina = pagina === ultimaPaginaRenderizada;
    const scrollAnterior = mesmaPagina ? window.scrollY : 0;
    ultimaPaginaRenderizada = pagina;
    estadoDesenhado = estadoPC();
    renderNav();
    const pareado = !!(par || (cx && cx.demo));
    document.body.classList.toggle('modo-crd', pareado && pagina === 'tela' && pcLigado() && telaImersiva);
    $('#barra').style.display = pareado ? '' : 'none';
    $('#trilho').style.visibility = pareado ? '' : 'hidden';
    if (!pareado) { $('#topo').innerHTML = ''; $('#pagina').innerHTML = telaBoasVindas(); $('#fab').hidden = true; return; }
    renderTopo();
    if (pagina !== 'tela' && window.TelaWebRTC) {
      if (window.TelaWebRTC.desmontarTudo) window.TelaWebRTC.desmontarTudo();
      else if (window.TelaWebRTC.ativo()) window.TelaWebRTC.desconectar(true);
    }
    if (pagina !== 'webcam' && window.WebcamWebRTC && window.WebcamWebRTC.ativo()) {
      window.WebcamWebRTC.desconectar(true);
    }
    if (pagina === 'saude' || pagina === 'relatorio') {
      if (hw3dLimparTimer) { clearTimeout(hw3dLimparTimer); hw3dLimparTimer = null; }
    } else if (window.Hardware3D) {
      if (window.Hardware3D.pausarTodas) window.Hardware3D.pausarTodas();
      if (!hw3dLimparTimer && window.Hardware3D.destruirTodas) {
        hw3dLimparTimer = setTimeout(() => {
          hw3dLimparTimer = null;
          if (pagina !== 'saude' && pagina !== 'relatorio' && window.Hardware3D && window.Hardware3D.destruirTodas) {
            window.Hardware3D.destruirTodas();
          }
        }, 8000);
      }
    }
    if (hw3dObserver) { hw3dObserver.disconnect(); hw3dObserver = null; }
    const pg = PAG[pagina];
    $('#pagina').innerHTML = pg.html();
    if (window.GPCEstilo) window.GPCEstilo.hidratar($('#pagina'));
    if (pagina === 'saude' || pagina === 'relatorio') {
      const hidratarBlocoHw = (alvo) => {
        if (!alvo || !alvo.isConnected || (pagina !== 'saude' && pagina !== 'relatorio')) return;
        const dadosSaude = cache.saude || (relatorio && relatorio.s) || null;
        const hwDados = (dadosSaude && dadosSaude.hardware) || window._ultimoHw;
        if (window.Hardware2D && window.Hardware2D.hidratar3D) {
          if (alvo.classList.contains('hw-lazy-slot')) {
            const host = alvo.parentElement;
            const cid = alvo.dataset.hwCid || (pagina === 'saude' ? 'hw2d-saude' : 'hw2d-relatorio');
            if (host) host.innerHTML = window.Hardware2D.renderizarSecao(hwDados, cid);
            const w = document.getElementById(cid);
            if (w) window.Hardware2D.hidratar3D(w.id, dadosSaude);
          } else if (alvo.id) {
            window.Hardware2D.hidratar3D(alvo.id, dadosSaude);
          }
        } else {
          garantirHardware2D().then(() => {
            if (pagina !== 'saude' && pagina !== 'relatorio') return;
            const elAtual = document.querySelector('#pagina .hw-lazy-slot') || document.querySelector('#pagina .diagrama-hw-wrapper[id]');
            if (elAtual) hidratarBlocoHw(elAtual);
          }).catch(() => { });
        }
      };
      const blocosHw = Array.from(document.querySelectorAll('#pagina .diagrama-hw-wrapper[id], #pagina .hw-lazy-slot'));
      if (blocosHw.length) {
        const temInstanciaPronta = blocosHw.some(b => b.id && window.Hardware3D && window.Hardware3D.temInstancia && window.Hardware3D.temInstancia(b.id));
        if (forcar3dImediato || temInstanciaPronta || typeof IntersectionObserver !== 'function') {
          forcar3dImediato = false;
          blocosHw.forEach(b => hidratarBlocoHw(b));
        } else {
          hw3dObserver = new IntersectionObserver((entries) => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                const alvo = entry.target;
                if (hw3dObserver) hw3dObserver.unobserve(alvo);
                hidratarBlocoHw(alvo);
              }
            }
          }, { rootMargin: '140px 0px' });
          blocosHw.forEach(b => hw3dObserver.observe(b));
        }
      }
    }
    pg.montar && pg.montar();
    if (mesmaPagina && scrollAnterior > 0 && pagina !== 'assistente') {
      requestAnimationFrame(() => { if (pagina === ultimaPaginaRenderizada) window.scrollTo(0, scrollAnterior); });
    }
    // Auto-indexação silenciosa de botões do painel na memória do NEXUS + prefetch ocioso de módulos secundários (zero bloqueio no boot)
    if (cx && !cx.demo && cx.online && pcLigado()) {
      const agendarSync = () => {
        if (!window._gpcPrefetchOk && document.head) {
          window._gpcPrefetchOk = true;
          ['financas.js?v=7', 'hardware2d.js?v=7'].forEach(href => {
            if (!document.head.querySelector(`link[rel="prefetch"][href="${href}"]`)) {
              const lk = document.createElement('link');
              lk.rel = 'prefetch';
              lk.as = 'script';
              lk.href = href;
              document.head.appendChild(lk);
            }
          });
        }
        if (window.GPCNexus) {
          window.GPCNexus.sincronizarBotoesPainel(cx, pagina);
        } else {
          garantirNexus().then(() => window.GPCNexus && window.GPCNexus.sincronizarBotoesPainel(cx, pagina)).catch(() => { });
        }
      };
      if (window.GPCNexus) agendarSync();
      else if (typeof requestIdleCallback === 'function') requestIdleCallback(agendarSync, { timeout: 2500 });
      else setTimeout(agendarSync, 1800);
    }
    // Botão flutuante #fab mantido oculto para nunca sobrepor controles no celular (voz integrada na cápsula do topo)
    const fab = $('#fab');
    if (fab) {
      fab.hidden = true;
      fab.innerHTML = I('microfone', 'g');
      fab.setAttribute('aria-label', 'Falar um comando');
    }
  }
  // Atualiza sem destruir o DOM/teclado durante telemetria: faz patch cirúrgico na Home ou protege campos em edição
  const atualizarSe = (...ps) => {
    if (estadoPC() !== estadoDesenhado) return render();
    if (pagina === 'inicio' && ps.includes('inicio') && atualizarTelemetriaDOM()) {
      renderTopo();
      return;
    }
    if (pagina === 'controle' && ps.includes('controle')) {
      const chip = document.querySelector('#pagina [data-live="ctrl-esp-chip"]');
      if (chip) {
        const esp = cx && cx.esp;
        chip.textContent = `${espOnline() ? 'online' : 'offline'}${esp && esp.led != null ? ' · LED ' + (esp.led ? 'aceso' : 'apagado') : ''}`;
        renderTopo();
        return;
      }
    }
    if (pagina === 'webcam' || pagina === 'tela') {
      renderNav();
      renderTopo();
      return;
    }
    if (ps.includes(pagina) && !usuarioEditando()) return render();
    renderNav();
    renderTopo();
  };

  /* ------------------------------------------------------------------ ações comuns */
  async function ligar() {
    if (!cx) return;
    const e = estadoPC();
    if (e === 'ligado') { aviso('ok', 'O PC já está ligado'); falarSe('O PC já está ligado.'); return; }
    if (!espOnline()) {
      falarSe('A ponte de ligação não enviou sinal recente, mas posso tentar acordar o PC mesmo assim.');
      const resp = await folha(`<div class="grande"><div class="ico">${I('ponte')}</div><h3>Ponte sem sinal recente</h3>
        <div class="suave">Os celulares ponte (Moto G10 / Realme) podem estar em repouso de tela (Doze). Você pode tentar enviar o pacote Wake-on-LAN agora mesmo via MQTT.</div></div>
        <div class="acoes">${btn('cancelar', 'Cancelar', 'g r', 'data-folha="nao"')}${btn('ligar', 'Tentar ligar agora', 'g r cheio', 'data-folha="ok"')}</div>`);
      if (!resp) return;
    }
    try {
      await cx.comandoEsp('ligar');
      ligandoAte = Date.now() + 180000;
      aviso('ligar', 'Ligando o PC (Wake-on-LAN enviado)…');
      falarSe('Ligando a máquina.');
      render();
      const fim = setTimeout(() => { if (ligandoAte) { ligandoAte = 0; aviso('alerta', 'O PC não respondeu em 3 minutos. Confira o Wi-Fi da ponte e a energia.', 7000); render(); } }, 180000);
      const sair = cx.on('estado', st => {
        if (st.estado === 'ligado') { ligandoAte = 0; clearTimeout(fim); sair(); aviso('ok', 'PC ligado'); falarSe('Máquina ligada.'); render(); }
      });
    } catch (err) { erro(err); }
  }

  const MODOS = {
    desligar: ['desligar', 'Desligar o PC agora?'], reiniciar: ['reiniciar', 'Reiniciar o PC agora?'], hibernar: ['hibernar', 'Hibernar o PC?'],
    suspender: ['suspender', 'Suspender o PC?'], bloquear: ['bloquear', 'Bloquear a tela?'], desbloquear: ['trava', 'Desbloquear o PC agora?'], agendar: ['agendar', 'Agendar desligamento?'], cancelar: ['cancelar', 'Cancelar desligamento agendado?']
  };
  async function energia(modo, minutos, jaConfirmado) {
    if (!pcLigado()) { aviso('alerta', 'O PC não está ligado'); falarSe('O PC não está ligado.'); return; }
    if (modo === 'desbloquear') {
      try {
        await cx.pedir('desbloquear');
        aviso('trava', 'Digitando senha e desbloqueando...');
        falarSe('Desbloqueando o computador.');
      } catch (e) { erro(e); }
      return;
    }
    const [ic, pergunta] = MODOS[modo];
    const sensivel = !['bloquear', 'cancelar'].includes(modo);
    if (sensivel && !jaConfirmado) {
      const txt = modo === 'agendar' ? `O PC vai desligar em ${minutos} minutos.` : modo === 'hibernar' ? 'Tudo que está aberto fica salvo.' : modo === 'desligar' ? 'Programas abertos serão fechados.' : '';
      if (!await confirmar(ic, pergunta, txt)) return;
    }
    try {
      await cx.pedir('energia', { modo, minutos });
      const msgs = { desligar: 'Desligando o PC', reiniciar: 'Reiniciando o PC', hibernar: 'Hibernando o PC', suspender: 'Suspendendo o PC', bloquear: 'Tela bloqueada', agendar: `Desliga em ${minutos} min`, cancelar: 'Desligamento cancelado' };
      aviso(ic, msgs[modo]); falarSe(msgs[modo] + '.');
    } catch (e) { erro(e); }
  }

  async function acaoReiniciarServidor() {
    if (reiniciandoServidor) return;
    if (!await confirmar(
      'reiniciar',
      'Reiniciar servidor NOPC?',
      'Reinicia WebRTC/Webcam, Gestos, Bot Telegram, Ponte e o núcleo do NOPC sem desligar o PC nem perder o pareamento.'
    )) return;

    reiniciandoServidor = true;
    renderTopo();
    aviso('reiniciar', 'Reiniciando servidor NOPC...');

    const dormir = ms => new Promise(r => setTimeout(r, ms));
    const ehLocalHost = typeof location !== 'undefined' &&
      (location.hostname === '127.0.0.1' || location.hostname === 'localhost') &&
      location.protocol !== 'file:';

    try {
      if (cx && cx.demo) {
        await dormir(900);
        aviso('ok', 'Modo Demo: servidor NOPC reiniciado!');
        return;
      }

      if (ehLocalHost && (!cx || !cx.modoRemotoEstatico)) {
        const hdrs = typeof window.gpcAuthHeaders === 'function'
          ? window.gpcAuthHeaders({ 'Content-Type': 'application/json' })
          : { 'Content-Type': 'application/json' };
        let viaFallback = false;
        let resp = await fetch('/api/servidor/reiniciar', {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({ incluir_core: true }),
          cache: 'no-store',
        });
        if (resp.status === 404) {
          viaFallback = true;
          resp = await fetch('http://127.0.0.1:8767/servidor/reiniciar', {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({ incluir_core: false }),
            cache: 'no-store',
          });
        }
        let dados = {};
        try { dados = await resp.json(); } catch (_) { }
        if (!resp.ok || dados.ok === false) {
          throw new Error(dados.erro || `Falha ao reiniciar servidor (HTTP ${resp.status})`);
        }

        await dormir(1600);
        let voltouCore = false, voltouRtc = false;
        for (let i = 0; i < 18; i++) {
          try {
            const r1 = await fetch('/api/health?t=' + Date.now(), { cache: 'no-store' });
            voltouCore = r1.ok;
          } catch (_) { voltouCore = false; }
          try {
            const r2 = await fetch('http://127.0.0.1:8767/health?t=' + Date.now(), { cache: 'no-store' });
            voltouRtc = r2.ok;
          } catch (_) { voltouRtc = false; }
          if (voltouCore && voltouRtc) break;
          await dormir(1000);
        }

        if (cx && typeof cx.forcarReconexaoHttp === 'function') {
          await cx.forcarReconexaoHttp().catch(() => { });
        } else if (cx && typeof cx._tentarPulso === 'function') {
          await cx._tentarPulso().catch(() => { });
        }
        if (cx && typeof cx.pedir === 'function') {
          cx.pedir('resumo').then(r => { if (r) { cache.resumo = r; render(); } }).catch(() => { });
        }
        if (voltouCore && voltouRtc) {
          aviso('ok', viaFallback
            ? 'Serviços NOPC reiniciados! (Rode ATUALIZAR_EXE_NOPC.bat para reiniciar também o núcleo :8766)'
            : 'Servidor NOPC reiniciado e online!');
        } else {
          aviso('info', 'Reinício disparado; serviços ainda reconectando.');
        }
        return;
      }

      if (!cx || typeof cx.pedir !== 'function') {
        throw new Error('Conecte ao PC primeiro para reiniciar o servidor.');
      }
      const resRemoto = await cx.pedir('servidor_reiniciar', { incluir_core: true });
      if (resRemoto && resRemoto.erro) throw new Error(resRemoto.erro);
      await dormir(4000);
      if (typeof cx.pedir === 'function') {
        cx.pedir('resumo').then(r => { if (r) { cache.resumo = r; render(); } }).catch(() => { });
      }
      aviso('ok', 'Servidor NOPC reiniciado!');
    } catch (e) {
      erro(e);
    } finally {
      reiniciandoServidor = false;
      renderTopo();
    }
  }

  let midiaTocando = false;
  async function midia(tecla) {
    try {
      const t = String(tecla).toLowerCase().trim();
      if (t === 'play' || t === 'pause' || t === 'pausa' || t === 'play_pause') {
        midiaTocando = !midiaTocando;
        aviso(midiaTocando ? 'pause' : 'play', midiaTocando ? 'Pausando mídia…' : 'Reproduzindo mídia…');
      } else {
        aviso(tecla, nomeIcone(tecla));
      }
      await cx.pedir('midia', { tecla: t });
      render();
    } catch (e) { erro(e); }
  }

  function falarSe(texto) { if (ultimaFoiVoz && prefs.voz && prefs.falarRespostas) Voz.falar(texto); }

  /* ------------------------------------------------------------------ ponte NEXUS (voz R$ 0 + esfera neural 3D + memória de botões) */
  const apiNexus = () => ({ folha, irPara, paginaAtual: () => pagina, energia, confirmar, aviso, erro });
  function definirEstadoNexus(est) {
    const e = est || 'ocioso';
    const stHud = document.getElementById('nx-hud-estado');
    if (stHud) {
      stHud.dataset.est = e;
      stHud.textContent = e === 'ouvindo' ? 'NEXUS ouvindo…' : e === 'pensando' ? 'Processando sinapses…' : e === 'falando' ? 'NEXUS respondendo…' : 'Em espera · Neurônio ativo';
    }
    const palco = document.querySelector('.nx-hud-palco');
    if (palco) palco.classList.toggle('nx-palco-ativo', e !== 'ocioso');
    const eqPalco = document.getElementById('nx-palco-eq');
    if (eqPalco) eqPalco.classList.toggle('ativo', e === 'ouvindo' || e === 'falando');
    if (window.GPCNexus && window.GPCNexus.atualizarEstadoEsferas) {
      window.GPCNexus.atualizarEstadoEsferas(e);
    } else {
      garantirNexus().then(() => window.GPCNexus && window.GPCNexus.atualizarEstadoEsferas && window.GPCNexus.atualizarEstadoEsferas(e)).catch(() => { });
    }
  }
  function mostrarIlhaNexus(tipo, dados) {
    const d = Object.assign({ aoAbrir: () => irPara('assistente') }, dados || {});
    if (window.GPCNexus && window.GPCNexus.Ilha) {
      window.GPCNexus.Ilha.mostrar(tipo, d);
    } else {
      garantirNexus().then(() => window.GPCNexus && window.GPCNexus.Ilha && window.GPCNexus.Ilha.mostrar(tipo, d)).catch(() => { });
    }
  }
  function atualizarTextoIlhaNexus(txt) {
    if (window.GPCNexus && window.GPCNexus.Ilha) window.GPCNexus.Ilha.atualizarTexto(txt);
  }
  function fecharIlhaNexus() {
    if (window.GPCNexus && window.GPCNexus.Ilha) window.GPCNexus.Ilha.fechar();
  }
  function htmlEsferaNexus(tam, est) {
    if (window.GPCNexus && window.GPCNexus.htmlEsfera) {
      return window.GPCNexus.htmlEsfera({ tamanho: tam || 132, estado: est || 'ocioso' });
    }
    garantirNexus().then(() => window.GPCNexus && window.GPCNexus.montarEsferas && window.GPCNexus.montarEsferas()).catch(() => { });
    return `<div class="nx-orb-wrap nx-est-${est || 'ocioso'}" data-sz="${tam || 132}" data-nx-orb="1"><div class="nx-orb-halo" aria-hidden="true"></div><div class="nx-orb-core"><canvas class="nx-orb-canvas" aria-hidden="true"></canvas></div></div>`;
  }

  /* ------------------------------------------------------------------ comandos de voz / texto */
  async function executarFrase(frase) {
    // 1º: Roteador local NEXUS 0-token (só consulta :8768 se estiver ativo e parecer atalho local — zero atraso em perguntas de IA!)
    if (nexusEscutaGlobal && pareceAtalhoLocalNexus(frase) && pcLigado() && cx && !cx.demo && cx.online) {
      try {
        await garantirNexus();
        const rn = await window.GPCNexus.executarComando(cx, frase, {
          origem: ultimaFoiVoz ? 'painel_voz' : 'painel_texto',
          delegarIa: false,
          tocarAudio: false,
        }, apiNexus());
        if (rn && !rn.nao_local) {
          const falaTxt = rn.fala || '';
          if (rn.mp3 && falaTxt) Voz.guardarAudio(falaTxt, rn.mp3);
          if (falaTxt && pagina !== 'assistente' && !conversaAtiva) aviso('voz_premium', falaTxt, 4500);
          return falaTxt;
        }
      } catch (_) {}
    }
    const cmd = Voz.interpretar(frase);
    if (cmd) {
      switch (cmd.tipo) {
        case 'ligar': await ligar(); return '';
        case 'energia': await energia(cmd.modo, cmd.minutos); return '';
        case 'midia': if (!pcLigado()) { falarSe('O PC não está ligado.'); return ''; } await midia(cmd.tecla); mostrarIlhaNexus('midia', { titulo: nomeIcone(cmd.tecla), subtitulo: 'Controle de mídia · NOPC', progresso: 65, tocando: cmd.tecla !== 'mudo', autoFecharMs: 3000 }); return 'Feito.';
        case 'volume': if (!pcLigado()) { falarSe('O PC não está ligado.'); return ''; } await cx.pedir('definir_volume', { nivel: cmd.nivel }); mostrarIlhaNexus('midia', { titulo: `Volume em ${cmd.nivel}%`, subtitulo: 'Áudio do PC · NOPC', progresso: cmd.nivel, tocando: cmd.nivel > 0, autoFecharMs: 3000 }); return `Volume em ${cmd.nivel} por cento.`;
        case 'brilho': if (!pcLigado()) { falarSe('O PC não está ligado.'); return ''; } await cx.pedir('definir_brilho', { nivel: cmd.nivel }); mostrarIlhaNexus('midia', { titulo: `Brilho em ${cmd.nivel}%`, subtitulo: 'Brilho dos Monitores', progresso: cmd.nivel, tocando: false, autoFecharMs: 3000 }); return `Brilho em ${cmd.nivel} por cento.`;
        case 'fechar': if (!pcLigado()) { falarSe('O PC não está ligado.'); return ''; } await cx.pedir('janela', { acao: 'fechar', alvo: cmd.alvo }); aviso('cancelar', 'Fechando ' + cmd.alvo); return `Fechando ${cmd.alvo}.`;
        case 'desktop': if (!pcLigado()) { falarSe('O PC não está ligado.'); return ''; } await cx.pedir('janela', { acao: 'mostrar_area_de_trabalho', alvo: '' }); return 'Área de trabalho exibida.';
        case 'pesquisar': if (!pcLigado()) { falarSe('O PC não está ligado.'); return ''; } await cx.pedir('abrir_url', { url: 'https://www.google.com/search?q=' + encodeURIComponent(cmd.termo) }); aviso('buscar', 'Pesquisando ' + cmd.termo); return `Pesquisando ${cmd.termo} no Google.`;
        case 'otimizar': if (!pcLigado()) { falarSe('O PC não está ligado.'); return ''; } await cx.pedir('liberar_memoria'); aviso('ok', 'Memória RAM otimizada'); return 'Memória RAM otimizada.';
        case 'status': {
          if (!pcLigado()) { const t = 'O PC está ' + ESTADOS[estadoPC()][0].toLowerCase() + '.'; falarSe(t); aviso(ESTADOS[estadoPC()][1], t); return t; }
          const r = cx.resumo || await cx.pedir('resumo');
          const t = `Processador em ${Math.round(r.cpu)} por cento, memória em ${Math.round(r.ram_pct)} por cento${r.temp_cpu ? ', temperatura de ' + Math.round(r.temp_cpu) + ' graus' : ''}. Ligado há ${duracao(r.uptime_s)}.`;
          falarSe(t); aviso('saude', t, 6000); return t;
        }
        case 'abrir':
          if (!pcLigado()) { falarSe('O PC não está ligado.'); return ''; }
          try { const r = await cx.pedir('abrir_app', { nome: cmd.nome }); aviso('abrir', 'Abrindo ' + r.aberto); falarSe('Abrindo ' + r.aberto + '.'); return ''; }
          catch (e) { break; } // deixa a IA tentar
        case 'agendar_app':
          if (!pcLigado()) { falarSe('O PC não está ligado.'); return ''; }
          try {
            const txt = 'Abrir ' + cmd.nome;
            const r = await cx.pedir('criar_lembrete', { texto: txt, minutos: cmd.minutos, acao: 'abrir_app', alvo: cmd.nome });
            const msgConfirm = `Agendado para abrir ${cmd.nome} às ${r.quando}.`;
            aviso('lembrete', msgConfirm, 6000);
            falarSe(msgConfirm);
            return msgConfirm;
          } catch (e) { break; }
      }
    }
    if (!pcLigado()) { const t = 'O PC está ' + ESTADOS[estadoPC()][0].toLowerCase() + '. Diga "ligar máquina" para ligar.'; falarSe(t); aviso('info', t, 5000); return t; }
    const r = await perguntarIA(frase, ultimaFoiVoz);
    if (r && r.texto && ultimaFoiVoz && prefs.falarRespostas) return r.texto;
    return '';
  }

  let streamStatus = '';
  let streamTexto = '';
  let nexusHelperOfflineAte = 0;

  function pareceAtalhoLocalNexus(texto) {
    const t = String(texto || '').trim().toLowerCase();
    if (!t || t.length > 72 || t.includes('?')) return false;
    return /^(abrir|abre|ir para|mostrar|mostra|ativar|ativa|desativar|desativa|ligar|liga|desligar|desliga|volume|brilho|pausar|pausa|tocar|toca|mutar|mudo|minimizar|fechar|fecha|gesto|webcam|tela|mouse|financas|finanças|memoria|memória|saude|saúde|ajustes|relatorio|relatório|modo|bot[aã]o|clicar|clica)\b/.test(t);
  }

  function rolarChatFim() {
    const box = document.getElementById('chat');
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    requestAnimationFrame(() => {
      const b2 = document.getElementById('chat');
      if (b2) b2.scrollTop = b2.scrollHeight;
    });
  }

  function htmlMensagensChat() {
    const msgs = chat.map((m, i) => {
      if (m.papel === 'user') return `<div class="balao eu">${esc(m.texto)}</div>`;
      const pend = (m.pendentes || []).map((p, j) => `<div class="pendente">${I(MODOS[p.acao] ? MODOS[p.acao][0] : p.acao === 'desinstalar' ? 'desinstalar' : p.acao === 'encerrar' ? 'encerrar' : p.acao === 'limpar_temp' ? 'limpar' : p.acao === 'esvaziar_lixeira' ? 'lixeira' : 'atualizar')}<span>${esc(p.descricao || p.acao)}</span>
          ${p.estado === 'aguardando' ? btn('cancelar', 'Cancelar', 'p r', `data-pend-nao="${i}:${j}"`) + btn('confirmar', 'Confirmar', 'p r cheio', `data-pend="${i}:${j}"`) : I(p.estado === 'feito' ? 'ok' : p.estado === 'erro' ? 'erro' : 'cancelar')}</div>`).join('');
      const icAcao = { escrever_texto: 'teclado', enviar: 'enviar', apertar_teclas: 'teclado', focar_janela: 'janela', fechar: 'fechar_janela', controlar_janela: 'janela',
        abrir_arquivo_ou_pasta: 'pasta', criar_documento: 'documento', copiar_texto: 'copiar', definir_volume: 'vol_mais', definir_brilho: 'vidro_ef', pesquisar_no_navegador: 'buscar',
        criar_lembrete: 'lembrete', abrir_programa: 'abrir', abrir_site: 'site', midia: 'play', esquecer: 'apagar',
        pesquisar_web: 'internet', financas_resumo: 'financas', financas_lancar: 'financas', setup_hardware: 'hardware',
        enviar_print: 'tela', enviar_telegram: 'enviar', capturar_webcam: 'camera', controlar_gestos: 'controle',
        clicar_tela: 'mouse', criar_pasta: 'pasta', plano_energia: 'energia', macro_producao: 'play',
        gerenciar_tarefas: 'ok', encerrar_processo: 'fechar_janela', otimizar_render: 'saude', monitorar_render_gpu: 'hardware' };
      const feitos = (m.acoes || []).map(a => `<span class="chip-acao ${a.ok ? '' : 'falhou'}">${I(icAcao[a.acao] || 'ok', 'p')}${esc(a.texto)}</span>`).join('');
      const aprendeu = (m.aprendeu || []).map(r => `<span class="chip-acao memo" data-ir="memoria">${I('aprendeu', 'p')}${esc(r)}</span>`).join('');
      const imgs = (m.imagens || []).filter(im => im && im.jpeg).map((im, k) => `<div class="nx-print-wrap"><button type="button" class="nx-print-btn" data-nx-print="${i}:${k}" aria-label="Ampliar imagem"><img class="nx-print-img" src="data:image/jpeg;base64,${im.jpeg}" alt="${esc(im.legenda || 'Print da tela do PC')}" loading="lazy"></button><div class="nx-print-bar"><span class="suave peq">${esc(im.legenda || 'Print da tela')}${im.enviado_telegram ? ' · Telegram' : ''}</span><a class="bt p" href="data:image/jpeg;base64,${im.jpeg}" download="print_nopc_${m.ts || i}.jpg" aria-label="Salvar print">${I('baixar', 'p')}<span>Salvar</span></a></div></div>`).join('');
      const seg = m.latenciaMs ? ((m.latenciaMs / 1000).toFixed(1).replace('.', ',') + 's') : '';
      const modCurto = m.modelo ? m.modelo.replace(/^gemini-/, '').replace(/-latest$/, '').replace(/-preview$/, '') : '';
      const meta = (seg || modCurto) ? `<div class="nx-meta-chip">${esc([seg, modCurto, m.perfil === 'inteligente' ? 'análise' : ''].filter(Boolean).join(' · '))}</div>` : '';
      return `<div class="balao ia">${m.erro ? I('erro', 'p') : ''}${esc(m.texto)}${imgs}${pend}${feitos || aprendeu ? `<div class="chips-acao">${feitos}${aprendeu}</div>` : ''}${m.viuTela ? `<div class="mini">${I('ver_tela', 'p')}</div>` : ''}${meta}</div>`;
    }).join('');
    const vazioChat = `<div class="nx-chat-vazio">
        <span class="suave peq">${pcLigado() ? 'Toque no neurônio acima para conversar por voz ou digite qualquer comando abaixo.' : 'PC desligado. Toque no neurônio ou digite "ligar máquina".'}</span>
      </div>`;
    const bolhaStream = pensando ? `<div class="balao ia nx-stream-bolha" id="nx-stream-bolha"><div class="nx-stream-status${streamTexto && !streamStatus ? ' u-hide' : ''}" id="nx-stream-status">${esc(streamStatus || 'Conectando ao NEXUS…')}</div><div class="nx-stream-txt" id="nx-stream-txt">${esc(streamTexto)}</div><span class="digitando${streamTexto ? ' u-hide' : ''}" id="nx-stream-dots"><i></i><i></i><i></i></span></div>` : '';
    return `${msgs || (pensando ? '' : vazioChat)}${bolhaStream}`;
  }

  function atualizarChatDOM(rolar = true) {
    if (pagina !== 'assistente') return false;
    const box = document.getElementById('chat');
    const palco = document.querySelector('.nx-assist-shell .nx-hud-palco');
    if (!box || !palco) return false;
    const deveCompactar = chat.length > 0 || pensando;
    if (palco.classList.contains('compacto') !== deveCompactar) {
      render();
      return true;
    }
    const prevScroll = box.scrollTop;
    box.innerHTML = htmlMensagensChat();
    const estAtual = pensando ? (streamTexto ? 'falando' : 'pensando') : 'ocioso';
    definirEstadoNexus(estAtual);
    if (rolar) rolarChatFim();
    else box.scrollTop = prevScroll;
    return true;
  }

  function atualizarBotaoEscutaNexus() {
    const bt = document.querySelector('.nx-assist-shell .nx-wake-btn');
    if (!bt) return false;
    bt.classList.toggle('on', !!nexusEscutaGlobal);
    bt.disabled = !!nexusEscutaBusy;
    const rot = bt.querySelector('.nx-wake-txt');
    if (rot) rot.textContent = nexusEscutaBusy ? 'Alternando…' : (nexusEscutaGlobal ? 'IAE NEXUS · Ativo fora do NOPC' : 'IAE NEXUS · Desligado');
    return true;
  }

  function atualizarBolhaStream() {
    const elSt = document.getElementById('nx-stream-status');
    const elTxt = document.getElementById('nx-stream-txt');
    const elDots = document.getElementById('nx-stream-dots');
    if (elSt) {
      elSt.textContent = streamStatus || 'Conectando ao NEXUS…';
      elSt.classList.toggle('u-hide', !!streamTexto && !streamStatus);
    }
    if (elTxt) elTxt.textContent = streamTexto;
    if (elDots) elDots.classList.toggle('u-hide', !!streamTexto);
    rolarChatFim();
  }

  async function pedirAssistenteSSE(payload, aoDelta) {
    const podeSSE = cx && !cx.demo && !cx.modoRemotoEstatico && (
      cx.httpAtivo || (typeof location !== 'undefined' && /^(127\.0\.0\.1|localhost)$/i.test(location.hostname))
    );
    if (!podeSSE || typeof ReadableStream === 'undefined') return null;
    const hdrs = typeof window.gpcAuthHeaders === 'function'
      ? window.gpcAuthHeaders({ 'Content-Type': 'application/json', 'Accept': 'text/event-stream' })
      : { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 145000);
    try {
      const resp = await fetch('/api/assistente/stream', {
        method: 'POST',
        headers: hdrs,
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      if (resp.status === 404 || resp.status === 405) return null;
      if (!resp.ok || !resp.body) {
        let msg = 'Falha HTTP ' + resp.status;
        try { const j = await resp.json(); if (j && j.erro) msg = j.erro; } catch (_) { }
        throw new Error(msg);
      }
      const reader = resp.body.getReader();
      const dec = new TextDecoder('utf-8');
      let buf = '';
      let resultadoFinal = null;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) !== -1) {
          const bloco = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          for (const ln of bloco.split('\n')) {
            if (!ln.startsWith('data:')) continue;
            const jsonTxt = ln.slice(5).trim();
            if (!jsonTxt) continue;
            let ev;
            try { ev = JSON.parse(jsonTxt); } catch (_) { continue; }
            if (ev.tipo === 'status') {
              streamStatus = ev.texto || '';
              atualizarBolhaStream();
            } else if (ev.tipo === 'delta') {
              streamStatus = '';
              const dTxt = ev.texto || '';
              streamTexto += dTxt;
              definirEstadoNexus('falando');
              atualizarBolhaStream();
              if (aoDelta && dTxt) aoDelta(dTxt);
            } else if (ev.tipo === 'final') {
              resultadoFinal = ev.dados || {};
            } else if (ev.tipo === 'erro') {
              throw new Error(ev.erro || 'Erro no streaming do NEXUS');
            }
          }
        }
      }
      if (resultadoFinal) {
        if (resultadoFinal.erro) throw new Error(resultadoFinal.erro);
        return resultadoFinal;
      }
      if (streamTexto.trim()) return { texto: streamTexto.trim(), pendentes: [], acoes: [], aprendeu: [] };
      return null;
    } catch (errSse) {
      const mSse = String((errSse && errSse.message) || '');
      if ((errSse && errSse.name === 'AbortError') || /failed to fetch|networkerror|load failed|network/i.test(mSse)) {
        return null; // Cai automaticamente para o canal criptografado MQTT (cx.pedir)
      }
      throw errSse;
    } finally {
      clearTimeout(timer);
    }
  }

  async function perguntarIA(texto, porVoz) {
    chat.push({ papel: 'user', texto, ts: Date.now() }); salvarChat();
    streamStatus = 'Conectando ao NEXUS…';
    streamTexto = '';
    pensando = true;
    definirEstadoNexus('pensando');
    if (pagina === 'assistente' && !atualizarChatDOM(true)) render();
    let vaiFalarAoFim = false;
    let falouNoStream = false;
    try {
      const msgs = chat.slice(-20).map(m => ({ papel: m.papel, texto: m.texto }));
      const vaiFalar = prefs.voz && (porVoz ? prefs.falarRespostas : prefs.falarSempre);
      const usarFilaStream = !porVoz && vaiFalar && !prefs.vozPremium && Voz.suportaFalar && typeof Voz.iniciarFilaFala === 'function';
      let bufFala = '';
      if (usarFilaStream) {
        Voz.iniciarFilaFala(() => { if (!conversaAtiva && !pensando) definirEstadoNexus('ocioso'); });
      }
      const aoDelta = usarFilaStream ? (pedaco => {
        bufFala += pedaco;
        let m;
        while ((m = bufFala.match(/^([\s\S]*?[.!?\n])(?:\s+|$)/))) {
          const frase = m[1].trim();
          bufFala = bufFala.slice(m[0].length);
          if (frase.length >= 3) {
            falouNoStream = true;
            vaiFalarAoFim = true;
            Voz.enfileirarFala(frase);
          }
        }
      }) : null;
      const payload = {
        mensagens: msgs, voz: false, ver_tela: prefs.verTela, internet: prefs.internet,
        aprender: prefs.aprender, voz_premium: !!(vaiFalar && prefs.vozPremium),
        confirmar_acoes: !!prefs.travaAcoes,
      };
      let r = await pedirAssistenteSSE(payload, aoDelta);
      if (usarFilaStream) {
        if (bufFala.trim()) { falouNoStream = true; vaiFalarAoFim = true; Voz.enfileirarFala(bufFala.trim()); }
        Voz.finalizarFilaFala();
      }
      if (!r) {
        streamStatus = 'Conectando via canal seguro…';
        atualizarBolhaStream();
        r = await cx.pedir('assistente', payload, { tempo: 150000 });
      }
      if (r.audio) Voz.guardarAudio(r.texto, r.audio);
      chat.push({
        papel: 'assistant', texto: r.texto,
        pendentes: (r.pendentes || []).map(p => Object.assign({ estado: 'aguardando' }, p)),
        viuTela: r.viu_tela, acoes: r.acoes || [], aprendeu: r.aprendeu || [],
        imagens: (r.imagens || []).slice(0, 3),
        modelo: r.modelo || '', perfil: r.perfil || '', latenciaMs: r.latencia_ms || 0,
        ts: Date.now()
      });
      salvarChat();
      if ((r.aprendeu || []).length) { memoriaCache = null; memoriaCarregadaEm = 0; gravarSnap('memoria', null); }
      if (!porVoz && vaiFalar && !falouNoStream) {
        vaiFalarAoFim = true;
        definirEstadoNexus('falando');
        Voz.falar(r.texto, () => { if (!conversaAtiva && !pensando) definirEstadoNexus('ocioso'); });
      }
      if (pagina !== 'assistente' && !$('#voz').classList.contains('on')) aviso('assistente', r.texto, 8000);
      return r;
    } catch (e) {
      const msgBruta = String((e && e.message) || e || '');
      const msgLimpa = /failed to fetch|networkerror|load failed/i.test(msgBruta)
        ? 'Sem conexão com o servidor do PC agora. Aguarde alguns segundos ou reinicie o NOPC.'
        : msgBruta;
      chat.push({ papel: 'assistant', texto: msgLimpa, erro: true, ts: Date.now() }); salvarChat();
      if (pagina !== 'assistente') erro(new Error(msgLimpa));
      return { texto: msgLimpa };
    } finally {
      pensando = false; streamStatus = ''; streamTexto = '';
      if (!conversaAtiva && !vaiFalarAoFim) definirEstadoNexus('ocioso');
      if (pagina === 'assistente' && !atualizarChatDOM(true)) render();
    }
  }

  async function executarPendente(i, j) {
    const p = chat[i] && chat[i].pendentes && chat[i].pendentes[j]; if (!p) return;
    try {
      switch (p.acao) {
        case 'desligar': case 'reiniciar': case 'hibernar': case 'suspender': case 'bloquear': await energia(p.acao, null, true); break;
        case 'agendar': await energia('agendar', p.minutos || 30, true); break;
        case 'desinstalar': aviso('desinstalar', 'Desinstalando ' + p.alvo); await cx.tarefa('desinstalar', { app_id: p.app_id }); aviso('ok', p.alvo + ' removido'); break;
        case 'encerrar': await cx.pedir('encerrar', { nome: p.alvo }); aviso('ok', 'Processo encerrado'); break;
        case 'limpar_temp': { const r = await cx.tarefa('limpar_temp'); aviso('ok', bytes(r.liberado) + ' liberados'); break; }
        case 'esvaziar_lixeira': { const r = await cx.pedir('esvaziar_lixeira'); aviso('ok', bytes(r.liberado) + ' liberados'); break; }
        case 'atualizar_app': aviso('atualizar', 'Atualizando…'); await cx.tarefa('atualizar_app', { id: p.alvo }); aviso('ok', 'Atualizado'); break;
        case 'atualizar_todos': aviso('atualizar', 'Atualizando tudo…'); await cx.tarefa('atualizar_todos'); aviso('ok', 'Tudo atualizado'); break;
      }
      p.estado = 'feito';
    } catch (e) { p.estado = 'erro'; erro(e); }
    salvarChat(); if (pagina === 'assistente' && !atualizarChatDOM(false)) render();
  }

  /** Envia áudio 1-hop direto para o NEXUS executar ferramentas na 1ª fala e responder (~1s). */
  async function processarAudio1Hop(cap) {
    const msgs = chat.slice(-8).map(m => ({ papel: m.papel, texto: m.texto }));
    const rv = await cx.pedir('assistente_voz', {
      audio: cap.b64, formato: cap.formato || 'webm', mensagens: msgs,
      ver_tela: prefs.verTela, internet: prefs.internet, aprender: prefs.aprender,
      confirmar_acoes: !!prefs.travaAcoes,
    }, { tempo: 30000 });
    if (rv && rv.silencio) return { silencio: true };
    if (rv && rv.erro) throw new Error(rv.erro);
    const tr = (rv && rv.transcricao) ? String(rv.transcricao).trim() : '';
    const resposta = (rv && rv.texto) ? String(rv.texto).trim() : '';
    const pends = ((rv && rv.pendentes) || []).map(p => Object.assign({ estado: 'aguardando' }, p));
    if (tr) chat.push({ papel: 'user', texto: tr, ts: Date.now() });
    let idxAssist = -1;
    if (resposta) {
      idxAssist = chat.length;
      chat.push({
        papel: 'assistant', texto: resposta, pendentes: pends,
        acoes: (rv && rv.acoes) || [], aprendeu: (rv && rv.aprendeu) || [],
        imagens: ((rv && rv.imagens) || []).slice(0, 3),
        modelo: (rv && rv.modelo) || '', perfil: (rv && rv.perfil) || 'rapido', latenciaMs: (rv && rv.latencia_ms) || 0,
        ts: Date.now(),
      });
      salvarChat();
      if ((rv && rv.aprendeu || []).length) { memoriaCache = null; memoriaCarregadaEm = 0; gravarSnap('memoria', null); }
    }
    return { silencio: false, tr, resposta, pendentes: pends, idxAssist };
  }

  async function ouvirUmaVez() {
    if (!prefs.voz) {
      prefs.voz = true;
      salvarPrefs();
    }
    const fab = $('#fab');
    if (Voz.ouvindo) { Voz.parar(); fab.classList.remove('ouvindo'); fecharIlhaNexus(); return; }
    Voz.desbloquear();
    ultimaFoiVoz = true;
    fab.classList.add('ouvindo');
    mostrarIlhaNexus('escutando', {
      texto: '',
      aoCancelar: () => { Voz.parar(); fab.classList.remove('ouvindo'); },
    });
    try {
      const cap = typeof Voz.ouvirOuAudio === 'function'
        ? await Voz.ouvirOuAudio(t => { if (t) atualizarTextoIlhaNexus(t); })
        : { tipo: 'texto', texto: await Voz.ouvir(t => { if (t) atualizarTextoIlhaNexus(t); }) };
      fab.classList.remove('ouvindo');
      if (!cap || cap.tipo === 'vazio') { fecharIlhaNexus(); return; }
      if (cap.tipo === 'audio' && cap.b64 && cx && !cx.demo && pcLigado()) {
        mostrarIlhaNexus('processando', { etapa: 'Processando sinapses…' });
        const res = await processarAudio1Hop(cap);
        if (pagina === 'assistente' && !atualizarChatDOM(true)) render();
        if (res && res.silencio) { fecharIlhaNexus(); return; }
        if (res && res.pendentes && res.pendentes.length && res.idxAssist >= 0) {
          const p0 = res.pendentes[0];
          mostrarIlhaNexus('confirmacao', {
            titulo: p0.descricao || p0.acao || 'Confirmar ação',
            descricao: res.resposta || 'Deseja executar esta ação no PC?',
            aoConfirmar: () => executarPendente(res.idxAssist, 0),
            aoRecusar: () => {
              if (chat[res.idxAssist] && chat[res.idxAssist].pendentes && chat[res.idxAssist].pendentes[0]) {
                chat[res.idxAssist].pendentes[0].estado = 'cancelado';
                salvarChat();
                if (pagina === 'assistente' && !atualizarChatDOM(false)) render();
              }
            },
          });
          if (res.resposta) Voz.falar(res.resposta);
          return;
        }
        if (res && res.resposta) {
          if (pagina !== 'assistente') {
            mostrarIlhaNexus('resultado', { resposta: res.resposta, ok: true, falando: true, autoFecharMs: 6500 });
          } else {
            fecharIlhaNexus();
          }
          Voz.falar(res.resposta, () => {
            if (pagina !== 'assistente') setTimeout(() => fecharIlhaNexus(), 1400);
          });
        } else {
          fecharIlhaNexus();
        }
        return;
      }
      const frase = (cap.texto || '').trim();
      if (!frase) { fecharIlhaNexus(); return; }
      mostrarIlhaNexus('processando', { etapa: frase });
      const resposta = await executarFrase(frase);
      if (resposta) {
        if (pagina !== 'assistente' && !(window.GPCNexus && window.GPCNexus.Ilha && document.getElementById('nx-island') && document.getElementById('nx-island').dataset.tipo === 'midia')) {
          mostrarIlhaNexus('resultado', { resposta, ok: true, falando: true, autoFecharMs: 6000 });
        }
        Voz.falar(resposta, () => {
          if (pagina !== 'assistente') setTimeout(() => fecharIlhaNexus(), 1400);
        });
      } else if (!(document.getElementById('nx-island') && document.getElementById('nx-island').dataset.tipo === 'midia')) {
        fecharIlhaNexus();
      }
    } catch (e) {
      fab.classList.remove('ouvindo');
      fecharIlhaNexus();
      erro(e);
      aviso('alerta', e.message || 'Erro ao ouvir microfone', 6000);
    }
  }

  let nexusEscutaGlobal = false, nexusEscutaBusy = false, nexusEscutaTs = 0;

  async function carregarEscutaNexusGlobal(forcar) {
    if (!cx || cx.demo || !pcLigado() || nexusEscutaBusy) return;
    if (!forcar && (Date.now() - nexusEscutaTs) < 15000) return;
    try {
      const r = await cx.pedir('nexus_escuta_status', {}, { tempo: 4000 });
      nexusEscutaTs = Date.now();
      if (r && r.ok) {
        const ant = nexusEscutaGlobal;
        nexusEscutaGlobal = !!r.ativo;
        if (ant !== nexusEscutaGlobal && pagina === 'assistente' && !atualizarBotaoEscutaNexus()) render();
      }
    } catch (_) { }
  }

  async function alternarEscutaNexusGlobal() {
    if (!cx || cx.demo || !pcLigado() || nexusEscutaBusy) {
      if (!pcLigado()) aviso('alerta', 'Ligue o PC para usar a escuta global "IAE NEXUS".');
      return;
    }
    const alvo = !nexusEscutaGlobal;
    nexusEscutaBusy = true;
    if (pagina === 'assistente' && !atualizarBotaoEscutaNexus()) render();
    try {
      const r = await cx.pedir('nexus_escuta_definir', { ativo: alvo }, { tempo: 12000 });
      if (r && r.erro) throw new Error(r.erro);
      nexusEscutaGlobal = !!(r && r.ativo);
      nexusEscutaTs = Date.now();
      aviso(nexusEscutaGlobal ? 'microfone' : 'microfone_off', (r && r.mensagem) || (nexusEscutaGlobal ? 'Escuta global "IAE NEXUS" ligada' : 'Escuta global desligada'), 3500);
    } catch (e) {
      erro(e);
    } finally {
      nexusEscutaBusy = false;
      if (pagina === 'assistente' && !atualizarBotaoEscutaNexus()) render();
    }
  }

  /* modo conversa contínua, como uma ligação com o NEXUS (1-hop áudio direto ~1,6s!) */
  let conversaAtiva = false;
  async function modoConversa() {
    if (!Voz.suportaOuvir && !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      erro(new Error('Este navegador não reconhece voz. No iPhone use o Safari; no Android, o Chrome.'));
      return;
    }
    await garantirNexus().catch(() => { });
    const caixa = $('#voz'), fala = $('#voz-fala'), esf = $('#voz .esfera');
    if (esf) {
      esf.classList.add('nx-host');
      esf.innerHTML = htmlEsferaNexus(232, 'ouvindo');
    }
    const setEst = s => { window.GPCNexus && window.GPCNexus.atualizarEstadoEsferas && window.GPCNexus.atualizarEstadoEsferas(s); };
    // Se "IAE NEXUS" em segundo plano estava ativo, pausa durante a ligação para não disputar microfone
    const restaurarGlobal = nexusEscutaGlobal;
    if (restaurarGlobal && cx && !cx.demo && pcLigado()) {
      cx.pedir('nexus_escuta_definir', { ativo: false }, { tempo: 4000 }).catch(() => { });
    }
    conversaAtiva = true; ultimaFoiVoz = true;
    caixa.className = 'on ouvindo';
    $('#voz-fechar').innerHTML = I('cancelar', 'g'); $('#voz-fechar').setAttribute('aria-label', 'Encerrar conversa');
    $('#voz-teclado').innerHTML = I('teclado', 'g'); $('#voz-teclado').setAttribute('aria-label', 'Modo texto');
    // Pré-aquece o microfone uma única vez para a ligação inteira (zero 300ms de delay entre turnos!)
    if (typeof Voz.iniciarSessaoMic === 'function') await Voz.iniciarSessaoMic();
    let silencios = 0;
    let pendenteVoz = null; // { idxChat, idxPend, descricao } quando ação destrutiva exige "sim"
    while (conversaAtiva) {
      caixa.className = 'on ouvindo'; setEst('ouvindo');
      fala.textContent = pendenteVoz ? `Confirma ${pendenteVoz.descricao}? Diga sim ou não…` : 'NEXUS ouvindo…';
      let cap = null;
      try {
        cap = typeof Voz.ouvirOuAudio === 'function'
          ? await Voz.ouvirOuAudio(t => { fala.textContent = t; }, st => { fala.textContent = st; })
          : { tipo: 'texto', texto: await Voz.ouvir(t => { fala.textContent = t; }, st => { fala.textContent = st; }) };
      } catch (e) {
        fala.textContent = e.message || 'Erro no microfone';
        await new Promise(s => setTimeout(s, 2200));
        break;
      }
      if (!conversaAtiva) break;
      if (!cap || cap.tipo === 'vazio' || (cap.tipo === 'texto' && !cap.texto)) {
        if (++silencios >= 3) break;
        continue;
      }
      silencios = 0;

      let resposta = '';
      if (cap.tipo === 'audio' && cap.b64 && cx && !cx.demo && pcLigado()) {
        // 1-HOP DIRETO: Gemini ouve, executa ferramentas do PC na 1ª fala e responde (~1s)!
        caixa.className = 'on pensando'; setEst('pensando'); fala.textContent = 'Processando…';
        try {
          const res = await processarAudio1Hop(cap);
          if (res.silencio) {
            if (++silencios >= 3) break;
            continue;
          }
          if (res.tr && /^(tchau|encerrar|sair|parar|obrigad[oa],? (e )?tchau)$/i.test(Voz.normalizar(res.tr))) break;
          // Se havia ação destrutiva aguardando "sim" na ligação, executa imediatamente!
          if (pendenteVoz && res.tr) {
            const conf = Voz.confirmou(res.tr);
            if (conf === true) {
              await executarPendente(pendenteVoz.idxChat, pendenteVoz.idxPend);
              resposta = 'Confirmado e executado.';
              pendenteVoz = null;
            } else if (conf === false) {
              if (chat[pendenteVoz.idxChat] && chat[pendenteVoz.idxChat].pendentes && chat[pendenteVoz.idxChat].pendentes[pendenteVoz.idxPend]) {
                chat[pendenteVoz.idxChat].pendentes[pendenteVoz.idxPend].estado = 'cancelado';
                salvarChat();
              }
              resposta = 'Ação cancelada.';
              pendenteVoz = null;
            }
          }
          if (!resposta) resposta = res.resposta || '';
          if (res.pendentes && res.pendentes.length && res.idxAssist >= 0) {
            pendenteVoz = { idxChat: res.idxAssist, idxPend: 0, descricao: res.pendentes[0].descricao || res.pendentes[0].acao || 'esta ação' };
            if (!/confirma|diga sim/i.test(resposta)) resposta = (resposta ? resposta + ' ' : '') + `Confirma ${pendenteVoz.descricao}? Diga sim.`;
          }
        } catch (e) {
          resposta = e.message || 'Não consegui processar o áudio agora.';
        }
      } else {
        const frase = (cap.texto || '').trim();
        if (/^(tchau|encerrar|sair|parar|obrigad[oa],? (e )?tchau)$/i.test(Voz.normalizar(frase))) break;
        if (pendenteVoz) {
          const conf = Voz.confirmou(frase);
          if (conf === true) {
            await executarPendente(pendenteVoz.idxChat, pendenteVoz.idxPend);
            resposta = 'Confirmado e executado.';
            pendenteVoz = null;
          } else if (conf === false) {
            resposta = 'Ação cancelada.';
            pendenteVoz = null;
          }
        }
        if (!resposta) {
          caixa.className = 'on pensando'; setEst('pensando'); fala.textContent = frase;
          try { resposta = await executarFrase(frase); } catch (e) { resposta = e.message; }
        }
      }

      if (!conversaAtiva) break;
      if (resposta) {
        if (typeof Voz.definirMicMudo === 'function') Voz.definirMicMudo(true);
        caixa.className = 'on falando'; setEst('falando'); fala.textContent = resposta;
        await new Promise(ok => Voz.falar(resposta, ok));
        if (typeof Voz.definirMicMudo === 'function') Voz.definirMicMudo(false);
      }
    }
    fecharConversa();
    if (restaurarGlobal && cx && !cx.demo && pcLigado()) {
      cx.pedir('nexus_escuta_definir', { ativo: true }, { tempo: 8000 }).catch(() => { });
    }
  }
  function fecharConversa() {
    conversaAtiva = false;
    Voz.parar();
    if (window.GPCNexus && window.GPCNexus.pararMicVisual) window.GPCNexus.pararMicVisual();
    $('#voz').className = '';
    window.GPCNexus && window.GPCNexus.atualizarEstadoEsferas && window.GPCNexus.atualizarEstadoEsferas('ocioso');
    if (pagina === 'assistente') render();
  }
  $('#voz-fechar').addEventListener('click', fecharConversa);
  $('#voz-teclado').addEventListener('click', () => { fecharConversa(); irPara('assistente'); setTimeout(() => $('#msg') && $('#msg').focus(), 100); });
  $('#fab').addEventListener('click', ouvirUmaVez);

  /* ------------------------------------------------------------------ páginas */
  const PAG = {};

  let camAtiva = false, camAuto = false, camUltima = null, camBuscando = false, camErroTxt = '';
  let camFullHD = prefs.camFullHD || false;
  let camPerfil = prefs.camPerfil || (camFullHD ? 'fhd' : 'hd'); // 'eco' | 'hd' | 'fhd'
  let camCor = prefs.camCor || 'auto'; // 'auto' | 'anti_rgb' | 'natural'
  let camFlip = !!prefs.camFlip;
  const CAM_COR_ROTULO = { auto: 'Cor Auto', anti_rgb: 'Anti-RGB', natural: 'Natural' };
  let camZoom = 1; // 1 | 2
  let camPanX = 0, camPanY = 0;
  let camArrastouAgora = false;
  let camModoFluxo = 'mqtt'; // 'mqtt' | 'webrtc'
  let sentinelaEst = { ativo: false, sensibilidade: 'media', deteccoes: 0, ultimo_alerta_ts: 0, ultimo_erro: '', telegram_pronto: true, carregado: false };
  let camFsTimer = null;

  function camEhRemoto() {
    return /\.(pages\.dev|github\.io|vercel\.app|netlify\.app)$/i.test(location.hostname) || Boolean(cx && cx.modoRemotoEstatico);
  }

  function camParams() {
    const remoto = camEhRemoto();
    if (camPerfil === 'eco') return { largura: 480, qualidade: 48, fullhd: false, rotulo: '4G 480p' };
    if (camPerfil === 'fhd' || camFullHD) {
      return remoto
        ? { largura: 1280, qualidade: 64, fullhd: false, rotulo: 'Alta 720p+' }
        : { largura: 1920, qualidade: 78, fullhd: true, rotulo: 'Full HD 1080p' };
    }
    return { largura: 640, qualidade: 56, fullhd: false, rotulo: 'HD Padrão' };
  }

  function aplicarTransformCam() {
    if (camZoom <= 1) { camPanX = 0; camPanY = 0; }
    const sx = camFlip ? -camZoom : camZoom;
    const sy = camZoom;
    const tr = `translate(${camPanX}px, ${camPanY}px) scale(${sx}, ${sy})`;
    ['#img-cam', '#img-cam-inicio', '#rtc-video-cam', '#img-cam-fs', '#rtc-video-cam-fs'].forEach(sel => {
      const el = $(sel);
      if (el) el.style.transform = tr;
    });
    ['#box-cam', '#box-cam-inicio'].forEach(sel => {
      const box = $(sel);
      if (box) box.classList.toggle('zoom-ativo', camZoom > 1);
    });
  }

  function ligarPanZoomCam(containerEl) {
    if (!containerEl || containerEl.dataset.panLigado === '1') return;
    containerEl.dataset.panLigado = '1';
    let ativo = false, sx = 0, sy = 0, px0 = 0, py0 = 0, dist = 0;
    const iniciar = (x, y) => {
      if (camZoom <= 1) return;
      ativo = true; sx = x; sy = y; px0 = camPanX; py0 = camPanY; dist = 0;
    };
    const mover = (x, y, ev) => {
      if (!ativo || camZoom <= 1) return;
      const dx = x - sx, dy = y - sy;
      dist = Math.max(dist, Math.hypot(dx, dy));
      if (dist > 6 && ev && ev.cancelable) ev.preventDefault();
      const limX = Math.max(60, (containerEl.clientWidth || 320) * 0.42);
      const limY = Math.max(40, (containerEl.clientHeight || 200) * 0.42);
      camPanX = Math.max(-limX, Math.min(limX, Math.round(px0 + dx)));
      camPanY = Math.max(-limY, Math.min(limY, Math.round(py0 + dy)));
      aplicarTransformCam();
    };
    const fim = () => {
      if (!ativo) return;
      ativo = false;
      if (dist > 8) {
        camArrastouAgora = true;
        setTimeout(() => { camArrastouAgora = false; }, 220);
      }
    };
    containerEl.addEventListener('touchstart', e => { if (e.touches.length === 1) iniciar(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    containerEl.addEventListener('touchmove', e => { if (e.touches.length === 1) mover(e.touches[0].clientX, e.touches[0].clientY, e); }, { passive: false });
    containerEl.addEventListener('touchend', fim, { passive: true });
    containerEl.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') iniciar(e.clientX, e.clientY); });
    containerEl.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') mover(e.clientX, e.clientY, e); });
    containerEl.addEventListener('pointerup', fim);
    containerEl.addEventListener('pointercancel', fim);
  }

  function atualizarBadgeModoCam() {
    const b = $('#cam-modo-badge');
    if (!b) return;
    if (camModoFluxo === 'webrtc') {
      b.className = 'chip on cam-badge-modo rtc';
      b.innerHTML = `${I('raio', 'p')}WebRTC 30 FPS`;
    } else {
      b.className = 'chip cam-badge-modo';
      b.innerHTML = `${I('conexao', 'p')}MQTT`;
    }
  }

  async function carregarSentinela() {
    if (!cx || !pcLigado()) return;
    try {
      const r = await cx.pedir('sentinela_status', {}, { tempo: 6000 });
      if (r && r.ok) {
        sentinelaEst = Object.assign({}, sentinelaEst, r, { carregado: true });
        atualizarSentinelaDOM();
      }
    } catch (_) {}
  }

  async function definirSentinela(payload) {
    if (!cx || !pcLigado()) return;
    try {
      const r = await cx.pedir('sentinela_definir', payload, { tempo: 8000 });
      if (r && r.ok) {
        sentinelaEst = Object.assign({}, sentinelaEst, r, { carregado: true });
        atualizarSentinelaDOM();
        if (payload.ativo != null) {
          aviso(r.ativo ? 'seguranca' : 'ok', r.ativo ? 'Modo Sentinela ATIVADO — alertas com foto no Telegram!' : 'Modo Sentinela desativado.');
        } else if (payload.sensibilidade) {
          aviso('ok', `Sensibilidade Sentinela: ${r.sensibilidade}`);
        }
      }
    } catch (e) { erro(e); }
  }

  function atualizarSentinelaDOM() {
    const card = $('#cam-sentinela-card');
    if (!card) return;
    card.classList.toggle('ativo', !!sentinelaEst.ativo);
    const bt = card.querySelector('[data-a="sentinela-toggle"]');
    if (bt) {
      bt.classList.toggle('ativo', !!sentinelaEst.ativo);
      bt.classList.toggle('cheio', !!sentinelaEst.ativo);
      const lblSent = sentinelaEst.ativo ? 'Sentinela: ATIVO (toque para desativar)' : 'Ativar Modo Sentinela';
      bt.innerHTML = `${I('seguranca')}<span class="pc-rotulo">${sentinelaEst.ativo ? 'Sentinela Ativo' : 'Ativar Sentinela'}</span>`;
      bt.dataset.dica = lblSent;
      bt.setAttribute('aria-label', lblSent);
    }
    card.querySelectorAll('[data-sentinela-sens]').forEach(b => {
      b.classList.toggle('ativo', b.dataset.sentinelaSens === sentinelaEst.sensibilidade);
    });
    const info = $('#sentinela-info-txt');
    if (info) {
      const ult = sentinelaEst.ultimo_alerta_ts ? ` · Último alerta ${ha(sentinelaEst.ultimo_alerta_ts * 1000)}` : '';
      const det = sentinelaEst.deteccoes ? ` · ${sentinelaEst.deteccoes} detecção(ões)` : '';
      info.textContent = sentinelaEst.ultimo_erro
        ? `Aviso: ${sentinelaEst.ultimo_erro}`
        : (sentinelaEst.ativo
          ? `Vigiando movimento · foto automática no Telegram${det}${ult}`
          : `Desligado · avisa no Telegram com foto ao detectar movimento${det}`);
    }
  }

  function atualizarEstadoCamDOM(erroMsg) {
    const imgs = ['#img-cam', '#img-cam-inicio'].map(s => $(s)).filter(Boolean);
    const loads = ['#cam-loading', '#cam-loading-inicio'].map(s => $(s)).filter(Boolean);
    const errs = ['#cam-erro-box', '#cam-erro-box-inicio'].map(s => $(s)).filter(Boolean);
    const imgFs = $('#img-cam-fs');
    if (erroMsg) {
      camErroTxt = erroMsg;
      loads.forEach(el => { el.style.display = 'none'; });
      errs.forEach(el => { el.style.display = 'flex'; const sp = el.querySelector('span'); if (sp) sp.textContent = erroMsg; });
      return;
    }
    camErroTxt = '';
    if (camUltima && camUltima.jpeg) {
      const src = 'data:image/jpeg;base64,' + camUltima.jpeg;
      const usandoRtc = camModoFluxo === 'webrtc' && window.WebcamWebRTC && window.WebcamWebRTC.conectado();
      imgs.forEach(imgEl => { if (!usandoRtc || imgEl.id === 'img-cam-inicio') { imgEl.src = src; imgEl.style.display = 'block'; } });
      if (imgFs && !usandoRtc) { imgFs.src = src; imgFs.style.display = 'block'; }
      loads.forEach(el => { el.style.display = 'none'; });
      errs.forEach(el => { el.style.display = 'none'; });
      aplicarTransformCam();
      const resTxt = camUltima.largura ? `${camUltima.largura}x${camUltima.altura} · ` : '';
      const horaTxt = new Date().toLocaleTimeString('pt-BR');
      ['#cam-ts', '#cam-ts-inicio'].forEach(s => { const tsEl = $(s); if (tsEl) tsEl.textContent = resTxt + horaTxt; });
      const tsFs = $('#cam-fs-ts');
      if (tsFs) tsFs.textContent = resTxt + horaTxt;
    }
  }

  async function capturarCam() {
    if (camBuscando || !pcLigado() || !cx) return;
    if (window.WebcamWebRTC && window.WebcamWebRTC.ativo()) return;
    if (camModoFluxo === 'webrtc' && window.WebcamWebRTC && window.WebcamWebRTC.conectado()) return;
    camBuscando = true;
    try {
      let r = null;
      const p = camParams();

      // 1. Em rede/servidor local, tenta HTTP direto (menor latência); em GitHub Pages/Cloudflare pula direto para MQTT
      if (!cx.demo && !camEhRemoto() && window.location.protocol.startsWith('http')) {
        try {
          const ctrl = new AbortController();
          const tId = setTimeout(() => ctrl.abort(), p.fullhd ? 6000 : 3500);
          const hdrCam = typeof window.gpcAuthHeaders === 'function' ? window.gpcAuthHeaders() : {};
          const res = await fetch(`/api/webcam?largura=${p.largura}&qualidade=${p.qualidade}&fullhd=${p.fullhd ? 1 : 0}`, { signal: ctrl.signal, cache: 'no-store', headers: hdrCam });
          clearTimeout(tId);
          if (res.ok) r = await res.json();
        } catch (_) {}
      }
      // 2. Canal MQTT criptografado universal (funciona no iPhone em 4G/5G/Wi-Fi e GitHub Pages)
      if (!r || (!r.jpeg && !r.erro)) {
        r = await cx.pedir('webcam', { largura: p.largura, qualidade: p.qualidade, fullhd: p.fullhd, aprimorar: true }, { tempo: 12000 });
      }
      if (r && r.jpeg) {
        camUltima = r;
        atualizarEstadoCamDOM('');
      } else if (r && r.erro) {
        atualizarEstadoCamDOM(r.erro);
      } else {
        atualizarEstadoCamDOM('Não foi possível receber imagem da webcam.');
      }
    } catch (e) {
      atualizarEstadoCamDOM((e && e.message) ? e.message : 'Tempo esgotado ao acessar a webcam do PC.');
    } finally {
      camBuscando = false;
    }
  }

  function baixarFotoCam() {
    const rtcFrame = (window.WebcamWebRTC && window.WebcamWebRTC.conectado()) ? window.WebcamWebRTC.capturarFrameJpeg() : null;
    const b64 = rtcFrame || (camUltima && camUltima.jpeg);
    if (!b64) return aviso('alerta', 'Aguarde uma imagem da webcam carregar primeiro.');
    const a = document.createElement('a');
    a.href = 'data:image/jpeg;base64,' + b64;
    a.download = `webcam-pc-${Date.now()}.jpg`;
    a.click();
    aviso('ok', 'Foto da webcam salva!');
  }

  function abrirCamTelaCheia() {
    if (camArrastouAgora) return;
    camAtiva = true;
    camAuto = true;
    if (!camEhRemoto() && ehFormatoPC()) {
      camFullHD = true;
      camPerfil = 'fhd';
      prefs.camFullHD = true;
      prefs.camPerfil = 'fhd';
      salvarPrefs();
    }

    let overlay = document.getElementById('cam-fullscreen-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'cam-fullscreen-overlay';
      overlay.className = 'cam-fullscreen-overlay';
      document.body.appendChild(overlay);
    }

    function pararTimerFs() {
      if (camFsTimer) { clearInterval(camFsTimer); camFsTimer = null; }
    }

    function atualizarModal() {
      const p = camParams();
      const usandoRtc = camModoFluxo === 'webrtc' && window.WebcamWebRTC && window.WebcamWebRTC.conectado();
      const resTxt = usandoRtc ? '30 FPS · ' : (camUltima && camUltima.largura ? `${camUltima.largura}x${camUltima.altura} · ` : '');
      const horaTxt = new Date().toLocaleTimeString('pt-BR');
      overlay.innerHTML = `
        <div class="cam-fs-topbar">
          <div class="linha u-g8 u-wrap">
            <span class="cam-tag"><span class="${camAuto ? 'ponto-vivo' : ''}"></span><b>${usandoRtc ? 'WEBCAM 30 FPS' : (camAuto ? 'AO VIVO' : 'PAUSADO')}</b></span>
            <span class="chip on u-bold">${esc(p.rotulo)}</span>
            <span class="suave peq" id="cam-fs-ts">${resTxt}${horaTxt}</span>
          </div>
          <div class="linha u-g6 u-wrap">
            <button type="button" class="bt bt-icone-so ${camCor !== 'natural' ? 'ativo cheio' : ''}" id="bt-fs-cor" data-dica="Exposição/Cor: ${esc(CAM_COR_ROTULO[camCor] || 'Cor Auto')} (toque p/ alternar)" aria-label="Exposição e saturação da câmera">${I('cor')}</button>
            <button type="button" class="bt bt-icone-so ${camFlip ? 'ativo cheio' : ''}" id="bt-fs-flip" data-dica="Espelhar imagem" aria-label="Espelhar imagem">${I('espelhar')}</button>
            <button type="button" class="bt bt-icone-so ${camZoom > 1 ? 'ativo cheio' : ''}" id="bt-fs-zoom" data-dica="Zoom ${camZoom}x (alternar 1x/2x)" aria-label="Zoom ${camZoom}x">${I('zoom')}</button>
            <button type="button" class="bt bt-icone-so ${camPerfil === 'fhd' ? 'ativo cheio' : ''}" id="bt-fs-fhd" data-dica="Qualidade: ${esc(p.rotulo)} (toque p/ alternar)" aria-label="Alternar qualidade">
              ${I('expandir')}
            </button>
            <button type="button" class="bt bt-icone-so ${camAuto ? 'ativo cheio' : ''}" id="bt-fs-auto" data-dica="${camAuto ? 'Pausar transmissão' : 'Retomar ao vivo'}" aria-label="${camAuto ? 'Pausar' : 'Ao vivo'}">
              ${I(camAuto ? 'pausar' : 'ao_vivo')}
            </button>
            <button type="button" class="bt bt-icone-so" id="bt-fs-download" data-dica="Salvar Foto" aria-label="Salvar Foto">${I('baixar')}</button>
            <button type="button" class="bt bt-icone-so" id="bt-fs-fechar" data-dica="Sair da tela cheia" aria-label="Sair da tela cheia">${I('cancelar')}</button>
          </div>
        </div>
        <div class="cam-fs-body" id="cam-fs-body">
          <video id="rtc-video-cam-fs" class="cam-video-rtc" autoplay playsinline muted data-disp="${usandoRtc ? 'block' : 'none'}"></video>
          <img id="img-cam-fs" alt="Webcam ao Vivo" src="${camUltima && camUltima.jpeg ? 'data:image/jpeg;base64,' + camUltima.jpeg : ''}" data-disp="${usandoRtc ? 'none' : 'block'}">
        </div>
      `;

      if (usandoRtc && window.WebcamWebRTC.obterStream()) {
        const vFs = overlay.querySelector('#rtc-video-cam-fs');
        if (vFs) { vFs.srcObject = window.WebcamWebRTC.obterStream(); vFs.play().catch(() => {}); }
      }
      aplicarTransformCam();
      ligarPanZoomCam(overlay.querySelector('#cam-fs-body'));

      overlay.querySelector('#bt-fs-cor').onclick = () => {
        camCor = camCor === 'auto' ? 'anti_rgb' : (camCor === 'anti_rgb' ? 'natural' : 'auto');
        prefs.camCor = camCor;
        salvarPrefs();
        aviso('camera', `Cor da webcam: ${CAM_COR_ROTULO[camCor] || camCor}`, 1800);
        if (window.WebcamWebRTC && window.WebcamWebRTC.conectado() && window.WebcamWebRTC.definirCor) {
          window.WebcamWebRTC.definirCor(camCor);
        }
        document.querySelectorAll('[data-cam-cor]').forEach(b => b.classList.toggle('ativo', b.dataset.camCor === camCor));
        atualizarModal();
      };
      overlay.querySelector('#bt-fs-flip').onclick = () => {
        camFlip = !camFlip;
        prefs.camFlip = camFlip;
        salvarPrefs();
        atualizarModal();
      };
      overlay.querySelector('#bt-fs-zoom').onclick = () => {
        camZoom = camZoom > 1 ? 1 : 2;
        if (camZoom === 1) { camPanX = 0; camPanY = 0; }
        atualizarModal();
      };
      overlay.querySelector('#bt-fs-fhd').onclick = () => {
        camPerfil = camPerfil === 'fhd' ? 'hd' : (camPerfil === 'hd' ? 'eco' : 'fhd');
        camFullHD = camPerfil === 'fhd';
        prefs.camPerfil = camPerfil;
        prefs.camFullHD = camFullHD;
        salvarPrefs();
        aviso('camera', `Qualidade: ${camParams().rotulo}`, 2000);
        if (window.WebcamWebRTC && window.WebcamWebRTC.conectado()) window.WebcamWebRTC.definirPerfil(camPerfil);
        atualizarModal();
        capturarCam();
      };
      overlay.querySelector('#bt-fs-auto').onclick = () => {
        camAuto = !camAuto;
        atualizarModal();
        if (camAuto) capturarCam();
      };
      overlay.querySelector('#bt-fs-download').onclick = () => baixarFotoCam();
      overlay.querySelector('#bt-fs-fechar').onclick = () => {
        pararTimerFs();
        overlay.classList.remove('visivel');
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      };
    }

    atualizarModal();
    overlay.classList.add('visivel');
    if (overlay.requestFullscreen) {
      overlay.requestFullscreen().catch(() => {});
    }
    capturarCam();
    pararTimerFs();
    camFsTimer = setInterval(() => {
      if (!document.hidden && overlay.classList.contains('visivel') && camAuto && !camBuscando) capturarCam();
    }, camEhRemoto() ? 950 : 650);
  }

  PAG.webcam = {
    html() {
      if (!pcLigado()) return offline();
      const p = camParams();
      const temImg = !!(camUltima && camUltima.jpeg);
      const ultTxt = sentinelaEst.ultimo_alerta_ts ? ` · Último alerta ${ha(sentinelaEst.ultimo_alerta_ts * 1000)}` : '';
      const detTxt = sentinelaEst.deteccoes ? ` · ${sentinelaEst.deteccoes} detecção(ões)` : '';
      return `<section class="cartao vidro c12 u-p14">
        <div class="linha sep u-mb12 u-wrap u-g8">
          <div class="linha u-g6 u-wrap">
            <span class="chip cam-badge-modo ${camModoFluxo === 'webrtc' ? 'on rtc' : ''}" id="cam-modo-badge">${camModoFluxo === 'webrtc' ? `${I('raio', 'p')}WebRTC 30 FPS` : `${I('conexao', 'p')}MQTT`}</span>
            <span class="chip">${esc(p.rotulo)}</span>
          </div>
          <div class="linha u-g6 u-wrap">
            <div class="segmentos" role="group" aria-label="Cor e exposição da webcam">
              <button type="button" class="bt ${camCor === 'auto' ? 'ativo' : ''}" data-cam-cor="auto" data-dica="Ajusta exposição e saturação automaticamente"><b>Auto</b></button>
              <button type="button" class="bt ${camCor === 'anti_rgb' ? 'ativo' : ''}" data-cam-cor="anti_rgb" data-dica="Reduz estouro de LEDs/RGB e saturação"><b>Anti-RGB</b></button>
              <button type="button" class="bt ${camCor === 'natural' ? 'ativo' : ''}" data-cam-cor="natural" data-dica="Exposição automática para ambiente iluminado"><b>Natural</b></button>
            </div>
            <div class="segmentos" role="group" aria-label="Qualidade da webcam">
              <button type="button" class="bt ${camPerfil === 'eco' ? 'ativo' : ''}" data-cam-perfil="eco"><b>4G</b></button>
              <button type="button" class="bt ${camPerfil === 'hd' ? 'ativo' : ''}" data-cam-perfil="hd"><b>HD</b></button>
              <button type="button" class="bt ${camPerfil === 'fhd' ? 'ativo' : ''}" data-cam-perfil="fhd"><b>Alta</b></button>
            </div>
          </div>
        </div>
        <div class="painel-cam ${camZoom > 1 ? 'zoom-ativo' : ''} gpc-u-74fa97" id="box-cam" data-a="cam-tela-cheia" aria-label="Toque para abrir a webcam em tela cheia">
          <video id="rtc-video-cam" class="cam-video-rtc gpc-u-5790ff" autoplay playsinline muted></video>
          <img id="img-cam" alt="Transmissão da Webcam" src="${temImg ? 'data:image/jpeg;base64,' + camUltima.jpeg : ''}" data-disp="${temImg ? 'block' : 'none'}">
          <div class="vazio cam-load-pad" id="cam-loading" data-disp="${temImg || camErroTxt ? 'none' : 'flex'}">
            <span class="digitando"><i></i><i></i><i></i></span>
            <span class="suave peq u-mt10">Conectando à webcam do PC…</span>
          </div>
          <div class="vazio cam-erro-box cam-err-pad" id="cam-erro-box" data-disp="${!temImg && camErroTxt ? 'flex' : 'none'}">
            <span class="suave">${esc(camErroTxt)}</span>
            <button type="button" class="bt cheio gpc-u-e5a6d3" data-a="cam-snap">${I('recarregar', 'p')}<span>Tentar novamente</span></button>
          </div>
          <div class="cam-overlay">
            <div class="linha u-sep-w100">
              <div class="cam-tag">
                <span class="${camAuto ? 'ponto-vivo' : ''}"></span>
                <span>${camAuto ? 'AO VIVO' : 'PAUSADO'}</span>
              </div>
              <div class="cam-tag" id="cam-ts">
                ${temImg ? (camUltima.largura ? `${camUltima.largura}x${camUltima.altura} · ` : '') + new Date((camUltima.ts || Date.now() / 1000) * 1000).toLocaleTimeString('pt-BR') : 'Conectando…'}
              </div>
            </div>
          </div>
        </div>
        <div class="cam-acoes-mobile">
          <button type="button" class="bt bt-icone-so ${camAuto ? 'ativo cheio' : ''}" data-a="cam-auto" data-dica="${camAuto ? 'Pausar transmissão' : 'Retomar ao vivo'}" title="${camAuto ? 'Pausar transmissão' : 'Retomar ao vivo'}" aria-label="${camAuto ? 'Pausar transmissão' : 'Retomar ao vivo'}">${I(camAuto ? 'pausar' : 'ao_vivo')}<span class="sr-only">${camAuto ? 'Pausar' : 'Ao vivo'}</span></button>
          <button type="button" class="bt bt-icone-so ${camFlip ? 'ativo cheio' : ''}" data-a="cam-flip" data-dica="Espelhar horizontal" title="Espelhar horizontal" aria-label="Espelhar horizontal">${I('espelhar')}<span class="sr-only">Espelhar</span></button>
          <button type="button" class="bt bt-icone-so ${camZoom > 1 ? 'ativo cheio' : ''}" data-a="cam-zoom" data-dica="Zoom ${camZoom}x (toque para alternar)" title="Zoom ${camZoom}x" aria-label="Zoom ${camZoom}x">${I('zoom')}<span class="sr-only">Zoom ${camZoom}x</span></button>
          <button type="button" class="bt bt-icone-so" data-a="cam-tela-cheia" data-dica="Abrir em Tela Cheia" title="Abrir em Tela Cheia" aria-label="Abrir em Tela Cheia">${I('expandir')}<span class="sr-only">Tela cheia</span></button>
          <button type="button" class="bt bt-icone-so" data-a="cam-snap" data-dica="Atualizar Foto" title="Atualizar Foto" aria-label="Atualizar Foto">${I('recarregar')}<span class="sr-only">Foto</span></button>
          <button type="button" class="bt bt-icone-so" data-a="cam-baixar" data-dica="Salvar Foto" title="Salvar Foto" aria-label="Salvar Foto">${I('baixar')}<span class="sr-only">Salvar</span></button>
        </div>
        <div class="cam-sentinela-card ${sentinelaEst.ativo ? 'ativo' : ''}" id="cam-sentinela-card">
          <div class="sentinela-linha">
            <button type="button" class="bt bt-icone-so ${sentinelaEst.ativo ? 'ativo cheio' : ''}" data-a="sentinela-toggle" data-dica="${sentinelaEst.ativo ? 'Sentinela: ATIVO (toque para desativar)' : 'Ativar Modo Sentinela'}" title="${sentinelaEst.ativo ? 'Sentinela: ATIVO' : 'Ativar Modo Sentinela'}" aria-label="${sentinelaEst.ativo ? 'Sentinela: ATIVO' : 'Ativar Modo Sentinela'}">${I('seguranca')}<span class="sr-only">${sentinelaEst.ativo ? 'Sentinela Ativo' : 'Ativar Sentinela'}</span></button>
            <div class="segmentos" role="group" aria-label="Sensibilidade do Modo Sentinela">
              <button type="button" class="bt ${sentinelaEst.sensibilidade === 'baixa' ? 'ativo' : ''}" data-sentinela-sens="baixa"><b>Baixa</b></button>
              <button type="button" class="bt ${sentinelaEst.sensibilidade === 'media' ? 'ativo' : ''}" data-sentinela-sens="media"><b>Média</b></button>
              <button type="button" class="bt ${sentinelaEst.sensibilidade === 'alta' ? 'ativo' : ''}" data-sentinela-sens="alta"><b>Alta</b></button>
            </div>
          </div>
          <p class="suave peq u-mt8-0" id="sentinela-info-txt">${sentinelaEst.ativo ? `Sentinela ativo · alerta no Telegram${detTxt}${ultTxt}` : `Sentinela desligado${detTxt}`}</p>
        </div>
      </section>`;
    },
    montar() {
      if (!pcLigado()) return;
      camAtiva = true;
      camAuto = true;
      camModoFluxo = 'mqtt';
      aplicarTransformCam();
      ligarPanZoomCam($('#box-cam'));
      carregarSentinela();

      // Tenta WebRTC 30 FPS primeiro (carregando tela_webrtc.js sob demanda); se indisponível, cai suavemente para MQTT
      const vEl = $('#rtc-video-cam');
      const iniciarCamRtc = () => {
        if (pagina !== 'webcam' || !camAtiva) return;
        const vAtual = $('#rtc-video-cam');
        if (window.WebcamWebRTC && cx && !cx.demo && vAtual) {
          window.WebcamWebRTC.conectar(cx, vAtual, {
            perfil: camPerfil,
            modoCor: camCor,
            onEstado(st) {
              if (st === 'conectado') {
                camModoFluxo = 'webrtc';
                const imgEl = $('#img-cam');
                const loadEl = $('#cam-loading');
                const errEl = $('#cam-erro-box');
                if (imgEl) imgEl.style.display = 'none';
                if (loadEl) loadEl.style.display = 'none';
                if (errEl) errEl.style.display = 'none';
                const tsEl = $('#cam-ts');
                if (tsEl) tsEl.textContent = '30 FPS · WebRTC';
                atualizarBadgeModoCam();
                aplicarTransformCam();
              } else {
                camModoFluxo = 'mqtt';
                atualizarBadgeModoCam();
                capturarCam();
              }
            },
            onFallback() {
              camModoFluxo = 'mqtt';
              atualizarBadgeModoCam();
              capturarCam();
            }
          });
        } else {
          capturarCam();
        }
      };
      if (cx && !cx.demo && vEl) {
        if (window.WebcamWebRTC) iniciarCamRtc();
        else garantirTelaWebRTC().then(iniciarCamRtc).catch(() => capturarCam());
      } else {
        capturarCam();
      }

      repetir('cam-page', () => {
        if (pagina === 'webcam' && camAuto && !camBuscando && camModoFluxo !== 'webrtc' && !(window.WebcamWebRTC && window.WebcamWebRTC.ativo())) capturarCam();
      }, camEhRemoto() ? 950 : 650);
    }
  };

  let resumoFinCache = null, resumoFinTs = 0, resumoFinBuscando = false;
  function htmlCardFinancasInicio() {
    if (!ferramentaVisivel('financas')) return '';
    const disc = (() => { try { return localStorage.getItem('gpc_fin_discreto') === '1'; } catch (_) { return false; } })();
    const fmt = (v, s) => {
      if (disc) return 'R$ ••••';
      if (v == null || isNaN(v)) return '—';
      const n = Number(v);
      const abs = Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return (s ? (n >= 0 ? '+R$ ' : '-R$ ') : (n < 0 ? '-R$ ' : 'R$ ')) + abs;
    };
    const r = resumoFinCache;
    const semSaldoBase = !!(r && r.saldo_origem === 'indisponivel_403');
    const saldoTxt = r ? (semSaldoBase ? fmt(r.lucro_mes, true) : fmt(r.saldo_atual)) : (disc ? 'R$ ••••' : 'Abrir');
    const lucroTxt = r ? (semSaldoBase ? 'Saldo pendente (403)' : fmt(r.lucro_mes, true)) : 'Mercado Pago';
    const lucroCls = r ? (semSaldoBase ? 'suave' : (Number(r.lucro_mes || 0) >= 0 ? 'fin-val-pos' : 'fin-val-neg')) : 'suave';
    const subFin = r ? (semSaldoBase ? `Mês · Entradas ${fmt(r.receitas_mes)} · Saídas ${fmt(r.despesas_mes)}` : `Projeção +30d: ${fmt(r.saldo_dia_30)}`) : 'Fluxo de caixa inteligente e projeção 30 dias';
    const tagDemo = r && r.modo_demo ? '<span class="fin-pill-mini">Demo</span>' : '';
    return `<section class="cartao vidro c12 fin-card-inicio" data-ir="financas" role="button" tabindex="0" aria-label="Abrir Finanças Mercado Pago" data-dica="Abrir dashboard financeiro Mercado Pago">
      <div class="linha sep gpc-u-9c8468">
        <div class="linha gpc-u-c8bf33">
          <div class="fin-inicio-ico">${I('financas')}</div>
          <div class="col gpc-u-af9587">
            <span class="linha u-g6"><b>Finanças · Mercado Pago</b>${tagDemo}</span>
            <span class="suave peq">${esc(subFin)}</span>
          </div>
        </div>
        <div class="col gpc-u-b97f03">
          <b class="fin-num-tab gpc-u-adaa8d">${esc(saldoTxt)}</b>
          <small class="fin-num-tab ${lucroCls}">${esc(lucroTxt)}</small>
        </div>
      </div>
    </section>`;
  }

  function carregarResumoFinancasInicio() {
    if (!ferramentaVisivel('financas') || resumoFinBuscando) return;
    if (Date.now() - resumoFinTs < 60000 && resumoFinCache) return;
    if (!cx || cx.demo || !cx.online || !cx.pedirWebrtc) return;
    resumoFinBuscando = true;
    cx.pedirWebrtc('financas_resumo', {}, { tempo: 4500 }).then(r => {
      if (r && r.ok) {
        resumoFinCache = r;
        resumoFinTs = Date.now();
        if (!(window.Trava && Trava.ativa && Trava.ativa()) && localStorage.getItem('gpc_fin_discreto') !== '1') {
          gravarSnap('fin_resumo', r);
        }
        if (pagina === 'inicio') render();
      }
    }).catch(() => { }).finally(() => { resumoFinBuscando = false; });
  }

  PAG.financas = {
    html() {
      return `<div id="financas-raiz">${skeleton('financas')}</div>`;
    },
    montar() {
      garantirFinancas().then(() => {
        if (pagina !== 'financas') return;
        const r = $('#financas-raiz');
        if (r && window.GPCFinancas) window.GPCFinancas.montar(r, cx, { folha, fecharFolha, aviso, erro });
      }).catch(e => erro(e));
    }
  };

  PAG.inicio = {
    html() {
      const est = estadoPC(), [rotulo, ic] = ESTADOS[est];
      const r = cx && cx.resumo, on = est === 'ligado';
      const cls = on ? 'ligado' : est === 'ligando' ? 'ligando' : 'apagado';
      const traco = est === 'repouso' ? 'stroke-dasharray="4 14"' : est === 'ligando' ? 'stroke-dasharray="150 600"' : '';
      const subt = on && r ? `ligado há ${duracao(r.uptime_s)}` : cx && cx.estado ? 'última notícia ' + ha(cx.estado.ts) : '';
      const ROT_ENERGIA = { desligar: 'Desligar', reiniciar: 'Reiniciar', hibernar: 'Hibernar', suspender: 'Suspender', bloquear: 'Bloquear', desbloquear: 'Destravar' };
      const acoes = on
        ? '<div class="acoes-energia">' + ['desligar', 'reiniciar', 'hibernar', 'suspender', 'bloquear', 'desbloquear'].map(m => btnLbl(m === 'desbloquear' ? 'trava' : m, ROT_ENERGIA[m], m === 'desbloquear' ? 'Desbloquear PC' : nomeIcone(m), m === 'desligar' ? 'perigo' : '', `data-energia="${m}"`)).join('') + '</div>'
        : est === 'ligando' ? '' : btn('ligar', 'Ligar à distância', 'g cheio r', 'data-a="ligar"');
      const h = historico && historico.amostras ? historico.amostras.slice(-48) : [];
      const rr = on && r ? r : null;
      const clsPonto = on ? 'on' : est === 'ligando' ? 'alerta' : '';
      const dotCls = {
        cpu: 'info',
        ram: rr && rr.ram_pct >= 90 ? 'critico' : '',
        temp: rr && rr.temp_cpu >= 85 ? 'critico' : 'neutro',
        disco: rr && rr.disco_sistema_pct >= 92 ? 'critico' : 'neutro',
        rede: 'neutro',
        uptime: 'neutro',
      };
      const rotSub = { cpu: 'CPU do PC', ram: 'Memória RAM', temp: 'Temperatura', disco: 'Disco C:', rede: 'Rede', uptime: 'Tempo ligado' };
      const tile = (icn, dicaT, valor, unid, pct, serie, extra, acao, liveKey, extraKey) => `
        <div class="metrica ${on ? '' : 'suave'} ${acao ? 'clicavel' : ''}" data-dica="${esc(dicaT)}" ${acao ? `data-a="${acao}"` : ''}>
          <div class="topo"><i class="waves-dot ${dotCls[icn] || ''}" aria-hidden="true"></i><span>${esc(rotSub[icn] || dicaT)}</span></div>
          <div class="num"><span${liveKey ? ` data-live="${liveKey}"` : ''}>${valor}</span><small>${unid || ''}</small>${extra ? `<span class="waves-sub-extra"${extraKey ? ` data-live="${extraKey}"` : ''}>${extra}</span>` : (extraKey ? `<span class="waves-sub-extra" data-live="${extraKey}"></span>` : '')}</div>
          ${pct != null ? `<div class="barra fina ${faixaNivel(pct, icn === 'temp' ? 72 : 68, icn === 'temp' ? 85 : 88)}"><i${liveKey ? ` data-live-bar="${liveKey}"` : ''} data-w="${Math.max(0, Math.min(100, pct || 0))}%"></i></div>` : ''}
        </div>`;
      const diag = on ? avaliarSaudeTempoReal(rr, cache.saude) : null;
      const saudeCls = diag ? (diag.classe === 'vermelho' ? 'critico' : (diag.classe === 'amarelo' ? 'aviso' : '')) : '';
      const saudePillTxt = diag
        ? (diag.classe === 'vermelho'
          ? `Crítico · ${diag.resumo || 'Sob carga'}`
          : diag.classe === 'amarelo'
            ? `Atenção · ${diag.resumo || 'Verificar recursos'}`
            : `Normal · RAM ${rr ? n1(rr.ram_pct) + '%' : '—'} do PC`)
        : 'PC offline';
      const cpuSeg = rr && rr.cpu != null ? Math.max(4, Math.min(35, Math.round(rr.cpu * 0.35))) : 0;
      const ramSeg = rr && rr.ram_pct != null ? Math.max(4, Math.min(65, Math.round(rr.ram_pct * 0.65))) : 0;
      const ramNivelCls = rr ? faixaNivel(rr.ram_pct, 68, 88) : '';
      const footResumo = rr
        ? `<b>Ecossistema NOPC:</b> CPU ${n1(rr.cpu)}% · RAM ${bytes(rr.ram_usada)} (${n1(rr.ram_pct)}%) · Disco C: ${rr.disco_sistema_pct != null ? n1(rr.disco_sistema_pct) + '%' : '—'}${diag && diag.recs && diag.recs[0] ? ' · ' + esc(diag.recs[0]) : ''}`
        : '<b>Ecossistema NOPC:</b> Aguardando telemetria do PC em tempo real.';

      // Card da Webcam na área central
      const camSecao = on ? `
        <section class="cartao vidro c12 gpc-u-c74152">
          <div class="linha gpc-u-aff2cb">
            <div class="linha gpc-u-f17001">
              <span class="chip on">${I('camera', 'p')}<b>${camFullHD ? '1080p' : '720p'}</b></span>
            </div>
            <div class="linha gpc-u-920aa3">
              <button type="button" class="bt bt-icone-so ${camFullHD ? 'ativo cheio' : ''}" data-a="cam-fullhd" data-dica="${camFullHD ? 'Full HD 1080p (toque p/ HD)' : 'Ativar Full HD 1080p'}" title="${camFullHD ? 'Full HD 1080p' : 'HD 720p'}" aria-label="Alternar Full HD">
                ${I('expandir')}
              </button>
              <button type="button" class="bt bt-icone-so" data-a="cam-tela-cheia" data-dica="Abrir câmera em tela cheia" title="Tela cheia" aria-label="Tela Cheia">
                ${I('ver_tela')}
              </button>
              ${btn('recarregar', 'Atualizar Foto', 'bt-icone-so', 'data-a="cam-snap"')}
              <button type="button" class="bt bt-icone-so ${camAuto ? 'ativo cheio' : ''}" data-a="cam-auto" data-dica="${camAuto ? 'Pausar transmissão' : 'Retomar ao vivo'}" title="${camAuto ? 'Pausar' : 'Ao vivo'}" aria-label="${camAuto ? 'Pausar webcam' : 'Ao vivo'}">
                ${I(camAuto ? 'pausar' : 'ao_vivo')}
              </button>
              <button type="button" class="bt bt-icone-so" data-a="cam-fechar" data-dica="Ocultar webcam" title="Ocultar webcam" aria-label="Ocultar webcam">${I('cancelar')}</button>
            </div>
          </div>
          <div class="painel-cam gpc-u-74fa97" id="box-cam-inicio" data-a="cam-tela-cheia" aria-label="Toque para abrir a webcam em tela cheia">
            <img id="img-cam-inicio" alt="Transmissão da Webcam" src="${camUltima && camUltima.jpeg ? 'data:image/jpeg;base64,' + camUltima.jpeg : ''}" data-disp="${camUltima && camUltima.jpeg ? 'block' : 'none'}">
            <div class="vazio cam-load-ini" id="cam-loading-inicio" data-disp="${camUltima && camUltima.jpeg ? 'none' : 'flex'}"><span class="digitando"><i></i><i></i><i></i></span><span class="suave peq u-mt10">Conectando à câmera…</span></div>
            <div class="vazio cam-erro-box gpc-u-58458a" id="cam-erro-box-inicio"><span class="suave"></span><button type="button" class="bt cheio gpc-u-0d69e4" data-a="cam-snap">${I('recarregar', 'p')}<span>Tentar novamente</span></button></div>
            <div class="cam-overlay">
              <div class="linha gpc-u-e00d35">
                <div class="cam-tag">
                  <span class="${camAuto ? 'ponto-vivo' : ''}"></span>
                  <span>${camAuto ? (camFullHD ? 'AO VIVO · FULL HD' : 'AO VIVO') : 'WEBCAM PC'}</span>
                </div>
                <div class="cam-tag" id="cam-ts-inicio">
                  ${camUltima ? (camUltima.largura ? `${camUltima.largura}x${camUltima.altura} · ` : '') + new Date((camUltima.ts || Date.now() / 1000) * 1000).toLocaleTimeString('pt-BR') : 'Conectando'}
                </div>
              </div>
            </div>
          </div>
        </section>` : '';

      return `<div class="grade">
        <section class="cartao vidro c12 heroi waves-deck">
          <div class="waves-deck-topo">
            <div class="waves-deck-esq">
              <button type="button" class="waves-orbe-mini ${cls}" data-a="orbe" aria-label="${esc(rotulo)}" title="${on ? 'Opções de energia' : 'Ligar o PC'}" data-dica="${on ? 'Opções de energia' : 'Ligar o PC'}">${I(ic, 'p')}</button>
              <span class="waves-est-lbl">${esc(rotulo)}</span>
              <span class="waves-pill-status ${cls}"><i class="status-ponto ${clsPonto}" aria-hidden="true"></i><span data-live="uptime">${esc(subt || rotulo)}</span></span>
              <span class="chip" data-dica="Ponte de ligação">${I('ponte', 'p')}${espOnline() ? 'online' : 'offline'}</span>
              ${rr && rr.bateria ? `<span class="chip" data-dica="Bateria">${I('bateria', 'p')}${rr.bateria.pct}%</span>` : ''}
              ${on ? `<button type="button" class="chip chip-icone-so ${camAtiva ? 'on' : ''} gpc-u-74fa97" data-a="cam-toggle" title="Abrir ou ocultar Webcam" data-dica="Abrir ou ocultar Webcam" aria-label="Abrir ou ocultar Webcam">${I('camera', 'p')}</button>` : ''}
            </div>
            ${on
              ? `<button type="button" class="bt cheio waves-cta-pri" data-ir="tela" aria-label="Abrir Tela 60 FPS">${I('raio', 'p')}<span>Abrir Tela</span></button>`
              : (est === 'ligando' ? '' : `<button type="button" class="bt cheio waves-cta-pri" data-a="ligar" aria-label="Ligar PC à distância">${I('ligar', 'p')}<span>Ligar PC</span></button>`)}
          </div>
          <div class="waves-deck-barra">
            <div class="waves-micro-lbl">CONTROLE DO PC &amp; ATALHOS</div>
            <div class="waves-deck-row">
              ${acoes}
              <span class="waves-vsep" aria-hidden="true"></span>
              <div class="atalhos-polegar">
                <button type="button" class="atalho-pol icone-so" data-ir="tela" title="Tela 60 FPS" data-dica="Tela 60 FPS" aria-label="Tela 60 FPS">${I('tela')}<span class="pc-rotulo">Tela 60fps</span></button>
                <button type="button" class="atalho-pol icone-so" data-ir="mouse" title="Mouse e Teclado" data-dica="Mouse e Teclado" aria-label="Mouse e Teclado">${I('mouse')}<span class="pc-rotulo">Mouse</span></button>
                <button type="button" class="atalho-pol icone-so" data-ir="webcam" title="Webcam ao Vivo" data-dica="Webcam ao Vivo" aria-label="Webcam ao Vivo">${I('camera')}<span class="pc-rotulo">Webcam</span></button>
                <button type="button" class="atalho-pol icone-so" data-a="ir-setup-3d" title="Setup 3D do PC" data-dica="Setup 3D do PC" aria-label="Setup 3D do PC">${I('saude')}<span class="pc-rotulo">Setup 3D</span></button>
              </div>
            </div>
          </div>
        </section>
        ${camAtiva ? camSecao : ''}
        ${/trycloudflare\.com$/i.test(location.hostname || '') ? `
        <section class="cartao vidro c12 banner-pwa-fixo" role="note">
          <div class="gpc-u-df3bb6">
            <div class="gpc-u-48dfc2">⚡ Você está no túnel temporário</div>
            <div class="peq suave u-mt2">Este endereço cai quando o PC desliga. Use o <b>App Permanente</b> no Safari para conseguir <b>Ligar</b> o PC 24h!</div>
          </div>
          <a class="bt p cheio gpc-u-ef5ce5" href="${esc(linkPwaPermanente())}">🌐 Abrir App 24h</a>
        </section>` : ''}
        <section class="cartao vidro c12 waves-monitor">
          <div class="waves-mon-head">
            <div class="waves-mon-tit">
              ${I('cpu', 'p')}
              <b class="waves-card-tit">Monitor de Recursos</b>
              <span class="waves-status-badge ${saudeCls}"><i class="waves-dot ${saudeCls}" aria-hidden="true"></i>${esc(saudePillTxt)}</span>
            </div>
            <div class="waves-mon-meta">
              <span>${rr ? 'Tempo real · 5s' : 'Offline'}</span>
              ${on ? `<button type="button" class="bt cheio" data-a="otimizar-rapido" data-dica="Liberar memória RAM e otimizar PC">${I('limpar', 'p')}<span>Otimizar</span></button>` : ''}
              ${on ? `<button type="button" class="bt" data-a="diagnostico-recursos" data-dica="Ver processos que mais consomem recursos">${I('ram', 'p')}<span>Processos</span></button>` : ''}
            </div>
          </div>
          <div class="waves-prog-seg" aria-hidden="true">
            <i class="waves-seg-cpu" data-w="${cpuSeg}%"></i>
            <i class="waves-seg-ram ${ramNivelCls}" data-w="${ramSeg}%"></i>
          </div>
          <div class="metricas waves-subcards">
            ${tile('cpu', 'Processador (Toque para diagnóstico de processos)', rr ? n1(rr.cpu) : '—', '%', rr && rr.cpu, h.map(a => a.cpu), '', 'diagnostico-recursos', 'cpu')}
            ${tile('ram', 'Memória RAM (Toque para ver consumo e liberar RAM)', rr ? n1(rr.ram_pct) : '—', '%', rr && rr.ram_pct, h.map(a => a.ram), rr ? bytes(rr.ram_usada) : '', 'diagnostico-recursos', 'ram', 'ram-extra')}
            ${tile('temp', 'Temperatura do processador', rr && rr.temp_cpu != null ? Math.round(rr.temp_cpu) : '—', '°C', rr && rr.temp_cpu, h.map(a => a.temp), '', '', 'temp')}
            ${tile('disco', 'Disco do sistema', rr && rr.disco_sistema_pct != null ? n1(rr.disco_sistema_pct) : '—', '%', rr && rr.disco_sistema_pct, null, '', '', 'disco')}
            ${tile('rede', 'Rede (download / upload)', rr ? velocidade(rr.rede_down) : '—', '', null, null, rr ? '↑ ' + velocidade(rr.rede_up) : '', '', 'rede', 'rede-extra')}
            ${tile('uptime', 'Tempo ligado', rr ? duracao(rr.uptime_s) : '—', '', null, null, '', '', 'uptime-val')}
          </div>
          <div class="waves-mon-foot">${footResumo}</div>
        </section>
        ${htmlCardFinancasInicio()}
        ${htmlCardPonteMotorola()}
        ${htmlCardBrilhoVolume(false)}
      </div>`;
    },
    montar() {
      if (pcLigado()) {
        montarControlesHardwareEventos();
        carregarHardwareControles(false);
        carregarResumoFinancasInicio();
      }
      if (pcLigado() && Date.now() - ultimoHistorico > 300000) {
        ultimoHistorico = Date.now();
        cx.pedir('historico').then(h => { historico = h; if (pagina === 'inicio') render(); }).catch(() => { });
      }
      if (camAtiva && pcLigado()) {
        if (!camUltima) capturarCam();
        repetir('cam', () => { if (camAuto && camAtiva && !camBuscando) capturarCam(); }, 650);
      }
    }
  };

  function avaliarSaudeTempoReal(rr, s) {
    const cpu = s && s.cpu ? Number(s.cpu.uso) : (rr && rr.cpu != null ? Number(rr.cpu) : null);
    const ramPct = s && s.ram ? Number(s.ram.pct) : (rr && rr.ram_pct != null ? Number(rr.ram_pct) : null);
    const temp = s && s.cpu && s.cpu.temp != null ? Number(s.cpu.temp) : (rr && rr.temp_cpu != null ? Number(rr.temp_cpu) : null);
    let discoPct = rr && rr.disco_sistema_pct != null ? Number(rr.disco_sistema_pct) : null;
    let ssdLivreGB = null;
    const parts = (s && s.particoes) || (cache.arm && cache.arm.particoes) || [];
    const partC = parts.find(p => String(p.unidade || '').toUpperCase().startsWith('C:'));
    if (partC) {
      if (partC.pct != null) discoPct = Number(partC.pct);
      if (partC.livre != null) ssdLivreGB = Number(partC.livre) / (1024 ** 3);
    }

    const criticos = [];
    const atencoes = [];
    const recs = [];

    if (ramPct != null) {
      if (ramPct > 90) {
        criticos.push(`RAM crítica (${n1(ramPct)}%)`);
        recs.push('RAM acima de 90%: clique em "Otimizar Agora" ou encerre abas/apps pesados para evitar travamentos.');
      } else if (ramPct >= 78) {
        atencoes.push(`RAM elevada (${n1(ramPct)}%)`);
        recs.push('RAM acima de 78%: revise processos em 2º plano ou clique em "Otimizar Agora" para liberar memória.');
      }
    }
    if (ssdLivreGB != null) {
      if (ssdLivreGB < 10) {
        criticos.push(`SSD C: crítico (${ssdLivreGB.toFixed(1).replace('.', ',')} GB livres)`);
        recs.push('SSD com menos de 10 GB livres: limpe temporários agora e mova vídeos/downloads para o HD D:.');
      } else if (ssdLivreGB < 20) {
        atencoes.push(`SSD C: baixo (${ssdLivreGB.toFixed(1).replace('.', ',')} GB livres)`);
        recs.push('Mantenha o SSD com mais de 25 GB livres para velocidade máxima do TRIM.');
      }
    } else if (discoPct != null) {
      if (discoPct >= 95) {
        criticos.push(`SSD C: quase lotado (${n1(discoPct)}%)`);
        recs.push('Disco C: acima de 95%: limpe temporários imediatamente para evitar lentidão.');
      } else if (discoPct >= 86) {
        atencoes.push(`SSD C: elevado (${n1(discoPct)}%)`);
        recs.push('Disco C: acima de 86%: recomenda-se limpar caches descartáveis em breve.');
      }
    }
    if (temp != null) {
      if (temp > 88) {
        criticos.push(`CPU muito quente (${Math.round(temp)} °C)`);
        recs.push('Temperatura crítica (>88 °C): reduza a carga agora e verifique a ventilação/cooler.');
      } else if (temp >= 80) {
        atencoes.push(`Temperatura elevada (${Math.round(temp)} °C)`);
        recs.push('Temperatura acima de 80 °C: acompanhe a refrigeração durante tarefas pesadas.');
      }
    }
    if (cpu != null && cpu >= 92) {
      atencoes.push(`CPU saturada (${n1(cpu)}%)`);
      recs.push('Uso de CPU acima de 92%: abra "Ver Processos" para identificar o processo que está travando.');
    }
    if (s && Array.isArray(s.processos) && s.processos.length && (criticos.length || atencoes.length)) {
      const top = s.processos[0];
      recs.push(`Maior consumo no momento: ${top.nome} (${bytes(top.mem)} · ${n1(top.cpu)}% CPU).`);
    }

    if (criticos.length) {
      return {
        classe: 'vermelho',
        badge: 'NÃO RECOMENDADO CONTINUAR',
        titulo: 'Estado Crítico — Risco de Travamento',
        resumo: criticos.join(' · '),
        recs
      };
    }
    if (atencoes.length) {
      return {
        classe: 'amarelo',
        badge: 'OTIMIZAR EM BREVE',
        titulo: 'Atenção — Desempenho Sob Carga',
        resumo: atencoes.join(' · '),
        recs
      };
    }
    return {
      classe: 'verde',
      badge: 'PODE CONTINUAR',
      titulo: 'PC Saudável e Rápido',
      resumo: 'CPU, RAM e SSD dentro dos parâmetros ideais em tempo real.',
      recs: ['Sistema fluido e pronto para uso contínuo. Use "Otimizar Agora" sempre que quiser liberar RAM e temporários.']
    };
  }

  function htmlBannerSaudeTempoReal(rr, s) {
    if (!rr && !s) return '';
    const ev = avaliarSaudeTempoReal(rr, s);
    return `<section class="cartao vidro c12 saude-banner-rt ${ev.classe}" aria-live="polite">
      <div class="saude-rt-topo">
        <div class="saude-rt-info">
          <div class="linha gpc-u-c23c11">
            <span class="saude-rt-dot"></span>
            <b class="u-fs-base">${esc(ev.titulo)}</b>
            <span class="saude-rt-badge">${esc(ev.badge)}</span>
          </div>
          <div class="suave peq u-mt4">${esc(ev.resumo)}</div>
        </div>
        <div class="linha u-g8 u-wrap">
          <button type="button" class="bt bt-icone-so cheio" data-a="otimizar-rapido" data-dica="Otimizar Agora (liberar RAM e temporários)" aria-label="Otimizar Agora">${I('limpar')}<span class="pc-rotulo">Otimizar</span></button>
          <button type="button" class="bt bt-icone-so" data-a="diagnostico-recursos" data-dica="Ver Processos e Consumo" aria-label="Ver Processos">${I('ram')}<span class="pc-rotulo">Processos</span></button>
        </div>
      </div>
      <ul class="saude-rec-lista">${ev.recs.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
    </section>`;
  }

  function atualizarSaudeDOM(s) {
    if (pagina !== 'saude' || !s) return false;
    const raiz = $('#pagina');
    if (!raiz || !raiz.querySelector('[data-sl="cpu-uso"]')) return false;
    const setT = (k, v) => { const el = raiz.querySelector(`[data-sl="${k}"]`); if (el) el.textContent = v; };
    const setH = (k, h) => { const el = raiz.querySelector(`[data-sl="${k}"]`); if (el) el.innerHTML = h; };
    setT('cpu-uso', n1(s.cpu.uso));
    setT('cpu-temp', s.cpu.temp != null ? Math.round(s.cpu.temp) + ' °C' : '—');
    setT('cpu-freq', (s.cpu.freq_mhz ? (s.cpu.freq_mhz / 1000).toFixed(2).replace('.', ',') + ' GHz' : '') + ` · ${s.nucleos}N/${s.threads}T`);
    const nuc = raiz.querySelector('[data-sl="cpu-nucleos"]');
    if (nuc && Array.isArray(s.cpu.nucleos)) {
      const bars = nuc.querySelectorAll('i');
      if (bars.length === s.cpu.nucleos.length) {
        s.cpu.nucleos.forEach((v, i) => { bars[i].style.height = Math.max(4, v) + '%'; });
      } else {
        nuc.innerHTML = s.cpu.nucleos.map(v => `<i data-h="${Math.max(4, v)}%"></i>`).join('');
        if (window.GPCEstilo) window.GPCEstilo.hidratar(nuc);
      }
    }
    setT('ram-pct', n1(s.ram.pct));
    setT('ram-txt', `${bytes(s.ram.usada)} / ${bytes(s.ram.total)}`);
    const ramBarWrap = raiz.querySelector('[data-sl="ram-bar"] > .barra');
    if (ramBarWrap) {
      ramBarWrap.className = 'barra ' + faixaNivel(s.ram.pct, 68, 88);
      const ramBar = ramBarWrap.querySelector('i');
      if (ramBar) ramBar.style.width = Math.max(0, Math.min(100, s.ram.pct || 0)) + '%';
    }
    setT('ram-swap', `${n1(s.ram.swap_pct)}% de ${bytes(s.ram.swap_total)}`);
    setT('rede-down', velocidade(s.rede.down));
    setT('rede-up', velocidade(s.rede.up));
    setH('saude-anel', anel(s.pontuacao, 150, 12, s.pontuacao));
    const procs = (s.processos || []).map(p => `<div class="item"><div class="ico">${I('processos')}</div><div class="meio"><b>${esc(p.nome)}</b><span>${p.pids.length > 1 ? p.pids.length + ' processos · ' : ''}${bytes(p.mem)}</span></div>
            <b class="u-minw54">${n1(p.cpu)}%</b>${btn('encerrar', 'Encerrar processo', 'p r', `data-encerrar="${esc(p.nome)}"`)}</div>`).join('');
    setH('saude-procs', procs);
    if (s.hardware) window._ultimoHw = s.hardware;
    if (window.Hardware3D && window.Hardware3D.atualizarTelemetria) {
      window.Hardware3D.atualizarTelemetria('hw2d-saude', s);
    }
    return true;
  }

  PAG.saude = {
    html() {
      const s = cache.saude;
      if (s && s.hardware) window._ultimoHw = s.hardware;
      if (!pcLigado()) return offline();
      if (!s) return skeleton('saude');
      const h = historico && historico.amostras || [];
      const alertas = s.alertas.length ? s.alertas.map(a => `<div class="alerta">${I(a.icone || 'alerta')}<span>${esc(a.texto)}</span></div>`).join('') : `<div class="linha suave">${I('ok')}<span>Nenhum problema encontrado</span></div>`;
      const sensores = (s.temperaturas || []).slice(0, 12).map(t => `<div class="linha sep"><span class="suave">${esc(t.nome)}${t.grupo && t.grupo !== 'acpi' ? ' · ' + esc(String(t.grupo).split('/').pop().trim()) : ''}</span><b>${Math.round(t.valor)} °C</b></div>`).join('');
      const gpus = (s.gpu || []).map(g => `<div class="col"><b>${esc(g.nome)}</b>
        <div class="linha sep"><span class="linha" data-dica="Uso">${I('gpu', 'p')}${g.uso != null ? Math.round(g.uso) + '%' : '—'}</span><span class="linha" data-dica="Temperatura">${I('temp', 'p')}${g.temp != null ? Math.round(g.temp) + ' °C' : '—'}</span><span class="linha" data-dica="Memória de vídeo">${I('ram', 'p')}${g.mem_total_mb ? bytes(g.mem_usada_mb * 1048576) + ' / ' + bytes(g.mem_total_mb * 1048576) : '—'}</span></div>
        ${g.uso != null ? barra(g.uso, 'fina') : ''}</div>`).join('') || vazio('gpu', 'Sem dados da placa de vídeo');
      return `<div class="grade">
        ${htmlBannerSaudeTempoReal(cx && cx.resumo, s)}
        <section class="cartao vidro c4">${cab('pontuacao', 'Pontuação de saúde')}
          <div class="col u-items-center" data-sl="saude-anel">${anel(s.pontuacao, 150, 12, s.pontuacao)}</div>
          <div class="col u-mt14">${alertas}</div>
          <div class="u-mt12"><button type="button" class="bt p cheio u-w100" data-a="abrir-setup-links">${I('parear', 'p')}<span>Compartilhar Meu Setup (PDF / Links)</span></button></div></section>
        <section class="cartao vidro c8">${cab('cpu', 'Processador', `<span class="suave peq">${esc(s.processador || '')}</span>`)}
          <div class="linha sep gpc-u-f2e7ed">
            <div class="num g"><span data-sl="cpu-uso">${n1(s.cpu.uso)}</span><small>%</small></div>
            <div class="col gpc-u-6dd607">
              <span class="linha" data-dica="Temperatura">${I('temp', 'p')}<b data-sl="cpu-temp">${s.cpu.temp != null ? Math.round(s.cpu.temp) + ' °C' : '—'}</b></span>
              <span class="linha suave peq" data-dica="Frequência" data-sl="cpu-freq">${s.cpu.freq_mhz ? (s.cpu.freq_mhz / 1000).toFixed(2).replace('.', ',') + ' GHz' : ''} · ${s.nucleos}N/${s.threads}T</span>
            </div></div>
          <div class="nucleos u-mt12" data-dica="Uso de cada núcleo" data-sl="cpu-nucleos">${s.cpu.nucleos.map(v => `<i data-h="${Math.max(4, v)}%"></i>`).join('')}</div>
          <div class="u-mt14" data-dica="Histórico de 24 horas">${grafico(h.map(a => a.cpu), { altura: 70, max: 100 }) || ''}</div></section>
        <section class="cartao vidro c6">${cab('ram', 'Memória RAM')}
          <div class="linha sep"><div class="num"><span data-sl="ram-pct">${n1(s.ram.pct)}</span><small>%</small></div><span class="suave" data-sl="ram-txt">${bytes(s.ram.usada)} / ${bytes(s.ram.total)}</span></div>
          <div class="u-my10" data-sl="ram-bar">${barra(s.ram.pct, faixaNivel(s.ram.pct, 68, 88))}</div>
          <div class="linha sep suave peq"><span>Memória virtual</span><span data-sl="ram-swap">${n1(s.ram.swap_pct)}% de ${bytes(s.ram.swap_total)}</span></div>
          <div class="u-mt12">${grafico(h.map(a => a.ram), { altura: 56, max: 100 })}</div></section>
        <section class="cartao vidro c6">${cab('temp', 'Temperaturas')}
          <div class="col">${sensores || vazio('temp', 'Instale o LibreHardwareMonitor para ver as temperaturas (veja o LEIA-ME)')}</div>
          ${h.some(a => a.temp) ? `<div class="u-mt12">${grafico(h.map(a => a.temp), { altura: 56, min: 20, max: 100 })}</div>` : ''}</section>
        <section class="cartao vidro c6">${cab('gpu', 'Placa de vídeo')}<div class="col">${gpus}</div></section>
        <section class="cartao vidro c6">${cab('disco', 'Discos físicos')}<div class="lista">${discosFisicos(s.discos)}</div></section>
        <section class="cartao vidro c6">${cab('rede', 'Rede')}
          <div class="linha sep"><div class="col u-g4"><span class="suave peq">↓</span><div class="num" data-sl="rede-down">${velocidade(s.rede.down)}</div></div>
          <div class="col gpc-u-1c05f1"><span class="suave peq">↑</span><div class="num" data-sl="rede-up">${velocidade(s.rede.up)}</div></div></div></section>
        <section class="cartao vidro c6">${cab('bateria', 'Bateria')}
          ${s.bateria ? `<div class="linha sep"><div class="num">${s.bateria.pct}<small>%</small></div><span class="suave">${s.bateria.carregando ? 'na tomada' : s.bateria.restante_min ? duracao(s.bateria.restante_min * 60) + ' restantes' : 'na bateria'}</span></div><div class="u-mt10">${barra(s.bateria.pct)}</div>` : vazio('bateria', 'Computador sem bateria')}</section>
        <section class="cartao vidro c12" id="hw-card-saude">${cab('hardware', 'Mapa 3D/2D do Sistema & Conectores de Hardware')}
          <div id="hw-saude-host">${window.Hardware2D ? window.Hardware2D.renderizarSecao(s.hardware || window._ultimoHw, 'hw2d-saude') : '<div class="hw-lazy-slot vazio gpc-u-53f2cc" data-hw-cid="hw2d-saude"><span class="digitando"><i></i><i></i><i></i></span><span class="suave peq">Role até aqui para carregar o mapa 3D/2D…</span></div>'}</div>
        </section>
        <section class="cartao vidro c12">${cab('processos', 'Processos', btn('recarregar', 'Atualizar', 'p r', 'data-a="saude"'))}
          <div class="lista" data-sl="saude-procs">${(s.processos || []).map(p => `<div class="item"><div class="ico">${I('processos')}</div><div class="meio"><b>${esc(p.nome)}</b><span>${p.pids.length > 1 ? p.pids.length + ' processos · ' : ''}${bytes(p.mem)}</span></div>
            <b class="u-minw54">${n1(p.cpu)}%</b>${btn('encerrar', 'Encerrar processo', 'p r', `data-encerrar="${esc(p.nome)}"`)}</div>`).join('')}</div></section>
      </div>`;
    },
    montar() {
      if (!pcLigado()) return;
      const buscar = () => {
        if (saudeBuscando) return;  // não empilha pedidos se o PC estiver lento
        saudeBuscando = true;
        cx.pedir('saude').then(s => {
          cache.saude = s; cacheTs.saude = Date.now(); gravarSnap('saude', s);
          if (pagina === 'saude' && !document.querySelector('#fundo.on')) {
            if (!atualizarSaudeDOM(s)) render();
          }
        })
          .catch(e => { if (!cache.saude) erro(e); }).finally(() => { saudeBuscando = false; });
      };
      if (!cache.saude || Date.now() - (cacheTs.saude || 0) > 5000) buscar();
      repetir('saude', buscar, 5000);
      if (!historico || Date.now() - ultimoHistorico > 300000) { ultimoHistorico = Date.now(); cx.pedir('historico').then(h => { historico = h; }).catch(() => { }); }
    }
  };

  function discosFisicos(discos) {
    if (discos == null) return `<div class="vazio"><span class="digitando"><i></i><i></i><i></i></span><span class="suave peq">Lendo a saúde dos discos…</span></div>`;
    if (!discos.length) return vazio('disco', 'Sem dados físicos (rode o agente como administrador)');
    return discos.map(d => {
      const ok = !d.saude || /healthy|íntegro|ok/i.test(d.saude);
      return `<div class="item"><div class="ico" data-dica="${ok ? 'Disco saudável' : 'Atenção: ' + esc(d.saude)}">${I(ok ? 'ok' : 'alerta')}</div>
        <div class="meio"><b>${esc(d.nome)}</b><span>${esc([d.tipo && d.tipo !== 'Unspecified' ? d.tipo : '', d.barramento, bytes(d.tamanho)].filter(Boolean).join(' · '))}</span></div>
        <div class="col gpc-u-7e0cc6">
          ${d.temp != null ? `<span class="linha" data-dica="Temperatura">${I('temp', 'p')}${d.temp} °C</span>` : ''}
          ${d.desgaste != null ? `<span class="linha" data-dica="Desgaste do SSD">${I('pontuacao', 'p')}${d.desgaste}%</span>` : ''}
          ${d.horas != null ? `<span class="linha suave" data-dica="Horas ligado">${I('uptime', 'p')}${Math.round(d.horas).toLocaleString('pt-BR')} h</span>` : ''}
        </div></div>`;
    }).join('');
  }

  function offline() {
    const est = estadoPC();
    return `<section class="cartao vidro"><div class="vazio">${I(ESTADOS[est][1], 'gg')}<b class="u-fs-md">${esc(ESTADOS[est][0])}</b>
      <span>Esta função precisa do PC ligado.</span>${est !== 'ligando' && est !== 'conectando' ? btn('ligar', 'Ligar à distância', 'g cheio texto gpc-u-652d6e', 'data-a="ligar"').replace('</button>', '<span>Ligar</span></button>') : ''}</div></section>`;
  }

  let pastaAtual = null, pastaDados = null, pastaCarregando = false;
  let armBuscando = false, armTimer = null, armErro = '';
  let saudeBuscando = false;
  PAG.armazenamento = {
    html() {
      if (!pcLigado()) return offline();
      const a = cache.arm;
      if (!a) {
        if (armErro) {
          return `<section class="cartao vidro erro-bloco">${I('alerta', 'g')}<span class="erro-bloco-msg">${esc(armErro)}</span><button type="button" class="bt cheio r" data-a="recarregar-arm">${I('recarregar', 'p')}<span>Tentar novamente</span></button></section>`;
        }
        return skeleton('arm');
      }
      const clsPart = a.particoes.length === 1 ? 'c12' : 'c6';
      const parts = a.particoes.map(p => `<section class="cartao vidro ${clsPart}">${cab('disco', 'Unidade ' + p.unidade.replace(/\\$/, ''))}
        <div class="linha sep"><div class="num">${n1(p.pct)}<small>%</small></div><span class="suave">${bytes(p.livre)} livres de ${bytes(p.total)}</span></div>
        <div class="u-mt10">${barra(p.pct)}</div>${p.pct >= 85 ? `<div class="linha peq u-mt10">${I('alerta', 'p')}Pouco espaço livre</div>` : ''}</section>`).join('');
      const pd = pastaDados;
      const maior = pd && pd.itens.length ? pd.itens[0].tamanho : 1;
      const itensPasta = pastaCarregando ? carregando() : pd ? (pd.itens.map(i => `<div class="item ${i.pasta ? 'toque' : ''}" ${i.pasta ? `data-pasta="${esc(i.caminho)}"` : ''}>
          <div class="ico">${I(i.pasta ? 'pasta' : 'instalados')}</div><div class="meio"><b>${esc(i.nome)}</b>${barra(i.tamanho / maior * 100, 'fina')}</div><b class="gpc-u-d3e8c7">${bytes(i.tamanho)}</b></div>`).join('') || vazio('pasta', 'Pasta vazia')) :
        `<div class="vazio">${btn('pasta', 'Analisar pasta do usuário', 'g r cheio', 'data-a="analisar"')}</div>`;
      return `<div class="grade">${parts}
        <section class="cartao vidro c6">${cab('lixeira', 'Lixeira')}
          <div class="linha sep"><div class="num">${bytes(a.lixeira.tamanho)}</div>${btn('lixeira', 'Esvaziar lixeira', 'g r perigo', 'data-a="lixeira"' + (a.lixeira.tamanho ? '' : ' disabled'))}</div>
          <span class="suave peq">${a.lixeira.itens} itens</span></section>
        <section class="cartao vidro c6">${cab('limpar', 'Arquivos temporários')}
          <div class="linha sep"><div class="num">${bytes(a.temporarios)}</div>${btn('limpar', 'Limpar temporários', 'g r perigo', 'data-a="limpar"')}</div>
          <span class="suave peq">Apaga só os que têm mais de 1 dia</span></section>
        <section class="cartao vidro c12">${cab('disco', 'Discos físicos')}<div class="lista">${discosFisicos(a.fisicos)}</div></section>
        <section class="cartao vidro c12">${cab('pasta', 'O que ocupa espaço', pd ? `${pd.pai ? btn('voltar', 'Pasta anterior', 'p r', `data-pasta="${esc(pd.pai)}"`) : ''}${btn('recarregar', 'Analisar de novo', 'p r', `data-pasta="${esc(pd.caminho)}"`)}` : '')}
          ${pd ? `<div class="suave peq gpc-u-ee8024">${esc(pd.caminho)}${pd.parcial ? ' · resultado parcial' : ''}</div>` : ''}
          <div class="lista">${itensPasta}</div></section>
      </div>`;
    },
    montar() {
      // a saúde dos discos chega depois (leitura lenta no PC): pergunta de novo até vir; se snapshot antigo, atualiza em segundo plano
      const stale = !cacheTs.arm || (Date.now() - cacheTs.arm > 45000);
      if (!pcLigado() || armBuscando || (cache.arm && !stale && (cache.arm.fisicos != null || armTimer))) return;
      armBuscando = true;
      armErro = '';
      cx.pedir('armazenamento').then(a => {
        armBuscando = false; armErro = ''; cache.arm = a; cacheTs.arm = Date.now(); gravarSnap('arm', a);
        if (a.fisicos == null) armTimer = setTimeout(() => { armTimer = null; if (pagina === 'armazenamento') PAG.armazenamento.montar(); }, 5000);
        if (pagina === 'armazenamento') render();
      }).catch(e => {
        armBuscando = false;
        if (!cache.arm) {
          armErro = (e && e.message) || 'Não foi possível ler os discos agora.';
          erro(e);
          if (pagina === 'armazenamento') render();
        }
      });
    }
  };
  async function analisarPasta(caminho) {
    pastaCarregando = true; render();
    try { pastaDados = await cx.tarefa('analisar_pasta', { caminho }); pastaAtual = pastaDados.caminho; }
    catch (e) { erro(e); } finally { pastaCarregando = false; if (pagina === 'armazenamento') render(); }
  }

  let abaApps = 'instalados', buscaApps = '';
  const appsBuscando = { instalados: false, atualizacoes: false, atalhos: false };
  const appsErro = { instalados: '', atualizacoes: '', atalhos: '' };
  function htmlCorpoApps() {
    let corpo = skeleton('apps');
    const filtro = l => buscaApps ? l.filter(a => a.nome.toLowerCase().includes(buscaApps.toLowerCase())) : l;
    if (abaApps === 'instalados' && cache.apps) {
      const l = filtro(cache.apps.lista);
      corpo = `<div class="suave peq u-mb8">${l.length} programas</div><div class="lista">${l.map(a => `<div class="item"><div class="ico">${I('instalados')}</div>
          <div class="meio"><b>${esc(a.nome)}</b><span>${esc([a.versao, a.editor, a.tamanho ? bytes(a.tamanho) : '', a.instalado].filter(Boolean).join(' · '))}</span></div>
          ${a.desinstalavel ? btn('desinstalar', 'Desinstalar', 'p r', `data-desinstalar="${esc(a.id)}" data-nome="${esc(a.nome)}"`) : ''}</div>`).join('') || vazio('buscar', 'Nada encontrado')}</div>`;
      if (cache.apps.aviso) corpo = vazio('info', cache.apps.aviso);
    } else if (abaApps === 'atualizacoes' && cache.upd) {
      const l = filtro(cache.upd.lista);
      corpo = cache.upd.aviso ? vazio('info', cache.upd.aviso) : l.length ? `<div class="linha sep u-mb10"><span class="suave peq">${l.length} atualizações</span>${btn('atualizacoes', 'Atualizar todos', 'cheio', 'data-a="atualizar-todos"')}</div>
          <div class="lista">${l.map(a => `<div class="item"><div class="ico">${I('atualizacoes')}</div><div class="meio"><b>${esc(a.nome)}</b><span>${esc(a.versao)} → ${esc(a.nova)}</span></div>
          ${btn('atualizar', 'Atualizar', 'p r', `data-atualizar="${esc(a.id)}" data-nome="${esc(a.nome)}"`)}</div>`).join('')}</div>` : vazio('ok', 'Tudo atualizado');
    } else if (abaApps === 'atalhos' && cache.atalhos) {
      const l = filtro(cache.atalhos.lista);
      corpo = `<div class="atalhos">${l.map(a => `<div class="item toque" data-abrir="${esc(a.id)}" data-nome="${esc(a.nome)}" data-dica="Abrir no PC"><div class="meio"><b>${esc(a.nome)}</b></div>${I('abrir', 'p')}</div>`).join('') || vazio('buscar', 'Nada encontrado')}</div>`;
    } else if (appsErro[abaApps]) {
      corpo = `<div class="erro-bloco">${I('alerta', 'g')}<span class="erro-bloco-msg">${esc(appsErro[abaApps])}</span><button type="button" class="bt cheio r" data-a="recarregar-apps">${I('recarregar', 'p')}<span>Tentar novamente</span></button></div>`;
    }
    return corpo;
  }
  PAG.apps = {
    html() {
      if (!pcLigado()) return offline();
      const seg = ['instalados', 'atualizacoes', 'atalhos'].map(a => btn(a, nomeIcone(a), abaApps === a ? 'ativo' : '', `data-aba="${a}"`)).join('');
      const busca = `<div class="campo campo-busca gpc-u-5f2fcd">${I('buscar')}<input id="busca-apps" type="search" placeholder="Buscar aplicativo…" value="${esc(buscaApps)}" aria-label="Buscar aplicativo"><button type="button" class="bt-limpar-busca" data-limpar-busca="apps" aria-label="Limpar busca"${buscaApps ? '' : ' hidden'}>✕</button></div>`;
      return `<section class="cartao vidro"><div class="linha gpc-u-bb175e"><div class="segmentos">${seg}</div>${busca}${btn('recarregar', 'Atualizar lista', 'r', 'data-a="recarregar-apps"')}</div><div id="apps-corpo">${htmlCorpoApps()}</div></section>`;
    },
    montar() {
      if (!pcLigado()) return;
      const inp = $('#busca-apps');
      if (inp) inp.addEventListener('input', () => {
        buscaApps = inp.value;
        const limpar = document.querySelector('[data-limpar-busca="apps"]');
        if (limpar) limpar.hidden = !buscaApps;
        const c = $('#apps-corpo');
        if (c) c.innerHTML = htmlCorpoApps();
      });
      carregarApps(false);
    }
  };
  function carregarApps(forcar) {
    const fim = () => {
      if (pagina !== 'apps') return;
      const c = $('#apps-corpo');
      if (c) c.innerHTML = htmlCorpoApps();
      else render();
    };
    if (abaApps === 'instalados' && !appsBuscando.instalados && (forcar || !cache.apps)) {
      appsBuscando.instalados = true;
      appsErro.instalados = '';
      if (forcar) { cache.apps = null; fim(); }
      cx.pedir('apps', {}, { tempo: 40000 }).then(r => { appsErro.instalados = ''; cache.apps = r; cacheTs.apps = Date.now(); gravarSnap('apps', r); fim(); }).catch(e => { appsErro.instalados = (e && e.message) || 'Não foi possível listar os programas.'; erro(e); fim(); }).finally(() => { appsBuscando.instalados = false; });
    }
    if (abaApps === 'atualizacoes' && !appsBuscando.atualizacoes && (forcar || !cache.upd)) {
      appsBuscando.atualizacoes = true;
      appsErro.atualizacoes = '';
      if (forcar) { cache.upd = null; fim(); }
      cx.tarefa('atualizacoes').then(r => { appsErro.atualizacoes = ''; cache.upd = r; fim(); }).catch(e => { cache.upd = { lista: [], aviso: e.message }; fim(); }).finally(() => { appsBuscando.atualizacoes = false; });
    }
    if (abaApps === 'atalhos' && !appsBuscando.atalhos && (forcar || !cache.atalhos)) {
      appsBuscando.atalhos = true;
      appsErro.atalhos = '';
      if (forcar) { cache.atalhos = null; fim(); }
      cx.pedir('atalhos', {}, { tempo: 40000 }).then(r => { appsErro.atalhos = ''; cache.atalhos = r; cacheTs.atalhos = Date.now(); gravarSnap('atalhos', r); fim(); }).catch(e => { appsErro.atalhos = (e && e.message) || 'Não foi possível carregar os atalhos.'; erro(e); fim(); }).finally(() => { appsBuscando.atalhos = false; });
    }
  }

  let telaAuto = false, telaMonitor = 0, telaMonitorEscolhido = false, telaUltima = null, telaBuscando = false, telaImersiva = true;

  const CRD_SVG = {
    voltar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    monitores: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4.5" width="13" height="9.5" rx="1.6"/><path d="M8 14v3M5.5 17h5"/><rect x="8.5" y="9" width="13" height="9.5" rx="1.6" fill="rgba(20,21,24,0.85)"/></svg>',
    fit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="12.5" rx="1.8"/><path d="M8 20h8M12 17v3"/></svg>',
    teclado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M6.5 9.5h.01M10 9.5h.01M13.5 9.5h.01M17 9.5h.01M6.5 13h.01M17 13h.01M9.5 15.5h5"/></svg>',
    toque: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 11.5V5.5a1.5 1.5 0 0 1 3 0V11"/><path d="M14 10.5a1.5 1.5 0 0 1 3 0V12"/><path d="M17 11.5a1.5 1.5 0 0 1 3 0v3.5a6 6 0 0 1-6 6h-2a6 6 0 0 1-5.2-3l-2.3-4a1.5 1.5 0 0 1 2.5-1.6L11 15V11.5"/><path d="M9 4.5a4 4 0 0 1 7 0" opacity=".55"/></svg>',
    trackpad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 3.5l6.5 16.5 2.4-6.1 6.1-2.4L5.5 3.5z"/></svg>',
    audioOn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
    audioOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M21 9l-6 6M15 9l6 6"/></svg>',
    mais: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5.5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="18.5" r="1.6"/></svg>'
  };

  function fecharPopoversCrd() {
    document.querySelectorAll('.crd-pop.aberto').forEach(p => p.classList.remove('aberto'));
  }

  function atualizarBotoesBarraCrd(info) {
    const modo = (info && info.modo) || (window.TelaWebRTC && window.TelaWebRTC.obterModoControle()) || 'toque';
    const audioOn = info && info.audio != null ? info.audio : (window.TelaWebRTC && window.TelaWebRTC.audioAtivo());
    const btModo = $('#crd-btn-modo');
    if (btModo) {
      btModo.innerHTML = modo === 'trackpad' ? CRD_SVG.trackpad : CRD_SVG.toque;
      btModo.classList.toggle('ativo', modo === 'trackpad');
      btModo.setAttribute('aria-label', modo === 'trackpad' ? 'Modo Trackpad (toque para Toque Direto)' : 'Modo Toque Direto (toque para Trackpad)');
      btModo.dataset.dica = modo === 'trackpad' ? 'Modo Trackpad ativo' : 'Modo Toque Direto ativo';
    }
    const btModoMob = $('#crd-mob-modo');
    if (btModoMob) {
      btModoMob.classList.toggle('ativo', modo === 'trackpad');
      btModoMob.innerHTML = modo === 'trackpad' ? CRD_SVG.trackpad : CRD_SVG.toque;
      const dicaM = modo === 'trackpad' ? 'Modo Trackpad ativo' : 'Modo Toque Direto ativo';
      btModoMob.dataset.dica = dicaM;
      btModoMob.setAttribute('aria-label', dicaM);
    }
    const btAudio = $('#crd-btn-audio');
    if (btAudio) {
      btAudio.innerHTML = audioOn ? CRD_SVG.audioOn : CRD_SVG.audioOff;
      btAudio.classList.toggle('ativo', !!audioOn);
    }
    const zoomTag = $('#crd-zoom-tag');
    if (zoomTag && info && info.zoom != null) {
      zoomTag.textContent = info.zoom > 1.05 ? `${info.zoom.toFixed(1)}x${info.roiHd ? ' HD' : ''}` : '';
      zoomTag.classList.toggle('hd', !!info.roiHd);
      zoomTag.hidden = !(info.zoom > 1.05);
    }
  }

  PAG.tela = {
    html() {
      if (!pcLigado()) return offline();
      if (!telaMonitorEscolhido && ehFormatoCelular() && window.innerHeight > window.innerWidth) {
        telaMonitor = 1; // Celular na vertical: foca no Monitor Principal legível em vez de esmagar 3 monitores em 88px
      }
      const t = telaUltima;
      const ehDemo = !!(cx && cx.demo);
      const temFotoTela = !!(t && t.jpeg);
      const midiaInicial = ehDemo
        ? telaDemo(telaMonitor)
        : `<img id="img-tela" alt="Tela do PC" ${temFotoTela ? `src="data:image/jpeg;base64,${t.jpeg}"` : 'class="u-hide"'}>${temFotoTela ? '' : carregando()}`;
      const numMons = Math.max((t && t.monitores) || 0, 3);
      const perf = (window.TelaWebRTC && window.TelaWebRTC.obterPerfil()) || 'equilibrado';
      const modo = (window.TelaWebRTC && window.TelaWebRTC.obterModoControle()) || 'toque';
      const audioOn = !!(window.TelaWebRTC && window.TelaWebRTC.audioAtivo());
      const rotuloMon = telaMonitor === 0 ? `Todos (${numMons})` : `Monitor ${telaMonitor}`;

      const itensMon = [
        `<button type="button" class="crd-pop-item ${telaMonitor === 0 ? 'ativo' : ''}" data-monitor="0"><span>🖥️ Todos os ${numMons} Monitores</span><small>Panorama</small></button>`,
        ...Array.from({ length: numMons }, (_, i) => {
          const n = i + 1;
          const desc = n === 1 ? 'Principal' : (n === 2 ? 'Centro' : 'Lateral');
          return `<button type="button" class="crd-pop-item ${telaMonitor === n ? 'ativo' : ''}" data-monitor="${n}"><span>Monitor ${n}</span><small>${desc}</small></button>`;
        })
      ].join('');

      return `<div class="crd-shell ${telaImersiva ? 'imersivo' : ''}" id="crd-shell">
        <header class="crd-bar" role="toolbar" aria-label="Controles do Controle Remoto">
          <div class="crd-bar-esq">
            <button type="button" class="crd-ic" data-ir="inicio" data-dica="Voltar ao painel" aria-label="Voltar ao painel">${CRD_SVG.voltar}</button>
            <span class="rtc-pill ${ehDemo ? 'online' : 'conectando'}" id="crd-status-pill">${ehDemo ? `Demo · ${rotuloMon}` : rotuloMon}</span>
            <span class="crd-zoom-tag" id="crd-zoom-tag" hidden></span>
          </div>
          <div class="crd-bar-dir">
            <button type="button" class="crd-ic" data-a="crd-monitores" data-dica="Escolher monitor (${rotuloMon})" aria-label="Escolher monitor">${CRD_SVG.monitores}</button>
            <button type="button" class="crd-ic" data-a="crd-fit" data-dica="Ajustar à tela / Resetar zoom" aria-label="Ajustar à tela">${CRD_SVG.fit}</button>
            <button type="button" class="crd-ic" data-a="rtc-teclado" data-dica="Abrir teclado do PC" aria-label="Abrir teclado">${CRD_SVG.teclado}</button>
            <button type="button" class="crd-ic ${modo === 'trackpad' ? 'ativo' : ''}" id="crd-btn-modo" data-a="crd-modo" data-dica="${modo === 'trackpad' ? 'Modo Trackpad ativo' : 'Modo Toque Direto ativo'}" aria-label="Alternar modo Toque ou Trackpad">${modo === 'trackpad' ? CRD_SVG.trackpad : CRD_SVG.toque}</button>
            <button type="button" class="crd-ic ${audioOn ? 'ativo' : ''}" id="crd-btn-audio" data-a="rtc-audio" data-dica="Ativar ou silenciar áudio do PC" aria-label="Áudio do PC">${audioOn ? CRD_SVG.audioOn : CRD_SVG.audioOff}</button>
            <button type="button" class="crd-ic" data-a="crd-menu" data-dica="Mais opções e qualidade" aria-label="Mais opções">${CRD_SVG.mais}</button>
          </div>
        </header>

        <div class="crd-pop" id="crd-pop-mon" role="menu" aria-label="Selecionar monitor">
          <div class="crd-pop-tit">Monitores</div>
          ${itensMon}
        </div>

        <div class="crd-pop" id="crd-pop-menu" role="menu" aria-label="Opções do controle remoto">
          <div class="crd-pop-tit">Qualidade da Transmissão</div>
          <div class="crd-pop-seg">
            <button type="button" class="bt ${perf === 'ultra' ? 'ativo' : ''}" data-rtc-perfil="ultra">60 FPS</button>
            <button type="button" class="bt ${perf === 'equilibrado' ? 'ativo' : ''}" data-rtc-perfil="equilibrado">30 FPS</button>
            <button type="button" class="bt ${perf === 'eco' ? 'ativo' : ''}" data-rtc-perfil="eco">4G</button>
          </div>
          <div class="crd-pop-tit u-mt8">Acessibilidade (1 Toque)</div>
          <div class="crd-pop-a11y">
            <button type="button" class="bt" data-a="crd-zoom-out" aria-label="Diminuir zoom">Zoom −</button>
            <button type="button" class="bt" data-a="crd-fit" aria-label="Ajustar tela">1x</button>
            <button type="button" class="bt" data-a="crd-zoom-in" aria-label="Aumentar zoom">Zoom +</button>
            <button type="button" class="bt" data-a="crd-rclick" aria-label="Clique direito">Dir.</button>
          </div>
          <div class="crd-pop-tit u-mt8">Atalhos do Windows</div>
          <div class="crd-pop-grid">
            <button type="button" class="bt" data-crd-combo="win+d">Win+D</button>
            <button type="button" class="bt" data-crd-combo="alt+tab">Alt+Tab</button>
            <button type="button" class="bt" data-crd-combo="ctrl+shift+esc">Tarefas</button>
            <button type="button" class="bt" data-crd-combo="alt+f4">Alt+F4</button>
          </div>
          <div class="crd-pop-sep"></div>
          <button type="button" class="crd-pop-item" data-a="tela"><span class="linha u-g8">${I('recarregar', 'p')}<span>Reconectar WebRTC</span></span></button>
          <button type="button" class="crd-pop-item" data-a="tela-auto"><span class="linha u-g8">${I(telaAuto ? 'pausar' : 'play', 'p')}<span>${telaAuto ? 'Pausar captura' : 'Retomar captura'}</span></span></button>
          <button type="button" class="crd-pop-item" data-a="tela-ia"><span class="linha u-g8">${I('analisar', 'p')}<span>Analisar tela com IA</span></span></button>
          <button type="button" class="crd-pop-item" data-a="tela-baixar"><span class="linha u-g8">${I('baixar', 'p')}<span>Baixar print da tela</span></span></button>
          <button type="button" class="crd-pop-item" data-a="rtc-turn"><span class="linha u-g8">${I('ajustes', 'p')}<span>Configurar TURN 4G</span></span></button>
          <button type="button" class="crd-pop-item" data-a="crd-toggle-bar"><span class="linha u-g8">${I('olho', 'p')}<span>Ocultar barra (3 dedos)</span></span></button>
          <button type="button" class="crd-pop-item" data-a="tela-expandir"><span class="linha u-g8">${I(telaImersiva ? 'minimizar' : 'expandir', 'p')}<span>${telaImersiva ? 'Sair da Tela Cheia' : 'Modo Tela Cheia'}</span></span></button>
          <button type="button" class="crd-pop-item" data-ir="mouse"><span class="linha u-g8">${I('mouse', 'p')}<span>Abrir Trackpad Clássico</span></span></button>
        </div>

        <button type="button" class="crd-bar-reabrir" data-a="crd-toggle-bar" aria-label="Mostrar barra de controles" data-dica="Mostrar barra (ou toque com 3 dedos)">⋯</button>
        <div class="visor crd-visor" id="visor" aria-label="Tela remota interativa">${midiaInicial}</div>
        <nav class="crd-dock-mob" id="crd-dock-mob" aria-label="Controles rápidos com uma mão">
          ${Array.from({ length: Math.min(numMons, 3) }, (_, i) => {
            const n = i + 1;
            return `<button type="button" class="crd-mob-btn ${telaMonitor === n ? 'ativo' : ''}" data-monitor="${n}" data-dica="Monitor ${n}" aria-label="Monitor ${n}">M${n}</button>`;
          }).join('')}
          <button type="button" class="crd-mob-btn ${telaMonitor === 0 ? 'ativo' : ''}" data-monitor="0" data-dica="Todos os ${numMons} Monitores" aria-label="Todos os monitores">Todos</button>
          <span class="crd-mob-sep" aria-hidden="true"></span>
          <button type="button" class="crd-mob-btn" data-a="crd-fit" data-dica="Ajustar zoom à tela" aria-label="Ajustar zoom à tela">1:1</button>
          <button type="button" class="crd-mob-btn" data-a="rtc-teclado" data-dica="Abrir teclado do PC" aria-label="Abrir teclado">${CRD_SVG.teclado}</button>
          <button type="button" class="crd-mob-btn ${modo === 'trackpad' ? 'ativo' : ''}" id="crd-mob-modo" data-a="crd-modo" data-dica="${modo === 'trackpad' ? 'Modo Trackpad ativo' : 'Modo Toque Direto ativo'}" aria-label="${modo === 'trackpad' ? 'Modo Trackpad ativo' : 'Modo Toque Direto ativo'}">${modo === 'trackpad' ? CRD_SVG.trackpad : CRD_SVG.toque}</button>
        </nav>
      </div>`;
    },
    montar() {
      if (!pcLigado()) return;
      const visor = $('#visor');
      if (!visor) return;

      // Fecha popovers ao tocar no visor
      visor.addEventListener('pointerdown', fecharPopoversCrd);
      visor.addEventListener('touchstart', fecharPopoversCrd, { passive: true });

      // Inicializa motor estilo Google Remote Desktop (carregando tela_webrtc.js sob demanda)
      const ativarMotorTela = () => {
        if (pagina !== 'tela') return;
        const vAtual = $('#visor');
        if (!vAtual) return;
        if (window.TelaWebRTC && window.TelaWebRTC.montarInteracaoVisor) {
          window.TelaWebRTC.montarInteracaoVisor(vAtual, cx, telaMonitor, (_st, info) => atualizarBotoesBarraCrd(info));
        }
        if (window.TelaWebRTC && cx && !cx.demo) {
          telaAuto = true;
          // Primeiro frame instantâneo (<1s) enquanto o handshake WebRTC negocia em paralelo
          if (!telaUltima && !telaBuscando) capturarTela();
          window.TelaWebRTC.conectar(cx, vAtual, {
            monitor: telaMonitor,
            perfil: window.TelaWebRTC.obterPerfil(),
            audio: window.TelaWebRTC.audioAtivo(),
            onEstado: (_st, info) => atualizarBotoesBarraCrd(info),
            onFallback() {
              if (!telaUltima) capturarTela();
            }
          });
        } else if (cx && cx.demo) {
          atualizarBotoesBarraCrd();
        } else if (!telaUltima) {
          capturarTela();
        }
      };
      if (window.TelaWebRTC) ativarMotorTela();
      else garantirTelaWebRTC().then(ativarMotorTela).catch(() => { if (!telaUltima && !(cx && cx.demo)) capturarTela(); });

      // Polling 4G/fallback só executa quando WebRTC NÃO está ativo
      repetir('tela', () => {
        if (window.TelaWebRTC && window.TelaWebRTC.ativo()) return;
        if (cx && cx.demo) return;
        if (telaAuto && !telaBuscando) capturarTela();
      }, 220);
    }
  };
  async function capturarTela() {
    telaBuscando = true;
    try {
      const larg = telaMonitor === 0 ? 2400 : (ehFormatoPC() ? 1600 : 1440);
      const qual = telaMonitor === 0 ? 72 : (ehFormatoPC() ? 76 : 74);
      telaUltima = await cx.pedir('tela', { monitor: telaMonitor, largura: larg, qualidade: qual }, { tempo: 10000 });
      const imgEl = $('#img-tela');
      const vRtc = document.querySelector('#rtc-video-tela');
      const rtcPintando = Boolean(vRtc && !vRtc.classList.contains('rtc-carregando') && vRtc.videoWidth > 0);
      if (imgEl && telaUltima && telaUltima.jpeg) {
        imgEl.src = `data:image/jpeg;base64,${telaUltima.jpeg}`;
        if (!rtcPintando) imgEl.style.display = 'block';
        document.querySelectorAll('#visor .carregando').forEach(el => el.remove());
      } else if (pagina === 'tela' && cx && cx.demo) {
        const palco = $('#crd-palco');
        if (palco) palco.innerHTML = telaDemo(telaMonitor);
      }
    }
    catch (e) { telaAuto = false; erro(e); } finally { telaBuscando = false; }
  }
  function telaDemo(mon) {
    const m = mon != null ? Number(mon) : telaMonitor;
    if (m === 0) {
      // Panorama contínuo 3 monitores (4800x1080 -> 2400x540) idêntico ao setup real do vídeo
      return `<svg viewBox="0 0 2400 540" role="img" aria-label="Panorama dos 3 monitores">
        <rect width="2400" height="540" fill="#05070c"/>
        <!-- Monitor 3 (Esquerda): Painel AHM -->
        <g transform="translate(0,68)">
          <rect width="720" height="450" fill="#0f0b08" stroke="#1e293b" stroke-width="2"/>
          <rect x="0" y="0" width="130" height="450" fill="#16110d"/>
          <rect x="16" y="18" width="96" height="24" rx="6" fill="#f97316"/>
          <rect x="16" y="62" width="96" height="36" rx="8" fill="rgba(249,115,22,0.22)" stroke="#f97316" stroke-width="1"/>
          <rect x="16" y="110" width="96" height="36" rx="8" fill="rgba(255,255,255,0.05)"/>
          <rect x="16" y="158" width="96" height="36" rx="8" fill="rgba(255,255,255,0.05)"/>
          <rect x="148" y="20" width="340" height="190" rx="12" fill="#1b1510" stroke="rgba(249,115,22,0.3)"/>
          <rect x="164" y="42" width="180" height="14" rx="5" fill="#fb923c"/>
          <rect x="164" y="70" width="290" height="10" rx="4" fill="#64748b"/>
          <rect x="164" y="92" width="240" height="10" rx="4" fill="#475569"/>
          <rect x="164" y="138" width="140" height="36" rx="10" fill="#f97316"/>
          <rect x="504" y="20" width="198" height="390" rx="14" fill="#18120e" stroke="rgba(255,255,255,0.1)"/>
          <circle cx="603" cy="210" r="34" fill="#f97316" opacity="0.9"/>
          <text x="20" y="432" fill="#94a3b8" font-size="14" font-family="var(--fonte)">Monitor 3 · 1440×900</text>
        </g>
        <!-- Monitor 2 (Centro): Windows 11 + Espelhamento -->
        <g transform="translate(720,45)">
          <defs><linearGradient id="w11a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#071a3e"/><stop offset="50%" stop-color="#0d47a1"/><stop offset="100%" stop-color="#021024"/></linearGradient></defs>
          <rect width="720" height="450" fill="url(#w11a)" stroke="#1e293b" stroke-width="2"/>
          <ellipse cx="360" cy="230" rx="190" ry="125" fill="#2563eb" opacity="0.48"/>
          <ellipse cx="390" cy="210" rx="120" ry="85" fill="#38bdf8" opacity="0.38"/>
          <rect x="150" y="42" width="200" height="350" rx="14" fill="#0f172a" stroke="#475569" stroke-width="2"/>
          <rect x="166" y="66" width="168" height="290" rx="8" fill="#f8fafc"/>
          <rect x="180" y="88" width="140" height="16" rx="4" fill="#1e293b"/>
          <rect x="180" y="118" width="110" height="10" rx="4" fill="#94a3b8"/>
          <rect x="180" y="142" width="130" height="10" rx="4" fill="#94a3b8"/>
          <rect x="372" y="42" width="200" height="350" rx="14" fill="#0f172a" stroke="#475569" stroke-width="2"/>
          <rect x="388" y="66" width="168" height="290" rx="8" fill="#1e293b"/>
          <rect x="410" y="190" width="124" height="34" rx="8" fill="#f43f5e"/>
          <text x="16" y="432" fill="#cbd5e1" font-size="14" font-family="var(--fonte)">Monitor 2 · 1440×900</text>
        </g>
        <!-- Monitor 1 (Direita Principal): Windows 11 + Pastas -->
        <g transform="translate(1440,0)">
          <rect width="960" height="540" fill="url(#w11a)" stroke="#1e293b" stroke-width="2"/>
          <ellipse cx="520" cy="270" rx="260" ry="165" fill="#2563eb" opacity="0.52"/>
          <ellipse cx="560" cy="240" rx="165" ry="110" fill="#38bdf8" opacity="0.4"/>
          <g fill="#facc15">
            <rect x="36" y="34" width="54" height="40" rx="6"/><rect x="116" y="34" width="54" height="40" rx="6"/><rect x="196" y="34" width="54" height="40" rx="6"/>
            <rect x="36" y="116" width="54" height="40" rx="6"/><rect x="116" y="116" width="54" height="40" rx="6"/>
          </g>
          <g fill="#f8fafc" font-size="12" font-family="var(--fonte)">
            <text x="34" y="92">Projeto MOTO</text><text x="116" y="92">PROJETOS</text><text x="196" y="92">GERENCIADOR</text>
            <text x="36" y="174">TESTE TIKTOK</text><text x="116" y="174">PASTA DEZ</text>
          </g>
          <rect x="0" y="502" width="960" height="38" fill="rgba(15,23,42,0.78)"/>
          <rect x="430" y="511" width="20" height="20" rx="4" fill="#38bdf8"/><rect x="462" y="511" width="20" height="20" rx="4" fill="#f97316"/><rect x="494" y="511" width="20" height="20" rx="4" fill="#22c55e"/>
          <text x="18" y="486" fill="#cbd5e1" font-size="14" font-family="var(--fonte)">Monitor 1 (Principal) · 1920×1080</text>
        </g>
      </svg>`;
    }
    return `<svg viewBox="0 0 1280 720" role="img" aria-label="Monitor ${m} de exemplo"><rect width="1280" height="720" fill="#0e2a6b"/><rect x="0" y="672" width="1280" height="48" fill="rgba(255,255,255,.12)"/>
      <rect x="160" y="90" width="760" height="470" rx="14" fill="rgba(255,255,255,.92)"/><rect x="160" y="90" width="760" height="40" rx="14" fill="#fff"/>
      <text x="190" y="118" fill="#0f172a" font-size="18" font-weight="700" font-family="var(--fonte)">Monitor ${m} · Controle Remoto</text>
      <rect x="190" y="160" width="420" height="22" rx="8" fill="#0b1f4b" opacity=".8"/><rect x="190" y="200" width="680" height="12" rx="6" fill="#0b1f4b" opacity=".25"/><rect x="190" y="225" width="620" height="12" rx="6" fill="#0b1f4b" opacity=".25"/>
      <rect x="190" y="270" width="320" height="200" rx="12" fill="#0b1f4b" opacity=".15"/><rect x="540" y="270" width="330" height="200" rx="12" fill="#0b1f4b" opacity=".15"/>
      <rect x="980" y="120" width="230" height="160" rx="14" fill="rgba(255,255,255,.18)"/><circle cx="620" cy="696" r="14" fill="#fff" opacity=".8"/><circle cx="660" cy="696" r="14" fill="#fff" opacity=".5"/></svg>`;
  }

  PAG.assistente = {
    html() {
      const toggle = (ic, k, dicaT) => btn(ic, dicaT, prefs[k] ? 'ativo' : '', `data-pref="${k}"`);
      const estAtual = pensando ? (streamTexto ? 'falando' : 'pensando') : 'ocioso';
      const txtEstado = estAtual === 'pensando' ? 'Processando sinapses…' : estAtual === 'falando' ? 'NEXUS respondendo…' : 'Em espera · Neurônio ativo';
      const compacto = chat.length > 0 || pensando;
      const tamHud = compacto ? (window.innerWidth <= 560 ? 48 : 56) : (window.innerWidth <= 560 ? 104 : 132);
      const wakeLabel = nexusEscutaBusy ? 'Alternando…' : (nexusEscutaGlobal ? 'IAE NEXUS · Ativo fora do NOPC' : 'IAE NEXUS · Desligado');
      const wakeBtn = `<button type="button" class="nx-wake-btn ${nexusEscutaGlobal ? 'on' : ''}" data-a="nexus-escuta-toggle" ${nexusEscutaBusy ? 'disabled' : ''} data-dica="Ouvir 'IAE NEXUS' mesmo fora do programa NOPC (0 MB RAM quando desligado)">
            <span class="nx-wake-dot" aria-hidden="true"></span>
            <span class="nx-wake-txt">${wakeLabel}</span>
          </button>`;
      const orbBtn = `<button type="button" class="nx-chat-hero-btn" data-a="conversa" data-dica="Conversa por voz em tela cheia" aria-label="Iniciar conversa por voz com o NEXUS">
            ${htmlEsferaNexus(tamHud, estAtual)}
          </button>`;
      const eqPalco = `<span class="nx-eq azul${estAtual === 'ouvindo' || estAtual === 'falando' ? ' ativo' : ''}" id="nx-palco-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`;
      const statusLinha = `<div class="nx-hud-status-row"><div class="nx-hud-status" id="nx-hud-estado" data-est="${estAtual}">${esc(txtEstado)}</div>${eqPalco}</div>`;
      const hudInner = compacto
        ? `${orbBtn}<div class="nx-hud-info">${statusLinha}<span class="nx-hud-sub">Toque no neurônio para falar por voz</span></div>${wakeBtn}`
        : `${orbBtn}${statusLinha}${wakeBtn}`;
      return `<section class="cartao vidro chat-card-mob nx-assist-shell">
        <div class="nx-chat-topo">
          <button type="button" class="nx-chat-id" data-a="voz-premium" data-dica="Central NEXUS (Voz R$ 0, Face ID e Botões)" aria-label="Abrir Central NEXUS">
            <span class="col gpc-u-3bb8ae"><b class="gpc-u-adaa8d">NEXUS</b><span class="suave peq gpc-u-b65790">Núcleo Neural · Voz R$ 0</span></span>
          </button>
          <div class="u-f1"></div>
          ${btn(prefs.voz ? 'microfone' : 'microfone_off', prefs.voz ? 'Assistente de voz ativo' : 'Assistente de voz desativado', prefs.voz ? 'ativo' : '', 'data-pref="voz"')}
          ${toggle('ver_tela', 'verTela', prefs.verTela ? 'Visão da tela ativada' : 'Visão da tela desativada')}
          ${toggle('internet', 'internet', prefs.internet ? 'Internet ativada' : 'Internet desativada')}
          ${btn('lixeira', 'Apagar conversa', 'perigo', 'data-a="limpar-chat"')}
        </div>
        <div class="nx-hud-palco${compacto ? ' compacto' : ''}${estAtual !== 'ocioso' ? ' nx-palco-ativo' : ''}">
          ${hudInner}
        </div>
        <div class="chat" id="chat">${htmlMensagensChat()}</div>
        <form class="entrada" id="form-chat" autocomplete="off">
          ${prefs.voz ? btn('conversa', 'Conversa por voz com NEXUS', 'r g cheio', 'type="button" data-a="conversa"') : ''}
          <div class="campo"><input id="msg" placeholder="${pcLigado() ? 'Fale ou digite para o NEXUS…' : 'Diga ou digite: ligar máquina'}" aria-label="Mensagem" enterkeyhint="send"></div>
          ${prefs.voz ? btn('microfone', 'Ditar comando', 'r g', 'type="button" data-a="ditar"') : ''}${btn('enviar', 'Enviar', 'r g', 'type="submit"')}
        </form></section>`;
    },
    montar() {
      rolarChatFim();
      if (window.scrollY > 0) window.scrollTo(0, 0);
      const estIni = pensando ? (streamTexto ? 'falando' : 'pensando') : 'ocioso';
      garantirNexus().then(() => window.GPCNexus && window.GPCNexus.atualizarEstadoEsferas(estIni)).catch(() => { });
      carregarEscutaNexusGlobal(false);
      $('#form-chat').addEventListener('submit', async e => {
        e.preventDefault(); const t = $('#msg').value.trim(); if (!t) return;
        ultimaFoiVoz = false; $('#msg').value = '';
        if (pcLigado() && cx && !cx.demo && cx.online && Date.now() > nexusHelperOfflineAte && pareceAtalhoLocalNexus(t)) {
          try {
            await garantirNexus();
            const rn = await window.GPCNexus.executarComando(cx, t, { origem: 'painel_texto', delegarIa: false, tocarAudio: false }, apiNexus());
            if (rn && rn.erro && /indispon|timeout|fetch|conectar|network/i.test(String(rn.erro))) {
              nexusHelperOfflineAte = Date.now() + 60000;
            }
            if (rn && rn.ok !== false && !rn.erro && !rn.nao_local && (rn.fala || rn.acao_painel || rn.requer_confirmacao)) {
              chat.push({ papel: 'user', texto: t, ts: Date.now() });
              const respTxt = rn.fala || 'Pronto.';
              if (rn.mp3) Voz.guardarAudio(respTxt, rn.mp3);
              chat.push({ papel: 'assistant', texto: respTxt, ts: Date.now() });
              salvarChat(); if (!atualizarChatDOM(true)) render();
              if (prefs.voz && prefs.falarSempre) Voz.falar(respTxt);
              return;
            }
          } catch (_) { nexusHelperOfflineAte = Date.now() + 60000; }
        }
        if (Voz.interpretar(t) || !pcLigado()) { chat.push({ papel: 'user', texto: t, ts: Date.now() }); salvarChat(); if (!atualizarChatDOM(true)) render(); const r = await executarFrase(t); if (r) { chat.push({ papel: 'assistant', texto: r, ts: Date.now() }); salvarChat(); if (!atualizarChatDOM(true)) render(); } return; }
        perguntarIA(t, false);
      });
    }
  };

  /* ------------------------------------------------------------------ touchpad / mouse remoto */
  PAG.mouse = {
    html() {
      if (!pcLigado()) return offline();
      return `<section class="cartao vidro">
        <div class="mouse-cab">
          <div class="linha gpc-u-13888c">
            <span class="chip on">Conectado</span>
            <span class="suave peq">${esc((cx && cx.estado && cx.estado.ip) || 'Remoto')}</span>
          </div>
          <div class="mouse-cab-acoes">
            <button class="bt bt-icone-so cheio" data-ir="tela" type="button" title="Abrir Tela Remota" data-dica="Abrir Tela Remota" aria-label="Abrir Tela Remota">${I('tela')}</button>
            <button class="bt bt-icone-so" id="btn-visao" type="button" title="Gestos Espaciais (Webcam)" data-dica="Gestos Espaciais (Webcam)" aria-label="Gestos Espaciais">${I('camera')}</button>
            <label class="mouse-sens-box" for="mouse-sens" data-dica="Sensibilidade do cursor">
              ${I('mouse', 'p')}
              <select id="mouse-sens" aria-label="Sensibilidade do cursor">
                <option value="1">1x</option>
                <option value="1.5" selected>1.5x</option>
                <option value="2">2x</option>
                <option value="2.5">2.5x</option>
              </select>
            </label>
          </div>
        </div>
        <div class="trackpad-area" id="trackpad">
          <div class="trackpad-centro">
            ${I('mouse')}
            <span class="suave peq">1 dedo move · 2 dedos rolam</span>
          </div>
          <div id="trackpad-scroll-badge" class="trackpad-scroll-badge u-hide">
            <span class="gpc-u-cff2ec" id="trackpad-scroll-icone">↕</span>
            <span id="trackpad-scroll-txt">Rolando tela…</span>
          </div>
        </div>
        <div class="trackpad-botoes u-mb12">
          <button class="btn-mouse" id="btn-mouse-esq" type="button">Clique Esquerdo</button>
          <button class="btn-mouse" id="btn-mouse-dir" type="button">Clique Direito</button>
        </div>
        <div class="teclado-barra">
          <div class="teclado-linha-input">
            <div class="campo">
              ${I('teclado', 'p')}
              <input type="text" id="teclado-celular" placeholder="Digitar no PC ao vivo…" aria-label="Digitar no PC ao vivo" enterkeyhint="send" autocomplete="off">
            </div>
            <button class="bt cheio r" id="btn-teclado-enviar" type="button" data-dica="Enviar (Enter)" aria-label="Enviar">${I('enviar')}</button>
          </div>
          <div class="teclado-acoes-grid">
            <button class="bt" id="btn-teclado-enter" type="button" data-dica="Apertar Enter no PC">Enter ↵</button>
            <button class="bt" id="btn-teclado-backspace" type="button" data-dica="Apagar (Backspace)" aria-label="Apagar (Backspace)">${I('apagar')}</button>
            <button class="bt" data-mouse-atalho="ctrl+c" type="button" data-dica="Copiar (Ctrl+C)">Ctrl+C</button>
            <button class="bt" data-mouse-atalho="ctrl+v" type="button" data-dica="Colar (Ctrl+V)">Ctrl+V</button>
            <button class="bt" data-mouse-atalho="alt+tab" type="button" data-dica="Trocar janela (Alt+Tab)">Alt+Tab</button>
            <button class="bt" data-mouse-atalho="win+d" type="button" data-dica="Área de Trabalho (Win+D)">Win+D</button>
          </div>
        </div>
      </section>`;
    },
    montar() {
      if (!pcLigado()) return;
      const pad = $('#trackpad');
      if (!pad) return;

      const pointers = new Map();
      let ultimoX = 0, ultimoY = 0;
      let inicioX = 0, inicioY = 0;
      let inicioTempo = 0;
      let movendo = false;
      let ultimoCliqueTempo = 0;
      let acumuladoX = 0, acumuladoY = 0;
      let envioTimer = null;
      let sens = 1.5;

      // Gestos com 2 dedos: Rolagem Natural e Pinch-to-Zoom
      let modoGesto = 'nenhum'; // 'nenhum' | 'pendente' | 'scroll' | 'zoom'
      let inicioDistancia = 0;
      let ultimaDistancia = 0;
      let inicioCentroY = 0;
      let ultimoScrollY = 0;
      let acumuladoScroll = 0;
      let acumuladoZoom = 0;
      let gestoTimer = null;
      let ultimoVibracaoTempo = 0;

      const badge = $('#trackpad-scroll-badge');
      const badgeTxt = $('#trackpad-scroll-txt');
      const badgeIcone = $('#trackpad-scroll-icone');

      function atualizarBadge(ativo, tipo, valor) {
        if (!badge) return;
        if (!ativo) {
          badge.style.display = 'none';
          pad.classList.remove('rolando');
          return;
        }
        badge.style.display = 'flex';
        pad.classList.add('rolando');
        if (tipo === 'zoom') {
          if (valor > 0.5) {
            badgeIcone.textContent = '🔍+';
            badgeTxt.textContent = 'Zoom In (+)';
          } else if (valor < -0.5) {
            badgeIcone.textContent = '🔍-';
            badgeTxt.textContent = 'Zoom Out (-)';
          } else {
            badgeIcone.textContent = '🔍';
            badgeTxt.textContent = 'Zoom';
          }
        } else if (tipo === 'scroll') {
          if (valor < -0.5) {
            badgeIcone.textContent = '↓';
            badgeTxt.textContent = 'Rolando para baixo';
          } else if (valor > 0.5) {
            badgeIcone.textContent = '↑';
            badgeTxt.textContent = 'Rolando para cima';
          } else {
            badgeIcone.textContent = '↕';
            badgeTxt.textContent = 'Rolando tela';
          }
        }
      }

      const selSens = $('#mouse-sens');
      if (selSens) {
        selSens.addEventListener('change', () => { sens = parseFloat(selSens.value) || 1.5; });
      }

      function enviarMouse(tipo, dx, dy, wheel) {
        if (!cx || cx.demo) return;
        cx.pedir('mouse', { tipo, dx: Math.round(dx || 0), dy: Math.round(dy || 0), wheel: wheel || 0 }).catch(() => {});
      }

      function flushMovimento() {
        if (acumuladoX !== 0 || acumuladoY !== 0) {
          enviarMouse('mover', acumuladoX, acumuladoY);
          acumuladoX = 0;
          acumuladoY = 0;
        }
      }

      pad.addEventListener('pointerdown', e => {
        try { pad.setPointerCapture(e.pointerId); } catch (_) {}
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (pointers.size === 1) {
          ultimoX = e.clientX;
          ultimoY = e.clientY;
          inicioX = e.clientX;
          inicioY = e.clientY;
          inicioTempo = Date.now();
          movendo = false;
          modoGesto = 'nenhum';
        } else if (pointers.size >= 2) {
          // Segundo dedo na tela: ativa modo gesto 2 dedos (scroll ou zoom)
          movendo = true;
          acumuladoX = 0;
          acumuladoY = 0;
          acumuladoScroll = 0;
          acumuladoZoom = 0;
          modoGesto = 'pendente';

          const pts = Array.from(pointers.values());
          inicioDistancia = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          ultimaDistancia = inicioDistancia;
          inicioCentroY = (pts[0].y + pts[1].y) / 2;
          ultimoScrollY = inicioCentroY;

          if (navigator.vibrate) navigator.vibrate(12);
        }
      });

      pad.addEventListener('pointermove', e => {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        // Gestos com 2 dedos: Zoom ou Scroll
        if (pointers.size >= 2 && modoGesto !== 'nenhum') {
          const pts = Array.from(pointers.values());
          const distAtual = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const centroYAtual = (pts[0].y + pts[1].y) / 2;

          // Se ainda está pendente, determina se é Pinch (Zoom) ou Scroll
          if (modoGesto === 'pendente') {
            const diffDist = Math.abs(distAtual - inicioDistancia);
            const diffY = Math.abs(centroYAtual - inicioCentroY);

            // Afastar ou aproximar dedos na diagonal = Zoom
            if (diffDist > 16 && diffDist > diffY * 0.6) {
              modoGesto = 'zoom';
              atualizarBadge(true, 'zoom', distAtual - inicioDistancia);
            } else if (diffY > 12) {
              modoGesto = 'scroll';
              atualizarBadge(true, 'scroll', centroYAtual - inicioCentroY);
            }
          }

          if (modoGesto === 'zoom') {
            const deltaDist = distAtual - ultimaDistancia;
            ultimaDistancia = distAtual;

            // Afastar os dedos (deltaDist > 0) => Zoom In (+) (wheel positivo no Windows)
            // Aproximar os dedos (deltaDist < 0) => Zoom Out (-) (wheel negativo no Windows)
            acumuladoZoom += deltaDist * 2.8;
            atualizarBadge(true, 'zoom', deltaDist);

            if (!gestoTimer) {
              gestoTimer = setTimeout(() => {
                gestoTimer = null;
                if (Math.abs(acumuladoZoom) >= 1) {
                  const zoomToSend = Math.round(acumuladoZoom * 40);
                  enviarMouse('zoom', 0, 0, zoomToSend);
                  acumuladoZoom = 0;

                  const agora = Date.now();
                  if (agora - ultimoVibracaoTempo > 85) {
                    ultimoVibracaoTempo = agora;
                    if (navigator.vibrate) navigator.vibrate(10);
                  }
                }
              }, 20);
            }
            return;
          }

          if (modoGesto === 'scroll') {
            const dy = centroYAtual - ultimoScrollY;
            ultimoScrollY = centroYAtual;

            // Rolagem Natural (Padrão Mac / Trackpad):
            // Dedos para cima (dy < 0) => rola conteúdo para baixo (wheel negativo)
            // Dedos para baixo (dy > 0) => rola conteúdo para cima (wheel positivo)
            acumuladoScroll += dy * sens * 3.5;
            atualizarBadge(true, 'scroll', dy);

            if (!gestoTimer) {
              gestoTimer = setTimeout(() => {
                gestoTimer = null;
                if (Math.abs(acumuladoScroll) >= 1) {
                  const wheelToSend = Math.round(acumuladoScroll * 40);
                  enviarMouse('rolar', 0, 0, wheelToSend);
                  acumuladoScroll = 0;

                  const agora = Date.now();
                  if (agora - ultimoVibracaoTempo > 90) {
                    ultimoVibracaoTempo = agora;
                    if (navigator.vibrate) navigator.vibrate(10);
                  }
                }
              }, 16);
            }
            return;
          }
          return;
        }

        // Modo Movimento com 1 dedo
        if (pointers.size === 1 && modoGesto === 'nenhum') {
          if (!e.buttons && e.pointerType === 'mouse') return;
          const dx = (e.clientX - ultimoX) * sens;
          const dy = (e.clientY - ultimoY) * sens;
          ultimoX = e.clientX;
          ultimoY = e.clientY;

          const distTotal = Math.hypot(e.clientX - inicioX, e.clientY - inicioY);
          if (distTotal > 5) movendo = true;

          acumuladoX += dx;
          acumuladoY += dy;

          if (!envioTimer) {
            envioTimer = setTimeout(() => {
              envioTimer = null;
              flushMovimento();
            }, 16);
          }
        }
      });

      function finalizarPonteiro(e) {
        try { pad.releasePointerCapture(e.pointerId); } catch (_) {}
        pointers.delete(e.pointerId);

        if (modoGesto !== 'nenhum') {
          if (pointers.size < 2) {
            if (modoGesto === 'zoom' && Math.abs(acumuladoZoom) >= 1) {
              enviarMouse('zoom', 0, 0, Math.round(acumuladoZoom));
              acumuladoZoom = 0;
            } else if (modoGesto === 'scroll' && Math.abs(acumuladoScroll) >= 1) {
              enviarMouse('rolar', 0, 0, Math.round(acumuladoScroll));
              acumuladoScroll = 0;
            }
            modoGesto = 'nenhum';
            atualizarBadge(false);
            movendo = true;
          }
          return;
        }

        if (pointers.size === 0) {
          flushMovimento();

          const duracao = Date.now() - inicioTempo;
          const distTotal = Math.hypot(e.clientX - inicioX, e.clientY - inicioY);

          // Se foi um toque rápido sem arrastar, interpreta como clique
          if (!movendo && distTotal < 10 && duracao < 300) {
            const agora = Date.now();
            if (agora - ultimoCliqueTempo < 320) {
              // Toque duplo detectado
              enviarMouse('duplo_clique');
              if (navigator.vibrate) navigator.vibrate(25);
              ultimoCliqueTempo = 0;
            } else {
              ultimoCliqueTempo = agora;
              setTimeout(() => {
                if (ultimoCliqueTempo === agora) {
                  enviarMouse('clique_esquerdo');
                  if (navigator.vibrate) navigator.vibrate(15);
                }
              }, 260);
            }
          }
        }
      }

      pad.addEventListener('pointerup', finalizarPonteiro);
      pad.addEventListener('pointercancel', finalizarPonteiro);

      // Previne pull-to-refresh e gestos conflitantes do navegador em touchscreens
      pad.addEventListener('touchmove', e => {
        if (e.touches && e.touches.length >= 2) {
          e.preventDefault();
        }
      }, { passive: false });

      // Suporte a rolar com a rodinha do mouse no trackpad
      pad.addEventListener('wheel', e => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 120 : -120;
        enviarMouse('rolar', 0, 0, delta);
      }, { passive: false });

      // Botão Central Gestos Espaciais Tony Stark (MediaPipe 21 pontos via Frame Bus compartilhado)
      const btnVisao = $('#btn-visao');
      if (btnVisao) {
        const checarVisao = () => (cx && cx.pedirWebrtc ? cx.pedirWebrtc('gestos_status', {}, { tempo: 4000 }) : cx.pedir('visao_situacao'))
          .then(r => {
            const st = (r && r.status) || r || {};
            btnVisao.classList.toggle('ativo', !!st.ativo);
          }).catch(() => {});
        checarVisao();

        btnVisao.addEventListener('click', () => {
          folhaGestosStark(ativo => btnVisao.classList.toggle('ativo', !!ativo));
        });
      }

      // Botões físicos de clique
      const btnEsq = $('#btn-mouse-esq');
      const btnDir = $('#btn-mouse-dir');
      if (btnEsq) btnEsq.addEventListener('click', () => {
        enviarMouse('clique_esquerdo');
        if (navigator.vibrate) navigator.vibrate(15);
      });
      if (btnDir) btnDir.addEventListener('click', () => {
        enviarMouse('clique_direito');
        if (navigator.vibrate) navigator.vibrate([15, 30, 15]);
      });

      // Teclado remoto integrado com digitação instantânea ao vivo no PC
      const inputTeclado = $('#teclado-celular');
      const btnEnviarTexto = $('#btn-teclado-enviar');
      const btnEnter = $('#btn-teclado-enter');
      const btnBack = $('#btn-teclado-backspace');

      let ultimoTextoDigitado = '';

      if (inputTeclado) {
        inputTeclado.addEventListener('input', e => {
          if (e.isComposing) return;
          const novoTexto = inputTeclado.value;

          if (novoTexto.length > ultimoTextoDigitado.length) {
            let charInserido = '';
            if (novoTexto.startsWith(ultimoTextoDigitado)) {
              charInserido = novoTexto.slice(ultimoTextoDigitado.length);
            } else {
              charInserido = e.data || novoTexto.slice(-1);
            }
            if (charInserido && cx && !cx.demo) {
              cx.pedir('digitar', { texto: charInserido, enviar: false }).catch(() => {});
            }
          } else if (novoTexto.length < ultimoTextoDigitado.length) {
            const qtdApagada = ultimoTextoDigitado.length - novoTexto.length;
            for (let i = 0; i < qtdApagada; i++) {
              if (cx && !cx.demo) cx.pedir('teclas', { combinacao: 'backspace' }).catch(() => {});
            }
          }

          ultimoTextoDigitado = novoTexto;
        });

        inputTeclado.addEventListener('compositionend', e => {
          const comp = e.data || '';
          if (comp && cx && !cx.demo) {
            cx.pedir('digitar', { texto: comp, enviar: false }).catch(() => {});
          }
          ultimoTextoDigitado = inputTeclado.value;
        });

        inputTeclado.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (cx && !cx.demo) cx.pedir('teclas', { combinacao: 'enter' }).catch(() => {});
            inputTeclado.value = '';
            ultimoTextoDigitado = '';
            if (navigator.vibrate) navigator.vibrate(15);
          }
        });
      }

      if (btnEnviarTexto) {
        btnEnviarTexto.addEventListener('click', () => {
          if (cx && !cx.demo) cx.pedir('teclas', { combinacao: 'enter' }).catch(() => {});
          if (inputTeclado) { inputTeclado.value = ''; ultimoTextoDigitado = ''; }
          if (navigator.vibrate) navigator.vibrate(15);
        });
      }

      if (btnEnter) btnEnter.addEventListener('click', () => {
        if (cx && !cx.demo) cx.pedir('teclas', { combinacao: 'enter' }).catch(() => {});
        if (inputTeclado) { inputTeclado.value = ''; ultimoTextoDigitado = ''; }
        if (navigator.vibrate) navigator.vibrate(15);
      });

      if (btnBack) btnBack.addEventListener('click', () => {
        if (cx && !cx.demo) cx.pedir('teclas', { combinacao: 'backspace' }).catch(() => {});
        if (inputTeclado && inputTeclado.value.length > 0) {
          inputTeclado.value = inputTeclado.value.slice(0, -1);
          ultimoTextoDigitado = inputTeclado.value;
        }
        if (navigator.vibrate) navigator.vibrate(15);
      });

      document.querySelectorAll('#pagina [data-mouse-atalho]').forEach(btAtalho => {
        btAtalho.addEventListener('click', () => {
          const comb = btAtalho.dataset.mouseAtalho;
          if (comb && cx && !cx.demo) cx.pedir('teclas', { combinacao: comb }).catch(() => {});
          if (navigator.vibrate) navigator.vibrate(15);
        });
      });
    }
  };

  let minutosTimer = 30;
  let agModo = 'desligar';
  let agTipoTempo = 'timer';
  let agRepetir = 'unico';
  let agOrdem = 'desligar_ligar';
  let agOrdemManual = false;
  let agMinLigar = 60;
  let agHoraLigar = '07:30';
  let agHoraDesligar = '23:00';
  let agCarregando = false;
  let agCarregadoTs = 0;

  function _agProxTs(hhmm, repetir, aposSeg) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
    if (!m) return null;
    const h = +m[1], min = +m[2];
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    const baseMs = (aposSeg ? aposSeg * 1000 : Date.now());
    const ref = new Date(baseMs);
    const cand = new Date(baseMs);
    cand.setHours(h, min, 0, 0);
    if (cand.getTime() <= ref.getTime()) cand.setDate(cand.getDate() + 1);
    if (repetir === 'uteis') {
      while (cand.getDay() === 0 || cand.getDay() === 6) cand.setDate(cand.getDate() + 1);
    }
    return Math.floor(cand.getTime() / 1000);
  }

  function _agFmtHora(ts) {
    if (!ts) return '—';
    const d = new Date(ts * 1000);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function _agFmtFalta(ts) {
    if (!ts) return '';
    const diff = Math.max(0, Math.round(ts - Date.now() / 1000));
    if (diff < 60) return 'em < 1 min';
    if (diff < 3600) return `em ${Math.round(diff / 60)} min`;
    const h = Math.floor(diff / 3600), min = Math.round((diff % 3600) / 60);
    return min ? `em ${h}h ${min}min` : `em ${h}h`;
  }

  function _agRotuloRep(r) {
    return r === 'diario' ? 'Todos os dias' : r === 'uteis' ? 'Seg–Sex' : 'Uma vez';
  }

  function montarPayloadAgendamento() {
    const agora = Math.floor(Date.now() / 1000);
    const tzOff = -new Date().getTimezoneOffset();
    const ordemEfetiva = agModo === 'ciclo' ? (agOrdemManual ? agOrdem : (pcLigado() ? 'desligar_ligar' : 'ligar_desligar')) : 'ligar_desligar';
    const repEfetivo = agTipoTempo === 'horario' ? agRepetir : 'unico';
    const base = {
      id: `ag-${agora}-${Math.floor(Math.random() * 9000 + 1000)}`,
      modo: agModo,
      tipo_tempo: agTipoTempo,
      repetir: repEfetivo,
      ordem: ordemEfetiva,
      tz_offset_min: tzOff,
      ativo: true,
      criado_em: agora,
      origem: 'painel'
    };
    if (agModo === 'desligar') {
      if (agTipoTempo === 'timer') {
        base.minutos_desligar = minutosTimer;
        base.desligar_em = agora + minutosTimer * 60;
        base.hora_desligar = _agFmtHora(base.desligar_em);
      } else {
        base.hora_desligar = agHoraDesligar;
        base.desligar_em = _agProxTs(agHoraDesligar, repEfetivo, agora);
      }
    } else if (agModo === 'ligar') {
      if (agTipoTempo === 'timer') {
        base.minutos_ligar = agMinLigar;
        base.ligar_em = agora + agMinLigar * 60;
        base.hora_ligar = _agFmtHora(base.ligar_em);
      } else {
        base.hora_ligar = agHoraLigar;
        base.ligar_em = _agProxTs(agHoraLigar, repEfetivo, agora);
      }
    } else {
      if (ordemEfetiva === 'ligar_desligar') {
        if (agTipoTempo === 'timer') {
          base.minutos_ligar = agMinLigar;
          base.minutos_desligar = minutosTimer;
          base.ligar_em = agora + agMinLigar * 60;
          base.desligar_em = base.ligar_em + minutosTimer * 60;
          base.hora_ligar = _agFmtHora(base.ligar_em);
          base.hora_desligar = _agFmtHora(base.desligar_em);
        } else {
          base.hora_ligar = agHoraLigar;
          base.hora_desligar = agHoraDesligar;
          base.ligar_em = _agProxTs(agHoraLigar, repEfetivo, agora);
          base.desligar_em = base.ligar_em ? _agProxTs(agHoraDesligar, repEfetivo, base.ligar_em + 60) : null;
        }
      } else {
        if (agTipoTempo === 'timer') {
          base.minutos_desligar = minutosTimer;
          base.minutos_ligar = agMinLigar;
          base.desligar_em = agora + minutosTimer * 60;
          base.ligar_em = base.desligar_em + agMinLigar * 60;
          base.hora_desligar = _agFmtHora(base.desligar_em);
          base.hora_ligar = _agFmtHora(base.ligar_em);
        } else {
          base.hora_desligar = agHoraDesligar;
          base.hora_ligar = agHoraLigar;
          base.desligar_em = _agProxTs(agHoraDesligar, repEfetivo, agora);
          base.ligar_em = base.desligar_em ? _agProxTs(agHoraLigar, repEfetivo, base.desligar_em + 120) : null;
        }
      }
    }
    return base;
  }

  function resumoTextoAgendamento(ag) {
    if (!ag) return 'Defina um horário válido';
    const rep = ag.repetir && ag.repetir !== 'unico' ? ` · ${_agRotuloRep(ag.repetir)}` : '';
    if (ag.modo === 'desligar') {
      return `Desliga às ${ag.hora_desligar || _agFmtHora(ag.desligar_em)} (${_agFmtFalta(ag.desligar_em)})${rep}`;
    }
    if (ag.modo === 'ligar') {
      return `Liga às ${ag.hora_ligar || _agFmtHora(ag.ligar_em)} (${_agFmtFalta(ag.ligar_em)})${rep}`;
    }
    if (ag.ordem === 'desligar_ligar') {
      return `Desliga às ${ag.hora_desligar || _agFmtHora(ag.desligar_em)} → Liga às ${ag.hora_ligar || _agFmtHora(ag.ligar_em)}${rep}`;
    }
    return `Liga às ${ag.hora_ligar || _agFmtHora(ag.ligar_em)} → Desliga às ${ag.hora_desligar || _agFmtHora(ag.desligar_em)}${rep}`;
  }

  function atualizarPreviaAgendamentoDom() {
    const p = $('#ag-previa-txt');
    if (p) p.textContent = resumoTextoAgendamento(montarPayloadAgendamento());
  }

  function atualizarContadoresAgendamento() {
    document.querySelectorAll('[data-ag-ts]').forEach(el => {
      const ts = Number(el.dataset.agTs || 0);
      if (ts) el.textContent = _agFmtFalta(ts);
    });
  }

  async function carregarAgendamentos(silencioso) {
    if (!cx || !pcLigado() || agCarregando) return;
    if (silencioso && (Date.now() - agCarregadoTs < 15000)) return;
    agCarregando = true;
    try {
      const r = await cx.pedir('agendamento_listar');
      agCarregadoTs = Date.now();
      if (r && Array.isArray(r.agendamentos)) {
        const mudou = JSON.stringify(cx.agendamentos || []) !== JSON.stringify(r.agendamentos);
        cx.agendamentos = r.agendamentos;
        if (r.rev) cx.agendamentosRev = r.rev;
        if (mudou && pagina === 'controle') render();
      }
    } catch (e) {
      if (!silencioso) erro(e);
    } finally {
      agCarregando = false;
    }
  }

  async function salvarAgendamentoEnergia() {
    if (!cx) return;
    const on = pcLigado();
    const bridgeOn = espOnline();
    if (agModo === 'desligar' && !on && !bridgeOn) {
      aviso('alerta', 'Ligue o PC ou a Ponte Android para agendar');
      return;
    }
    if (agModo !== 'desligar' && !bridgeOn && !cx.demo) {
      aviso('alerta', 'Ponte Android offline — ligue ao menos 1 celular da ponte para agendar WoL');
      return;
    }
    const ag = montarPayloadAgendamento();
    if ((ag.modo !== 'ligar' && !ag.desligar_em) || (ag.modo !== 'desligar' && !ag.ligar_em)) {
      aviso('alerta', 'Informe um horário válido (HH:MM)');
      return;
    }
    const tit = ag.modo === 'ligar' ? 'Agendar ligação do PC?' : ag.modo === 'desligar' ? 'Agendar desligamento?' : 'Agendar ciclo de energia?';
    if (!await confirmar('agendar', tit, resumoTextoAgendamento(ag))) return;
    try {
      if (on) {
        const res = await cx.pedir('agendamento_salvar', ag);
        if (res && res.erro) throw new Error(res.erro);
        if (res && Array.isArray(res.agendamentos)) cx.agendamentos = res.agendamentos;
      } else {
        const rev = Date.now();
        await cx.comandoEsp('agendar_energia', { agendamento: ag, rev });
        cx.agendamentos = (cx.agendamentos || []).filter(x => x.id !== ag.id).concat([ag]).slice(-10);
        cx.agendamentosRev = rev;
      }
      aviso('agendar', resumoTextoAgendamento(ag));
      falarSe(resumoTextoAgendamento(ag));
      render();
    } catch (e) { erro(e); }
  }

  async function cancelarAgendamentoEnergia(alvoId) {
    if (!cx) return;
    const todos = !alvoId || alvoId === 'todos';
    if (todos && !await confirmar('cancelar', 'Cancelar todos os agendamentos?', 'Remove todos os timers de ligar e desligar ativos no PC e na Ponte.')) return;
    try {
      if (pcLigado()) {
        const res = await cx.pedir('agendamento_cancelar', { id: alvoId || 'todos' });
        if (res && Array.isArray(res.agendamentos)) cx.agendamentos = res.agendamentos;
      } else if (espOnline() || cx.demo) {
        const rev = Date.now();
        await cx.comandoEsp('cancelar_agendamento', { alvo_id: alvoId || 'todos', rev });
        cx.agendamentos = todos ? [] : (cx.agendamentos || []).filter(x => x.id !== alvoId);
        cx.agendamentosRev = rev;
      } else {
        throw new Error('PC e Ponte Android offline');
      }
      aviso('cancelar', todos ? 'Agendamentos cancelados' : 'Agendamento removido');
      render();
    } catch (e) { erro(e); }
  }

  function htmlCardAgendamento(on, bridgeOn) {
    const lista = (cx && Array.isArray(cx.agendamentos)) ? cx.agendamentos : [];
    const ordemEf = agOrdemManual ? agOrdem : (on ? 'desligar_ligar' : 'ligar_desligar');
    const podeAgendar = agModo === 'desligar' ? (on || bridgeOn) : (bridgeOn || (cx && cx.demo));
    const podeCancelar = lista.length > 0 || on;
    const previa = resumoTextoAgendamento(montarPayloadAgendamento());
    const avisoPonte = (agModo !== 'desligar' && !bridgeOn && !(cx && cx.demo))
      ? `<div class="ag-previa"><span>Ponte Android offline — precisa de 1 celular online para acordar o PC.</span></div>` : '';

    let campos = '';
    if (agTipoTempo === 'timer') {
      if (agModo === 'desligar') {
        campos = `<div class="ag-campo-box">
          <div class="ag-slider-row">
            <label for="timer">Desligar em</label>
            <input type="range" id="timer" min="5" max="480" step="5" value="${minutosTimer}" aria-label="Minutos para desligar">
            <b class="ag-slider-val" id="timer-txt">${duracao(minutosTimer * 60)}</b>
          </div>
        </div>`;
      } else if (agModo === 'ligar') {
        campos = `<div class="ag-campo-box">
          <div class="ag-slider-row">
            <label for="timer-ligar">Ligar em</label>
            <input type="range" id="timer-ligar" min="5" max="720" step="5" value="${agMinLigar}" aria-label="Minutos para ligar">
            <b class="ag-slider-val" id="timer-ligar-txt">${duracao(agMinLigar * 60)}</b>
          </div>
        </div>`;
      } else {
        const lbl1 = ordemEf === 'ligar_desligar' ? 'Ligar em' : 'Desligar em';
        const lbl2 = ordemEf === 'ligar_desligar' ? 'Desligar após' : 'Religar após';
        campos = `<div class="ag-seg ag-seg-2">
          <button type="button" class="ag-tab ${ordemEf === 'ligar_desligar' ? 'ativo' : ''}" data-ag-ordem="ligar_desligar">Ligar → Desligar</button>
          <button type="button" class="ag-tab ${ordemEf === 'desligar_ligar' ? 'ativo' : ''}" data-ag-ordem="desligar_ligar">Desligar → Ligar</button>
        </div>
        <div class="ag-campo-box">
          ${ordemEf === 'ligar_desligar'
            ? `<div class="ag-slider-row"><label for="timer-ligar">${lbl1}</label><input type="range" id="timer-ligar" min="5" max="720" step="5" value="${agMinLigar}" aria-label="Minutos para ligar"><b class="ag-slider-val" id="timer-ligar-txt">${duracao(agMinLigar * 60)}</b></div>
               <div class="ag-slider-row"><label for="timer">${lbl2}</label><input type="range" id="timer" min="5" max="480" step="5" value="${minutosTimer}" aria-label="Minutos ligado até desligar"><b class="ag-slider-val" id="timer-txt">${duracao(minutosTimer * 60)}</b></div>`
            : `<div class="ag-slider-row"><label for="timer">${lbl1}</label><input type="range" id="timer" min="5" max="480" step="5" value="${minutosTimer}" aria-label="Minutos para desligar"><b class="ag-slider-val" id="timer-txt">${duracao(minutosTimer * 60)}</b></div>
               <div class="ag-slider-row"><label for="timer-ligar">${lbl2}</label><input type="range" id="timer-ligar" min="5" max="720" step="5" value="${agMinLigar}" aria-label="Minutos desligado até religar"><b class="ag-slider-val" id="timer-ligar-txt">${duracao(agMinLigar * 60)}</b></div>`}
        </div>`;
      }
    } else {
      const ordemSeg = agModo === 'ciclo' ? `<div class="ag-seg ag-seg-2">
        <button type="button" class="ag-tab ${ordemEf === 'ligar_desligar' ? 'ativo' : ''}" data-ag-ordem="ligar_desligar">Ligar → Desligar</button>
        <button type="button" class="ag-tab ${ordemEf === 'desligar_ligar' ? 'ativo' : ''}" data-ag-ordem="desligar_ligar">Desligar → Ligar</button>
      </div>` : '';
      const fLig = `<label class="ag-hora-campo"><span>Horário de ligar</span><input type="time" class="ag-time-input" id="ag-hora-ligar" value="${esc(agHoraLigar)}"></label>`;
      const fDes = `<label class="ag-hora-campo"><span>Horário de desligar</span><input type="time" class="ag-time-input" id="ag-hora-desligar" value="${esc(agHoraDesligar)}"></label>`;
      const gridCampos = agModo === 'desligar' ? `<div class="ag-horas-grid unico">${fDes}</div>`
        : agModo === 'ligar' ? `<div class="ag-horas-grid unico">${fLig}</div>`
        : `<div class="ag-horas-grid">${ordemEf === 'desligar_ligar' ? fDes + fLig : fLig + fDes}</div>`;
      campos = `${ordemSeg}<div class="ag-campo-box">
        ${gridCampos}
        <div class="ag-seg">
          <button type="button" class="ag-tab ${agRepetir === 'unico' ? 'ativo' : ''}" data-ag-rep="unico">Uma vez</button>
          <button type="button" class="ag-tab ${agRepetir === 'diario' ? 'ativo' : ''}" data-ag-rep="diario">Todo dia</button>
          <button type="button" class="ag-tab ${agRepetir === 'uteis' ? 'ativo' : ''}" data-ag-rep="uteis">Seg–Sex</button>
        </div>
      </div>`;
    }

    const htmlLista = lista.length ? `<div class="ag-lista">
      <span class="ag-lista-tit">Ativos (${lista.length})</span>
      ${lista.map(it => {
        const badgeModo = it.modo === 'ligar' ? 'Ligar' : it.modo === 'desligar' ? 'Desligar' : 'Ciclo';
        const proxTs = it.modo === 'ligar' ? it.ligar_em : it.modo === 'desligar' ? it.desligar_em : (it.ordem === 'desligar_ligar' ? (it.desligar_em || it.ligar_em) : (it.ligar_em || it.desligar_em));
        const desc = it.modo === 'ligar'
          ? `Ligar às ${esc(it.hora_ligar || _agFmtHora(it.ligar_em))}`
          : it.modo === 'desligar'
          ? `Desligar às ${esc(it.hora_desligar || _agFmtHora(it.desligar_em))}`
          : (it.ordem === 'desligar_ligar'
            ? `Desliga ${esc(it.hora_desligar || _agFmtHora(it.desligar_em))} → Liga ${esc(it.hora_ligar || _agFmtHora(it.ligar_em))}`
            : `Liga ${esc(it.hora_ligar || _agFmtHora(it.ligar_em))} → Desliga ${esc(it.hora_desligar || _agFmtHora(it.desligar_em))}`);
        return `<div class="ag-item">
          <div class="ag-item-info">
            <div class="ag-item-top"><span class="ag-badge ${it.modo !== 'desligar' ? 'dest' : ''}">${badgeModo}</span><span>${desc}</span></div>
            <div class="ag-item-sub"><span data-ag-ts="${proxTs || 0}">${_agFmtFalta(proxTs)}</span> · ${_agRotuloRep(it.repetir)}</div>
          </div>
          <button type="button" class="ag-item-del" data-ag-del="${esc(it.id)}" aria-label="Cancelar agendamento">${I('cancelar', 'p')}</button>
        </div>`;
      }).join('')}
    </div>` : '';

    return `<section class="cartao vidro c6">${cab('agendar', 'Agendamento de Energia', lista.length ? `<span class="chip">${lista.length} ativo${lista.length > 1 ? 's' : ''}</span>` : '')}
      <div class="ag-box">
        <div class="ag-seg ag-seg-modo">
          <button type="button" class="ag-tab ${agModo === 'desligar' ? 'ativo' : ''}" data-ag-modo="desligar">Desligar</button>
          <button type="button" class="ag-tab ${agModo === 'ligar' ? 'ativo' : ''}" data-ag-modo="ligar">Ligar</button>
          <button type="button" class="ag-tab ${agModo === 'ciclo' ? 'ativo' : ''}" data-ag-modo="ciclo">Ligar e Desligar</button>
        </div>
        <div class="ag-seg ag-seg-2">
          <button type="button" class="ag-tab ${agTipoTempo === 'timer' ? 'ativo' : ''}" data-ag-tipo="timer">Daqui a…</button>
          <button type="button" class="ag-tab ${agTipoTempo === 'horario' ? 'ativo' : ''}" data-ag-tipo="horario">Horário exato</button>
        </div>
        ${campos}
        <div class="ag-previa"><strong id="ag-previa-txt">${esc(previa)}</strong></div>
        ${avisoPonte}
        <div class="linha gpc-u-c7d38b">${btnRow('cancelar', 'Cancelar', 'Cancelar agendamentos', '', 'data-a="ag-cancelar-todos"' + (podeCancelar ? '' : ' disabled'))}${btnRow('agendar', 'Agendar', 'Salvar agendamento', 'cheio', 'data-a="agendar"' + (podeAgendar ? '' : ' disabled'))}</div>
        ${htmlLista}
      </div>
    </section>`;
  }

  PAG.controle = {
    html() {
      const on = pcLigado();
      const esp = cx && cx.esp;
      const ROT_CTRL = { desligar: 'Desligar', reiniciar: 'Reiniciar', hibernar: 'Hibernar', suspender: 'Suspender', bloquear: 'Bloquear' };
      return `<div class="grade">
        <section class="cartao vidro c6">${cab('energia', 'Energia')}
          <div class="grupo-bt">${['desligar', 'reiniciar', 'hibernar', 'suspender', 'bloquear'].map(m => btnLbl(m, ROT_CTRL[m], nomeIcone(m), m === 'desligar' ? 'perigo' : '', `data-energia="${m}"` + (on ? '' : ' disabled'))).join('')}</div></section>
        <section class="cartao vidro c6">${cab('ponte', 'Ligar à distância', `<span class="chip" data-live="ctrl-esp-chip">${espOnline() ? 'online' : 'offline'}${esp && esp.led != null ? ' · LED ' + (esp.led ? 'aceso' : 'apagado') : ''}</span>`)}
          <div class="grupo-bt gpc-u-ac4df0">${btnLbl('ligar', 'Ligar PC', 'Ligar à distância', 'cheio', 'data-a="ligar"' + (on ? ' disabled' : ''))}${btnLbl('pulso', 'Botão', 'Apertar botão', '', 'data-esp="pulso"')}${btnLbl('wol', 'Wake-on-LAN', 'Enviar Wake-on-LAN', '', 'data-esp="wol"')}${btnLbl('forcar', 'Forçar', 'Forçar desligamento', 'perigo', 'data-esp="forcar"')}</div></section>
        ${htmlCardAgendamento(on, espOnline())}
        <section class="cartao vidro c6">${cab('play', 'Mídia')}
          <div class="grupo-bt gpc-u-2b336c">
            ${btnLbl('anterior', 'Anterior', 'Anterior', '', 'data-midia="anterior"' + (on ? '' : ' disabled'))}
            ${btnLbl(midiaTocando ? 'pause' : 'play', midiaTocando ? 'Pausar' : 'Tocar', 'Tocar ou Pausar', 'destaque', 'data-midia="play"' + (on ? '' : ' disabled'))}
            ${btnLbl('proxima', 'Próxima', 'Próxima', '', 'data-midia="proxima"' + (on ? '' : ' disabled'))}
            ${btnLbl('vol_menos', 'Vol −', 'Diminuir volume', '', 'data-midia="vol_menos"' + (on ? '' : ' disabled'))}
            ${btnLbl('mudo', 'Mudo', 'Silenciar', '', 'data-midia="mudo"' + (on ? '' : ' disabled'))}
            ${btnLbl('vol_mais', 'Vol +', 'Aumentar volume', '', 'data-midia="vol_mais"' + (on ? '' : ' disabled'))}
          </div></section>
        <section class="cartao vidro c12">${cab('site', 'Abrir site no PC')}
          <form class="linha" id="form-site"><div class="campo u-f1">${I('site', 'p')}<input id="site" type="url" inputmode="url" placeholder="youtube.com" aria-label="Endereço"></div>${btn('abrir', 'Abrir no PC', '', 'type="submit"' + (on ? '' : ' disabled'))}</form></section>
        <section class="cartao vidro c12">${cab('hardware', 'Chrome Remote Desktop', `<span class="chip">60 FPS</span>`)}
          <div class="linha gpc-u-813db3">
            <div class="linha u-g8">
              ${btn('hardware', 'Abrir Remote Desktop', '', 'data-a="abrir-google-remote"' + (on ? '' : ' disabled'))}
              ${btn('recarregar', 'Reiniciar Serviço Google', '', 'data-a="reiniciar-google-remote"' + (on ? '' : ' disabled'))}
            </div>
          </div></section>
        <section class="cartao vidro c6">${cab('janela', 'Janelas abertas', btn('recarregar', 'Atualizar lista', 'p r', 'data-a="janelas"' + (on ? '' : ' disabled')))}
          <div class="lista">${!on ? vazio('janela', 'Ligue o PC') : !janelasPC ? carregando() : janelasPC.erro ? vazio('erro', janelasPC.erro) : (janelasPC.janelas || []).map((j, i) => `<div class="item"><div class="ico">${I('janela')}</div>
            <div class="meio"><b>${esc(j.titulo)}</b><span>${esc(j.programa || '')}${j.minimizada ? ' · minimizada' : ''}${j.titulo === janelasPC.ativa ? ' · na frente' : ''}</span></div>
            ${btn('abrir', 'Trazer para frente', 'p r', `data-jan="focar" data-jan-i="${i}"`)}${btn('minimizar', 'Minimizar', 'p r', `data-jan="minimizar" data-jan-i="${i}"`)}${btn('fechar_janela', 'Fechar', 'p r perigo', `data-jan="fechar" data-jan-i="${i}"`)}</div>`).join('') || vazio('janela', 'Nenhuma janela aberta')}</div></section>
        <section class="cartao vidro c6">${cab('teclado', 'Escrever no PC')}
          <div class="col">
          <textarea class="campo" id="digitar-txt" rows="3" placeholder="Texto para escrever no PC" aria-label="Texto para escrever no PC"></textarea>
          <div class="linha gpc-u-4578ea">${btnRow('teclado', 'Escrever', 'Escrever no PC', '', 'data-a="digitar"' + (on ? '' : ' disabled'))}${btnRow('enviar', 'Enviar', 'Escrever e enviar (Enter)', 'cheio', 'data-a="digitar-enviar"' + (on ? '' : ' disabled'))}</div></div></section>
        ${htmlCardBrilhoVolume(true)}
      </div>`;
    },
    montar() {
      if (pcLigado()) {
        montarControlesHardwareEventos();
        carregarHardwareControles(false);
        carregarAgendamentos(true);
      }
      const r = $('#timer');
      if (r) r.addEventListener('input', () => { minutosTimer = +r.value; const t = $('#timer-txt'); if (t) t.textContent = duracao(minutosTimer * 60); atualizarPreviaAgendamentoDom(); });
      const rl = $('#timer-ligar');
      if (rl) rl.addEventListener('input', () => { agMinLigar = +rl.value; const t = $('#timer-ligar-txt'); if (t) t.textContent = duracao(agMinLigar * 60); atualizarPreviaAgendamentoDom(); });
      const hl = $('#ag-hora-ligar');
      if (hl) hl.addEventListener('input', () => { agHoraLigar = hl.value || '07:30'; atualizarPreviaAgendamentoDom(); });
      const hd = $('#ag-hora-desligar');
      if (hd) hd.addEventListener('input', () => { agHoraDesligar = hd.value || '23:00'; atualizarPreviaAgendamentoDom(); });
      document.querySelectorAll('[data-ag-modo]').forEach(b => b.addEventListener('click', () => { agModo = b.dataset.agModo; render(); }));
      document.querySelectorAll('[data-ag-tipo]').forEach(b => b.addEventListener('click', () => { agTipoTempo = b.dataset.agTipo; render(); }));
      document.querySelectorAll('[data-ag-ordem]').forEach(b => b.addEventListener('click', () => { agOrdem = b.dataset.agOrdem; agOrdemManual = true; render(); }));
      document.querySelectorAll('[data-ag-rep]').forEach(b => b.addEventListener('click', () => { agRepetir = b.dataset.agRep; render(); }));
      document.querySelectorAll('[data-ag-del]').forEach(b => b.addEventListener('click', () => cancelarAgendamentoEnergia(b.dataset.agDel)));
      repetir('ag-relogio', atualizarContadoresAgendamento, 15000);
      if (pcLigado() && !janelasPC && !janelasBuscando) carregarJanelas();
      $('#form-site').addEventListener('submit', async e => {
        e.preventDefault(); const u = $('#site').value.trim(); if (!u) return;
        try { await cx.pedir('abrir_url', { url: u }); aviso('ok', 'Aberto no PC'); $('#site').value = ''; } catch (err) { erro(err); }
      });
    }
  };

  /* Executa chamada protegida contra rejeição de ação desconhecida de agente antigo */
  async function pedirHardware(acao, args, opcoes) {
    if (!cx) return null;
    return new Promise((resolve, reject) => {
      let resolvido = false;
      let timerEspera = null;

      // Listener temporário de mensagens para capturar se a resposta de sucesso vier após o erro
      const handlerOrig = cx.esperando.get;
      
      cx.pedir(acao, args, opcoes).then(res => {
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
    if (!cx || !pcLigado() || hardwareControlesBuscando) return;
    if (!forcar && hardwareControlesTs && (Date.now() - hardwareControlesTs < 25000)) {
      atualizarSlidersHardwareDOM();
      return;
    }
    hardwareControlesBuscando = true;
    try {
      if (cx.demo) {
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
          cx.pedir('obter_brilho').catch(() => null),
          cx.pedir('obter_audio').catch(() => null)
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
            const res = (cx && !cx.demo) ? await pedirHardware('definir_brilho', job.payload) : { ok: true, verificado: true, brilho: job.payload.nivel };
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
    if (!cx || !pcLigado()) return erro('O PC precisa estar ligado para usar os Gestos Espaciais.');
    const pedirG = (acao, args, tempo = 8000) => cx.pedirWebrtc ? cx.pedirWebrtc(acao, args || {}, { tempo }) : cx.pedir(acao, args || {});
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
              <div class="linha sep peq"><span>Velocidade do cursor no ar</span><b id="gst-val-air-sens">${Number(cfg.air_mouse_sensibilidade || 1).toFixed(1).replace('.', ',')}×</b></div>
              <input type="range" id="gst-sl-air-sens" min="0.65" max="1.45" step="0.05" value="${Number(cfg.air_mouse_sensibilidade || 1)}" aria-label="Velocidade do cursor no ar">
            </div>
            <div class="col u-g4">
              <div class="linha sep peq"><span>Estabilidade do cursor</span><b id="gst-val-air-smooth">${Math.round(Number(cfg.air_mouse_suavidade ?? 0.72) * 100)}%</b></div>
              <input type="range" id="gst-sl-air-smooth" min="0.2" max="0.95" step="0.05" value="${Number(cfg.air_mouse_suavidade ?? 0.72)}" aria-label="Estabilidade do cursor">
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
        if (lbl) lbl.textContent = `${v.toFixed(1).replace('.', ',')}×`;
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
          if (cx && !cx.demo) await pedirHardware('definir_volume', { nivel: volumeMasterAtual });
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
          if (cx && !cx.demo) await pedirHardware('definir_volume', { mudo: masterMudo });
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
          if (cx && !cx.demo) await pedirHardware('definir_volume_app', { nome, nivel: +slider.value, pid: +pid });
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
          if (cx && !cx.demo) await cx.pedir('definir_volume_app', { nome, mudo: novoMudo, pid });
          aviso('mudo', `${nome}: ${novoMudo ? 'Mudo' : 'Som ativo'}`);
        } catch (e) { erro(e); }
      });
    });
  }

  let janelasPC = null, janelasBuscando = false;
  function carregarJanelas() {
    if (!cx || janelasBuscando) return;
    if (cx.demo) { janelasPC = { janelas: [{ titulo: 'WhatsApp', programa: 'WhatsApp.exe' }, { titulo: 'YouTube - Google Chrome', programa: 'chrome.exe' }, { titulo: 'Spotify Premium', programa: 'Spotify.exe', minimizada: true }], ativa: 'YouTube - Google Chrome' }; setTimeout(() => pagina === 'controle' && render(), 0); return; }
    janelasBuscando = true;
    cx.pedir('janelas').then(r => { janelasPC = r; }).catch(e => { janelasPC = { erro: e.message }; }).finally(() => { janelasBuscando = false; if (pagina === 'controle') render(); });
  }
  async function digitarNoPC(enviar) {
    const t = $('#digitar-txt'), texto = t && t.value; if (!texto) return erro(new Error('Escreva o texto primeiro'));
    try { const r = await cx.pedir('digitar', { texto, enviar }); if (r.erro) throw new Error(r.erro); aviso(enviar ? 'enviar' : 'teclado', (enviar ? 'Enviado em ' : 'Escrito em ') + (r.janela || 'janela da frente')); t.value = ''; } catch (e) { erro(e); }
  }

  let relatorio = null;
  let relatorioAba = 'setup'; // 'setup' | 'saude'
  let setupDados = null;
  let setupBuscando = false;
  let setupAlterado = false;

  const SETUP_CATS = [
    ['hardware', 'Hardware do PC'],
    ['monitores', 'Monitores'],
    ['perifericos', 'Periféricos & Áudio'],
    ['setup_fisico', 'Gabinete, Fonte & Setup Físico']
  ];
  const SETUP_LOJAS = [
    ['', 'Usar loja padrão'],
    ['shopee', 'Shopee'],
    ['mercadolivre', 'Mercado Livre'],
    ['amazon', 'Amazon'],
    ['kabum', 'KaBuM!'],
    ['magalu', 'Magalu'],
    ['aliexpress', 'AliExpress']
  ];

  async function pedirSetup(acao, args) {
    if (!cx) throw new Error('Sem conexão com o PC');
    if (cx.demo) {
      if (cx.pedirWebrtc) return cx.pedirWebrtc(acao, args || {});
      return cx.pedir(acao, args || {});
    }
    // Tenta primeiro via servico_webrtc (porta 8767 + MQTT criptografado — funciona imediato sem precisar reiniciar EXE)
    if (cx.pedirWebrtc) {
      try {
        const r = await cx.pedirWebrtc(acao, args || {}, { tempo: 22000 });
        if (r && !r.erro) return r;
      } catch (_) { }
    }
    return cx.pedir(acao, args || {}, { tempo: 22000 });
  }

  async function carregarSetupPC(forcarRescan) {
    if (!cx || setupBuscando) return;
    if (!pcLigado() && !cx.demo) return;
    setupBuscando = true;
    try {
      const r = await pedirSetup(forcarRescan ? 'setup_redetectar' : 'setup_obter', { rescan: !!forcarRescan });
      if (r && r.ok) {
        setupDados = r;
        setupAlterado = false;
        if (forcarRescan) aviso('ok', `Hardware escaneado: ${r.total_pecas || (r.pecas || []).length} peça(s) encontradas!`);
      } else if (r && r.erro) {
        erro(r.erro);
      }
    } catch (e) { erro(e); }
    finally {
      setupBuscando = false;
      if (pagina === 'relatorio') render();
    }
  }

  function lerConfigSetupDoDOM() {
    if (!setupDados) return;
    const g = id => { const el = $(id); return el ? el.value : null; };
    const tit = g('#setup-titulo'); if (tit !== null) setupDados.titulo_setup = tit;
    const aut = g('#setup-autor'); if (aut !== null) setupDados.autor = aut;
    const lp = g('#setup-loja-padrao'); if (lp !== null) setupDados.loja_padrao = lp;
    const av = $('#setup-aviso-af'); if (av) setupDados.mostrar_aviso_afiliado = !!av.checked;
    setupDados.afiliados = Object.assign({}, setupDados.afiliados || {}, {
      shopee_id: g('#setup-shopee-id') ?? (setupDados.afiliados && setupDados.afiliados.shopee_id) ?? '',
      shopee_sub_id: g('#setup-shopee-sub') ?? (setupDados.afiliados && setupDados.afiliados.shopee_sub_id) ?? 'setup_pc',
      amazon_tag: g('#setup-amazon-tag') ?? (setupDados.afiliados && setupDados.afiliados.amazon_tag) ?? '',
      ml_tag: g('#setup-ml-tag') ?? (setupDados.afiliados && setupDados.afiliados.ml_tag) ?? ''
    });
  }

  async function salvarSetupPC(silencioso) {
    if (!setupDados) return false;
    lerConfigSetupDoDOM();
    try {
      const r = await pedirSetup('setup_salvar', { dados: setupDados });
      if (r && r.ok) {
        setupDados = r;
        setupAlterado = false;
        if (!silencioso) aviso('ok', 'Setup e links de afiliado salvos!');
        if (pagina === 'relatorio') render();
        return true;
      }
      erro((r && r.erro) || 'Não foi possível salvar o setup.');
      return false;
    } catch (e) { erro(e); return false; }
  }

  async function exportarPdfSetup(tema) {
    if (setupAlterado) await salvarSetupPC(true);
    aviso('relatorio', `Gerando PDF clicável (${tema === 'escuro' ? 'Dark Tech' : 'Claro'})…`);
    try {
      const r = await pedirSetup('setup_pdf', { tema: tema || 'claro' });
      if (!r || !r.pdf_b64) throw new Error((r && r.erro) || 'Falha ao gerar PDF do setup');
      const bin = atob(r.pdf_b64);
      const bytesArr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytesArr[i] = bin.charCodeAt(i);
      const blob = new Blob([bytesArr], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = r.nome_arquivo || `Meu_Setup_${tema || 'claro'}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      aviso('ok', `PDF pronto com ${r.total_links || 0} botões clicáveis!`);
    } catch (e) { erro(e); }
  }

  async function copiarTextoSetup(formato) {
    if (setupAlterado) await salvarSetupPC(true);
    try {
      const r = await pedirSetup('setup_texto', { formato: formato || 'whatsapp' });
      if (!r || !r.texto) throw new Error((r && r.erro) || 'Falha ao gerar texto');
      let copiou = false;
      try {
        await navigator.clipboard.writeText(r.texto);
        copiou = true;
      } catch (_) { }
      if (copiou) {
        aviso('ok', `Texto (${formato === 'social' ? 'YouTube / TikTok' : 'WhatsApp'}) copiado! Cole onde quiser.`);
      } else {
        await folha(`<div class="grande"><div class="ico">${I('copiar')}</div><h3>Texto pronto do seu Setup</h3></div>
          <textarea class="campo u-mono-area u-mt10" id="setup-txt-copia" readonly>${esc(r.texto)}</textarea>
          <div class="acoes u-mt12"><button type="button" class="bt cheio" data-folha="ok">Fechar</button></div>`, rEl => {
          const tx = rEl.querySelector('#setup-txt-copia');
          if (tx) tx.select();
        });
      }
    } catch (e) { erro(e); }
  }

  async function folhaAdicionarItemSetup() {
    const presets = ['Gabinete', 'Fonte (PSU)', 'Water Cooler', 'Air Cooler', 'Teclado', 'Mouse', 'Headset', 'Microfone', 'Cadeira', 'Mesa', 'Deskpad', 'Iluminação'];
    const ok = await folha(`<div class="grande"><div class="ico">${I('parear')}</div><h3>Adicionar item do Setup</h3>
      <p class="suave peq gpc-u-d59d30">Cadastre peças físicas sem chip USB (gabinete, fonte, cooler, cadeira, periféricos) e o link de afiliado.</p></div>
      <div class="chips gpc-u-dead40">${presets.map(pr => `<button type="button" class="bt p" data-setup-preset="${esc(pr)}">${esc(pr)}</button>`).join('')}</div>
      <div class="col u-g10">
        <input type="text" class="campo" id="setup-novo-tipo" placeholder="Tipo (ex.: Gabinete, Fonte, Cadeira)" value="Gabinete">
        <input type="text" class="campo" id="setup-novo-nome" placeholder="Nome / Modelo exato (ex.: Fonte Corsair CX650 650W)">
        <input type="text" class="campo" id="setup-novo-det" placeholder="Detalhe opcional (ex.: 80 Plus Bronze · PFC Ativo)">
        <select class="campo" id="setup-novo-loja">${SETUP_LOJAS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select>
        <input type="url" class="campo" id="setup-novo-link" placeholder="Cole seu link de afiliado exato (opcional — vazio usa fallback)">
      </div>
      <div class="acoes u-mt14">${btn('cancelar', 'Cancelar', 'g r', 'data-folha="nao"')}${btn('ok', 'Adicionar ao Setup', 'g r cheio', 'data-folha="sim"')}</div>`, raiz => {
      raiz.querySelectorAll('[data-setup-preset]').forEach(b => {
        b.addEventListener('click', () => {
          const inpT = raiz.querySelector('#setup-novo-tipo');
          if (inpT) inpT.value = b.dataset.setupPreset || '';
          const inpN = raiz.querySelector('#setup-novo-nome');
          if (inpN) inpN.focus();
        });
      });
    });
    if (!ok) return;
    const tipo = ($('#setup-novo-tipo') && $('#setup-novo-tipo').value.trim()) || 'Item do Setup';
    const nome = ($('#setup-novo-nome') && $('#setup-novo-nome').value.trim()) || '';
    if (!nome) return erro('Informe o nome/modelo do item.');
    const detalhe = ($('#setup-novo-det') && $('#setup-novo-det').value.trim()) || '';
    const loja = ($('#setup-novo-loja') && $('#setup-novo-loja').value) || '';
    const link_manual = ($('#setup-novo-link') && $('#setup-novo-link').value.trim()) || '';
    if (!setupDados) setupDados = { pecas: [] };
    setupDados.pecas = setupDados.pecas || [];
    setupDados.pecas.push({
      id: 'man_' + Date.now(),
      categoria: 'setup_fisico',
      tipo,
      nome,
      detalhe,
      origem: 'manual',
      incluir: true,
      loja,
      link_manual
    });
    await salvarSetupPC(false);
  }

  function htmlMeuSetupLinks() {
    if (setupBuscando && !setupDados) return `<section class="cartao vidro">${carregando()}</section>`;
    if (!setupDados) {
      return `<section class="cartao vidro"><div class="vazio">${I('saude', 'gg')}<span>Escaneando configuração do seu PC…</span><button type="button" class="bt cheio" data-a="setup-rescan">${I('recarregar', 'p')}<span>Detectar agora</span></button></div></section>`;
    }
    const d = setupDados;
    const pecas = d.pecas || [];
    const af = d.afiliados || {};
    const ativas = pecas.filter(p => p.incluir !== false).length;
    const curadas = pecas.filter(p => p.link_resolvido && p.link_resolvido.curado).length;

    const blocosCat = SETUP_CATS.map(([catKey, catNome]) => {
      const itens = pecas.map((p, idx) => ({ p, idx })).filter(x => (x.p.categoria || 'setup_fisico') === catKey);
      if (!itens.length && catKey !== 'setup_fisico') return '';
      return `<div class="setup-cat-bloco">
        <div class="linha sep u-mb8">
          <b class="setup-cat-tit">${esc(catNome)} (${itens.length})</b>
          ${catKey === 'setup_fisico' ? `<button type="button" class="bt p cheio" data-a="setup-add-item">${I('ok', 'p')}<span>+ Adicionar item</span></button>` : ''}
        </div>
        ${itens.length ? `<div class="lista">${itens.map(({ p, idx }) => {
          const lk = p.link_resolvido || { url: '#', loja_nome: 'Shopee', botao: 'Ver na Shopee', curado: false };
          const inc = p.incluir !== false;
          return `<div class="item setup-item ${inc ? '' : 'setup-item-off'}">
            <div class="setup-item-topo">
              <label class="setup-chk-lbl" title="Incluir na exportação">
                <input type="checkbox" class="setup-chk-incluir" data-idx="${idx}" ${inc ? 'checked' : ''}>
                <span class="setup-tipo-tag">${esc(p.tipo || 'Item')}</span>
              </label>
              <div class="linha u-g6 u-wrap">
                <span class="chip setup-badge-link ${lk.curado ? 'on' : ''}">${lk.curado ? '✅ Link curado' : '⚡ Auto · ' + esc(lk.loja_nome)}</span>
                <a class="bt p gpc-u-190f09" href="${esc(lk.url)}" target="_blank" rel="noopener noreferrer">${I('abrir', 'p')}<span>Abrir</span></a>
                ${p.origem === 'manual' ? `<button type="button" class="bt p setup-bt-del gpc-u-1ffb23" data-idx="${idx}" aria-label="Remover item">${I('cancelar', 'p')}</button>` : ''}
              </div>
            </div>
            <input type="text" class="campo setup-inp-nome" data-idx="${idx}" value="${esc(p.nome || '')}" placeholder="Nome da peça" aria-label="Nome da peça">
            ${p.detalhe ? `<div class="peq suave">${esc(p.detalhe)}</div>` : ''}
            <div class="setup-link-row">
              <select class="campo setup-sel-loja" data-idx="${idx}" aria-label="Loja de afiliado">
                ${SETUP_LOJAS.map(([v, l]) => `<option value="${v}" ${(p.loja || '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
              </select>
              <input type="url" class="campo setup-inp-link" data-idx="${idx}" value="${esc(p.link_manual || '')}" placeholder="Cole seu link de afiliado exato (Shopee, ML /sec/, Amazon) — vazio usa fallback" aria-label="Link de afiliado da peça">
            </div>
          </div>`;
        }).join('')}</div>` : `<div class="suave peq gpc-u-f5137b">Nenhum item físico cadastrado ainda. Toque em <b>+ Adicionar item</b> para incluir Gabinete, Fonte, Water Cooler, Mesa ou Cadeira.</div>`}
      </div>`;
    }).join('');

    return `<div class="col u-g12">
      <section class="cartao vidro">
        <div class="linha sep gpc-u-308315">
          <div>
            <h3 class="gpc-u-d0b93c">${esc(d.titulo_setup || 'Meu Setup PC')}</h3>
            <div class="peq suave u-mt2">${ativas} peça(s) ativas · ${curadas} link(s) curado(s) · Fallback: <b>${esc((d.loja_padrao || 'shopee').toUpperCase())}</b></div>
          </div>
          <div class="linha u-g8 u-wrap">
            <button type="button" class="bt p" data-a="setup-rescan">${I('recarregar', 'p')}<span>Re-escanear PC</span></button>
            <button type="button" class="bt p" data-a="setup-add-item">${I('ok', 'p')}<span>+ Item físico</span></button>
          </div>
        </div>
        <div class="setup-export-grid">
          <button type="button" class="bt cheio" data-a="setup-pdf-claro">${I('relatorio', 'p')}<span>PDF Claro (Clicável)</span></button>
          <button type="button" class="bt" data-a="setup-pdf-escuro">${I('relatorio', 'p')}<span>PDF Dark Tech</span></button>
          <button type="button" class="bt" data-a="setup-txt-wa">${I('copiar', 'p')}<span>Texto WhatsApp</span></button>
          <button type="button" class="bt" data-a="setup-txt-social">${I('copiar', 'p')}<span>YouTube / TikTok</span></button>
        </div>
        <details class="setup-cfg-det u-mt12">
          <summary>⚙️ Configurar Afiliação (Shopee, Mercado Livre, Amazon) e Cabeçalho do PDF</summary>
          <div class="setup-cfg-grid u-mt10">
            <label class="col u-g4"><span class="peq suave">Título do Setup</span><input type="text" class="campo" id="setup-titulo" value="${esc(d.titulo_setup || 'Meu Setup PC')}"></label>
            <label class="col u-g4"><span class="peq suave">Seu Nome ou @Arroba</span><input type="text" class="campo" id="setup-autor" value="${esc(d.autor || '')}" placeholder="Ex.: @joaovitor"></label>
            <label class="col u-g4"><span class="peq suave">Loja padrão (fallback automático)</span>
              <select class="campo" id="setup-loja-padrao">
                <option value="shopee" ${(d.loja_padrao || 'shopee') === 'shopee' ? 'selected' : ''}>Shopee (Recomendado)</option>
                <option value="mercadolivre" ${d.loja_padrao === 'mercadolivre' ? 'selected' : ''}>Mercado Livre</option>
                <option value="amazon" ${d.loja_padrao === 'amazon' ? 'selected' : ''}>Amazon</option>
                <option value="kabum" ${d.loja_padrao === 'kabum' ? 'selected' : ''}>KaBuM!</option>
              </select>
            </label>
            <label class="col u-g4"><span class="peq suave">Shopee Affiliate ID (opcional)</span><input type="text" class="campo" id="setup-shopee-id" value="${esc(af.shopee_id || '')}" placeholder="Ex.: 18392010442"></label>
            <label class="col u-g4"><span class="peq suave">Shopee Sub-ID</span><input type="text" class="campo" id="setup-shopee-sub" value="${esc(af.shopee_sub_id || 'setup_pc')}" placeholder="setup_pc"></label>
            <label class="col u-g4"><span class="peq suave">Amazon Associate Tag (opcional)</span><input type="text" class="campo" id="setup-amazon-tag" value="${esc(af.amazon_tag || '')}" placeholder="Ex.: meucanal-20"></label>
            <label class="col u-g4"><span class="peq suave">Mercado Livre Matt Tool (opcional)</span><input type="text" class="campo" id="setup-ml-tag" value="${esc(af.ml_tag || '')}" placeholder="Opcional (ou cole links /sec/ por peça)"></label>
            <label class="linha gpc-u-83c69d"><input type="checkbox" id="setup-aviso-af" ${d.mostrar_aviso_afiliado !== false ? 'checked' : ''}><span class="peq">Mostrar aviso de link de afiliado no PDF/texto</span></label>
          </div>
          <div class="linha u-end u-mt10">
            <button type="button" class="bt cheio" data-a="setup-salvar">${I('ok', 'p')}<span>Salvar configurações e links</span></button>
          </div>
        </details>
      </section>
      <section class="cartao vidro">
        <div class="linha sep gpc-u-ff9ea0">
          <span class="peq suave">Cole seu link exato em cada peça ou deixe em branco para usar o fallback automático da loja selecionada.</span>
          <button type="button" class="bt p cheio" id="bt-setup-salvar-top" data-a="setup-salvar">${I('ok', 'p')}<span>Salvar alterações</span></button>
        </div>
        ${blocosCat}
      </section>
    </div>`;
  }

  PAG.relatorio = {
    html() {
      if (!pcLigado() && !relatorio && !(cx && cx.demo)) return offline();
      const seg = `<div class="segmentos nao-imprimir u-mb12" role="tablist">
        <button type="button" class="bt ${relatorioAba === 'setup' ? 'ativo' : ''}" data-rel-aba="setup"><b>Meu Setup &amp; Links</b></button>
        <button type="button" class="bt ${relatorioAba === 'saude' ? 'ativo' : ''}" data-rel-aba="saude"><b>Relatório de Saúde</b></button>
      </div>`;
      if (relatorioAba === 'setup') return seg + htmlMeuSetupLinks();
      if (!relatorio) return seg + `<section class="cartao vidro"><div class="vazio">${I('relatorio', 'gg')}<span>Relatório completo da saúde, discos e programas.</span>${btn('relatorio', 'Gerar relatório', 'g cheio r', 'data-a="gerar-relatorio"')}</div></section>`;
      return seg + `<div class="linha nao-imprimir relatorio-acoes gpc-u-95287b">${btn('recarregar', 'Gerar de novo', '', 'data-a="gerar-relatorio"')}${btn('imprimir', 'Imprimir / PDF', '', 'data-a="imprimir"')}${btn('baixar', 'Baixar relatório', 'cheio', 'data-a="baixar-relatorio"')}</div>
        <section class="cartao vidro relatorio" id="relatorio">${htmlRelatorio(relatorio)}</section>`;
    },
    montar() {
      const raiz = $('#pagina');
      if (!raiz) return;
      raiz.querySelectorAll('[data-rel-aba]').forEach(b => {
        b.addEventListener('click', () => {
          relatorioAba = b.dataset.relAba || 'setup';
          render();
        });
      });
      if (relatorioAba === 'setup') {
        if (!setupDados && !setupBuscando) carregarSetupPC(false);
        raiz.querySelectorAll('.setup-chk-incluir').forEach(ch => {
          ch.addEventListener('change', () => {
            const idx = Number(ch.dataset.idx);
            if (setupDados && setupDados.pecas && setupDados.pecas[idx]) {
              setupDados.pecas[idx].incluir = ch.checked;
              setupAlterado = true;
              const card = ch.closest('.setup-item');
              if (card) card.classList.toggle('setup-item-off', !ch.checked);
            }
          });
        });
        raiz.querySelectorAll('.setup-inp-nome').forEach(inp => {
          inp.addEventListener('input', () => {
            const idx = Number(inp.dataset.idx);
            if (setupDados && setupDados.pecas && setupDados.pecas[idx]) {
              setupDados.pecas[idx].nome = inp.value;
              setupDados.pecas[idx].nome_editado = true;
              setupAlterado = true;
            }
          });
        });
        raiz.querySelectorAll('.setup-sel-loja').forEach(sel => {
          sel.addEventListener('change', () => {
            const idx = Number(sel.dataset.idx);
            if (setupDados && setupDados.pecas && setupDados.pecas[idx]) {
              setupDados.pecas[idx].loja = sel.value;
              setupAlterado = true;
            }
          });
        });
        raiz.querySelectorAll('.setup-inp-link').forEach(inp => {
          inp.addEventListener('input', () => {
            const idx = Number(inp.dataset.idx);
            if (setupDados && setupDados.pecas && setupDados.pecas[idx]) {
              setupDados.pecas[idx].link_manual = inp.value.trim();
              setupAlterado = true;
            }
          });
        });
        raiz.querySelectorAll('.setup-bt-del').forEach(bt => {
          bt.addEventListener('click', async () => {
            const idx = Number(bt.dataset.idx);
            if (setupDados && setupDados.pecas && setupDados.pecas[idx]) {
              setupDados.pecas.splice(idx, 1);
              await salvarSetupPC(false);
            }
          });
        });
        ['#setup-titulo', '#setup-autor', '#setup-loja-padrao', '#setup-shopee-id', '#setup-shopee-sub', '#setup-amazon-tag', '#setup-ml-tag', '#setup-aviso-af'].forEach(sel => {
          const el = raiz.querySelector(sel);
          if (el) el.addEventListener('change', () => { setupAlterado = true; });
        });
      }
    }
  };
  async function gerarRelatorio() {
    $('#pagina').innerHTML = carregando();
    try {
      const agora = Date.now();
      const pS = (cache.saude && cacheTs.saude && agora - cacheTs.saude < 30000) ? Promise.resolve(cache.saude) : cx.pedir('saude').then(r => { cache.saude = r; cacheTs.saude = Date.now(); gravarSnap('saude', r); return r; });
      const pA = (cache.arm && cacheTs.arm && agora - cacheTs.arm < 60000) ? Promise.resolve(cache.arm) : cx.pedir('armazenamento').then(r => { cache.arm = r; cacheTs.arm = Date.now(); gravarSnap('arm', r); return r; });
      const pAp = (cache.apps && cacheTs.apps && agora - cacheTs.apps < 300000) ? Promise.resolve(cache.apps) : cx.pedir('apps', {}, { tempo: 40000 }).then(r => { cache.apps = r; cacheTs.apps = Date.now(); gravarSnap('apps', r); return r; });
      const pH = (historico && agora - ultimoHistorico < 300000) ? Promise.resolve(historico) : cx.pedir('historico').then(r => { historico = r; ultimoHistorico = Date.now(); return r; });
      const [s, a, ap, h] = await Promise.all([pS, pA, pAp, pH]);
      relatorio = { data: new Date(), s, a, ap, h };
    } catch (e) { erro(e); }
    render();
  }
  function htmlRelatorio(r) {
    const s = r.s, h = (r.h.amostras || []);
    const media = k => { const v = h.map(x => x[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const pico = k => { const v = h.map(x => x[k]).filter(x => x != null); return v.length ? Math.max(...v) : null; };
    const linha = (k, v) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`;
    return `<div class="linha sep gpc-u-29b798"><div><div class="gpc-u-58e506">${esc(s.nome)}</div><div class="suave">${r.data.toLocaleString('pt-BR')}</div></div>${anel(s.pontuacao, 96, 8, s.pontuacao)}</div>
      ${s.alertas.length ? s.alertas.map(a => `<div class="alerta gpc-u-f7fa68">${I(a.icone || 'alerta')}<span>${esc(a.texto)}</span></div>`).join('') : `<div class="linha u-mb8">${I('ok')}Nenhum problema encontrado</div>`}
      <h2 class="grupo">${I('info')}Sistema</h2><table>${linha('Sistema', esc(s.sistema))}${linha('Processador', esc(s.processador))}${linha('Núcleos / threads', s.nucleos + ' / ' + s.threads)}${linha('Memória RAM', bytes(s.ram.total))}${linha('Tempo ligado', duracao(s.uptime_s))}</table>
      <div class="gpc-u-a90da1">
        ${window.Hardware2D ? window.Hardware2D.renderizarSecao((r.s && r.s.hardware) || window._ultimoHw, 'hw2d-relatorio') : '<div class="hw-lazy-slot vazio gpc-u-ed7709" data-hw-cid="hw2d-relatorio"><span class="digitando"><i></i><i></i><i></i></span><span class="suave peq">Carregando mapa de hardware…</span></div>'}
      </div>
      <h2 class="grupo">${I('saude')}Desempenho</h2><table>${linha('Processador agora', n1(s.cpu.uso) + '%')}${linha('Processador · média 24 h', media('cpu') != null ? n1(media('cpu')) + '%' : '—')}${linha('Processador · pico 24 h', pico('cpu') != null ? n1(pico('cpu')) + '%' : '—')}
        ${linha('Memória agora', n1(s.ram.pct) + '%')}${linha('Memória · média 24 h', media('ram') != null ? n1(media('ram')) + '%' : '—')}${linha('Temperatura do processador', s.cpu.temp != null ? Math.round(s.cpu.temp) + ' °C' : '—')}${linha('Temperatura · pico 24 h', pico('temp') != null ? Math.round(pico('temp')) + ' °C' : '—')}
        ${(s.gpu || []).map(g => linha('Placa de vídeo', esc(g.nome) + (g.temp != null ? ' · ' + g.temp + ' °C' : ''))).join('')}</table>
      ${h.length > 2 ? `<div class="u-my10">${grafico(h.map(x => x.cpu), { altura: 80, max: 100 })}</div>` : ''}
      <h2 class="grupo">${I('armazenamento')}Armazenamento</h2><table>${r.a.particoes.map(p => linha('Unidade ' + p.unidade, `${bytes(p.livre)} livres de ${bytes(p.total)} (${n1(p.pct)}% usado)`)).join('')}
        ${(r.a.fisicos || []).map(d => linha(d.nome, esc([d.saude, d.temp != null ? d.temp + ' °C' : '', d.desgaste != null ? d.desgaste + '% desgaste' : '', d.horas != null ? Math.round(d.horas) + ' h ligado' : ''].filter(Boolean).join(' · ')))).join('')}
        ${linha('Lixeira', bytes(r.a.lixeira.tamanho))}${linha('Temporários', bytes(r.a.temporarios))}</table>
      <h2 class="grupo">${I('apps')}Programas (${r.ap.lista.length})</h2><table>${r.ap.lista.slice().sort((a, b) => (b.tamanho || 0) - (a.tamanho || 0)).slice(0, 25).map(a => linha(a.nome, a.tamanho ? bytes(a.tamanho) : esc(a.versao))).join('')}</table>`;
  }
  function baixar(nome, conteudo, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    a.download = nome; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  async function baixarRelatorio() {
    let css = '';
    try { css = await (await fetch('app.css')).text(); } catch (e) { }
    css = css.replace(/@font-face[^}]+}/g, '');
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relatório - ${esc(relatorio.s.nome)}</title><style>${css} body{padding:24px} .relatorio{max-width:900px;margin:0 auto}</style></head><body><section class="cartao vidro relatorio">${$('#relatorio').innerHTML}</section></body></html>`;
    baixar(`relatorio-pc-${relatorio.data.toISOString().slice(0, 10)}.html`, html, 'text/html');
  }

  let manualBusca = '';
  function htmlCorpoManual() {
    const q = (manualBusca || '').toLowerCase().trim();
    const grupos = MANUAL_ICONES.map(g => {
      const itensFiltrados = q ? g.itens.filter(i => (i.nome && i.nome.toLowerCase().includes(q)) || (i.desc && i.desc.toLowerCase().includes(q)) || (i.chave && i.chave.toLowerCase().includes(q))) : g.itens;
      if (!itensFiltrados.length) return '';
      return `<h2 class="grupo">${esc(g.grupo)}</h2><div class="manual">${itensFiltrados.map(i => `<div class="peca"><div class="ico">${I(i.chave, 'g')}</div><div><b>${esc(i.nome)}</b><span>${esc(i.desc)}</span></div></div>`).join('')}</div>`;
    }).filter(Boolean).join('');

    const todasFrases = [['ligar', '"Ligar máquina"', 'Liga o PC desligado ou hibernado.'], ['desligar', '"Desligar o computador"', 'Pede confirmação e desliga.'], ['agendar', '"Desligar em 30 minutos"', 'Agenda o desligamento.'],
    ['hibernar', '"Hibernar" · "Suspender"', 'Coloca o PC em repouso.'], ['bloquear', '"Bloquear a tela"', 'Trava o Windows.'], ['vol_mais', '"Aumentar o volume" · "Mudo"', 'Controla o som.'],
    ['play', '"Pausar" · "Próxima música"', 'Controla a mídia.'], ['abrir', '"Abrir Spotify"', 'Abre um programa no PC.'], ['saude', '"Como está o PC?"', 'Fala o resumo da saúde.'], ['assistente', 'Qualquer outra pergunta', 'Vai para a IA (com o PC ligado).']];
    
    const frasesFiltradas = q ? todasFrases.filter(f => f[1].toLowerCase().includes(q) || f[2].toLowerCase().includes(q)) : todasFrases;
    const secaoVoz = frasesFiltradas.length ? `<h2 class="grupo">Comandos de voz</h2><div class="manual">${frasesFiltradas.map(f => `<div class="peca"><div class="ico">${I(f[0], 'g')}</div><div><b>${esc(f[1])}</b><span>${esc(f[2])}</span></div></div>`).join('')}</div>` : '';

    return (grupos || secaoVoz) ? (grupos + secaoVoz) : vazio('buscar', 'Nenhum item encontrado no manual.');
  }
  PAG.manual = {
    html() {
      return `<section class="cartao vidro"><div class="linha gpc-u-bf6618"><div class="linha"><div class="titulo gpc-u-de67ad">${I('manual', 'g')}</div>
        <div><b class="u-fs-md">Manual do painel</b><div class="suave">Passe o mouse ou segure o dedo sobre qualquer ícone para ver o nome dele.</div></div></div>
        <div class="campo campo-busca gpc-u-0e34f9">${I('buscar')}<input id="manual-busca" type="search" placeholder="Pesquisar no manual…" value="${esc(manualBusca)}" aria-label="Pesquisar no manual"><button type="button" class="bt-limpar-busca" data-limpar-busca="manual" aria-label="Limpar busca do manual"${manualBusca ? '' : ' hidden'}>✕</button></div>
        </div></section>
        <div id="manual-corpo">${htmlCorpoManual()}</div>`;
    },
    montar() {
      const b = $('#manual-busca');
      if (b) {
        b.addEventListener('input', () => {
          manualBusca = b.value;
          const limpar = document.querySelector('[data-limpar-busca="manual"]');
          if (limpar) limpar.hidden = !manualBusca;
          const c = $('#manual-corpo');
          if (c) c.innerHTML = htmlCorpoManual();
        });
      }
    }
  };

  PAG.ajustes = {
    html() {
      const vozes = Voz.vozes();
      const ch = (k, ic, txt) => `<div class="linha sep u-py6"><span class="linha">${I(ic)}${esc(txt)}</span><button class="chave ${prefs[k] ? 'on' : ''}" data-pref="${k}" role="switch" aria-checked="${prefs[k]}" aria-label="${esc(txt)}"></button></div>`;
      const base = location.href.split('#')[0].split('?')[0];
      return `<div class="grade">
        <section class="cartao vidro c6">${cab('parear', 'Pareamento')}
          <div class="col"><div class="linha sep"><span class="suave">PC</span><b>${esc(cx && cx.demo ? 'Demonstração' : par ? par.n : '—')}</b></div>
          <div class="linha sep"><span class="suave">ID</span><span class="mono-val">${esc(par ? par.d : 'demo')}</span></div>
          <div class="linha sep"><span class="suave">Servidor</span><span class="mono-val gpc-u-8a066c">${esc(par ? par.h : '—')}</span></div>
          <div class="linha gpc-u-73281f">
            ${btnRow('qrcode', 'QR Code', 'Conectar celular (QR Code)', 'cheio', 'data-a="qr-celular"')}
            ${btnRow('parear', 'Parear', 'Parear outro PC', '', 'data-a="parear"')}
            ${btnRow('cancelar', 'Desparear', 'Desparear este aparelho', 'perigo', 'data-a="desparear"')}
          </div></div></section>
        <section class="cartao vidro c6">${cab('microfone', 'Voz')}
          ${ch('voz', 'microfone', 'Assistente de voz')}${ch('falarRespostas', 'conversa', 'Responder falando')}${ch('falarSempre', 'conversa', 'Falar também as respostas digitadas')}${ch('aprender', 'memoria', 'Aprender sobre mim (memória)')}${ch('verTela', 'ver_tela', 'IA pode ver a tela')}${ch('internet', 'internet', 'IA pode pesquisar na internet')}
          <div class="linha sep u-py6"><span class="linha">${I('voz_premium')}NEXUS · Voz R$ 0 &amp; Face ID<b class="suave peq gpc-u-8cdcd8">Edge / Offline</b></span>${btn('voz_premium', 'Abrir Central NEXUS (Voz, Face ID e Botões)', 'p r', 'data-a="voz-premium"')}</div>
          ${vozes.length ? `<div class="campo u-mt8">${I('conversa', 'p')}<select id="voz-nome" aria-label="Voz">${['<option value="">Automática</option>'].concat(vozes.map(v => `<option ${v.name === prefs.vozNome ? 'selected' : ''}>${esc(v.name)}</option>`)).join('')}</select>${btn('play', 'Testar voz', 'p r', 'type="button" data-a="testar-voz"')}</div>` : ''}
          ${!Voz.suportaOuvir ? `<div class="linha peq suave u-mt10">${I('info', 'p')}Este navegador não reconhece voz. Use o microfone do teclado para ditar.</div>` : ''}</section>
        ${cartaoIA()}${cartaoFerramentas()}${cartaoAparencia()}${cartaoTrava()}${cartaoAvisos()}${cartaoPonte()}${cartaoAtualizacao()}
        <section class="cartao vidro c12">${cab('celular', 'Guias e Atalhos')}
          <details class="gpc-disclosure">
            <summary>Instalar como App (iPhone, Android e PC)</summary>
            <div class="col peq u-py8"><div class="linha">${I('celular', 'p')}<b>iPhone</b></div><span class="suave">Safari → Compartilhar → Adicionar à Tela de Início.</span>
            <div class="linha">${I('celular', 'p')}<b>Android</b></div><span class="suave">Chrome → Menu ⋮ → Instalar app.</span>
            <div class="linha">${I('ajustes', 'p')}<b>PC</b></div><span class="suave">Chrome/Edge → ícone de instalar na barra de endereço.</span></div>
          </details>
          <details class="gpc-disclosure">
            <summary>Atalho Siri / Google Assistente (Ligar por voz)</summary>
            <div class="col peq u-py8"><div class="campo"><input readonly value="${esc(base)}?cmd=ligar" id="url-ligar" class="mono-val" aria-label="Endereço do atalho">${btn('copiar', 'Copiar', 'p r', 'data-a="copiar-atalho"')}</div></div>
          </details>
        </section>
        <section class="cartao vidro c12"><div class="linha sep"><span class="linha suave">${I('seguranca')}NOPC ${VERSAO} · criptografia ponta a ponta AES-256-GCM</span>${btn('demo', cx && cx.demo ? 'Sair da demonstração' : 'Demonstração', cx && cx.demo ? 'ativo' : '', 'data-a="demo"')}</div></section>
      </div>`;
    },
    montar() {
      const s = $('#voz-nome'); if (s) s.addEventListener('change', () => { prefs.vozNome = s.value; Voz.escolherVoz(s.value); salvarPrefs(); });
      const tt = $('#trava-tempo'); if (tt) tt.addEventListener('change', () => { prefs.travaTempo = +tt.value; salvarPrefs(); });
      const hr = $('#aviso-hora'); if (hr) hr.addEventListener('change', () => mudarPrefAviso('hora_resumo', +hr.value));
      if (!avisos.carregado) carregarAvisos();
      if (!bioSuportada.verificado) Trava.suportaBiometria().then(v => { bioSuportada = { verificado: true, ok: v }; if (pagina === 'ajustes') render(); });
      buscarInfo();
    }
  };

  /* ------------------------------------------------------------------ Ajustes: inteligência (chave da IA) */
  function cartaoIA() {
    const tem = infoPC && infoPC.ia;
    return `<section class="cartao vidro c6">${cab('assistente', 'Inteligência do assistente', `<span class="chip">${I(tem ? 'ok' : 'alerta', 'p')}${tem ? 'ativa' : 'sem chave'}</span>`)}
      <div class="col peq">
      <div class="campo"><input id="ia-chave" type="password" autocomplete="off" placeholder="${tem ? 'Chave salva (cole outra para trocar)' : 'Cole a chave (sk-ant-…) de console.anthropic.com'}" aria-label="Chave da API da Anthropic">
        ${btn('confirmar', 'Salvar a chave no PC', 'p r', 'data-a="ia-chave"' + (pcLigado() && cx && !cx.demo ? '' : ' disabled'))}</div></div></section>`;
  }

  /* ------------------------------------------------------------------ Ajustes: aparência (pincel) */
  function amostraTema(t, i, atual) {
    const ativo = Tema.igual(t, atual);
    return `<button class="amostra ${ativo ? 'ativa' : ''}" data-a="tema-pronto" data-tema="${i}" data-dica="${esc(t.nome)}" aria-label="Tema ${esc(t.nome)}">
      <i data-bg="${Tema.previa(t)}"><b data-bg="${t.destaque}" data-shadow="0 0 0 2px ${t.fundo}"></b></i><span>${esc(t.nome)}</span></button>`;
  }
  
  /* ------------------------------------------------------------------ Ajustes: ferramentas visíveis */
  function cartaoFerramentas() {
    const ocultas = ferramentasOcultas();
    const visiveis = TODAS_FERRAMENTAS.length - ocultas.length;
    return `<section class="cartao vidro c6">${cab('ajustes', 'Ferramentas do Painel', btn('ajustes', 'Personalizar', 'p r', 'data-a="personalizar-ferramentas"'))}
      <div class="col peq">
        <div class="linha sep"><span class="suave">Ferramentas ativas</span><b>${visiveis} de ${TODAS_FERRAMENTAS.length}</b></div>
        <div class="linha gpc-u-cf1807">
          ${TODAS_FERRAMENTAS.map(f => {
            const vis = !ocultas.includes(f.id);
            return `<span class="chip ${vis ? 'on' : ''} u-ptr" data-a="toggle-ferramenta" data-fid="${f.id}">${I(f.icone, 'p')}${esc(f.nome)}</span>`;
          }).join('')}
        </div>
      </div></section>`;
  }

  function folhaPersonalizarFerramentas() {
    const ocultas = ferramentasOcultas();
    folha(`<div class="linha sep u-mb12">
      <span class="linha"><span class="titulo-folha">${I('ajustes', 'g')}</span><h3>Personalizar Ferramentas</h3></span>
      ${btn('confirmar', 'Pronto', 'r cheio', 'data-folha="ok"')}
    </div>
    <p class="suave peq u-mb14-lh">
      Ative ou desative as ferramentas para personalizar quais botões e telas aparecem na barra de navegação e no menu móvel.
    </p>
    <div class="col u-g8">
      ${TODAS_FERRAMENTAS.map(f => {
        const ligada = !ocultas.includes(f.id);
        return `<div class="linha sep vidro gpc-u-d8a911">
          <div class="linha u-g10">
            <div class="ico">${I(f.icone)}</div>
            <div class="col">
              <b>${esc(f.nome)}</b>
              <span class="suave peq">${esc(f.desc)}</span>
            </div>
          </div>
          <button class="chave ${ligada ? 'on' : ''}" data-a="toggle-ferramenta" data-fid="${f.id}" role="switch" aria-checked="${ligada}" aria-label="${esc(f.nome)}"></button>
        </div>`;
      }).join('')}
    </div>
    <div class="linha gpc-u-2e694d">
      ${btn('restaurar', 'Mostrar Todas', 'p r', 'data-a="restaurar-todas-ferramentas"')}
      ${btn('nuvem', 'Sincronizar com o PC', 'p r', 'data-a="sincronizar-ferramentas-pc"')}
    </div>`);
  }

  function cartaoAparencia() {
    const atual = Tema.atual();
    return `<section class="cartao vidro c6">${cab('pincel', 'Aparência', btn('pincel', 'Personalizar cores', 'p r', 'data-a="aparencia"'))}
      <div class="amostras">${Tema.PRONTOS.slice(0, 6).map((t, i) => amostraTema(t, i, atual)).join('')}
        <button class="amostra" data-a="aparencia" data-dica="Mais temas e cores" aria-label="Mais temas e cores"><i class="mais">${I('paleta')}</i><span>Mais</span></button></div></section>`;
  }
  function folhaAparencia() {
    const t = Tema.atual();
    const cor = (k, txt) => `<label class="cor-linha"><span class="linha">${I('cor', 'p')}${esc(txt)}</span><input type="color" data-tema-k="${k}" value="${t[k]}" aria-label="${esc(txt)}"></label>`;
    const faixa = (k, ic, txt, min, max, passo, fmt) => `<label class="faixa-linha"><span class="linha">${I(ic, 'p')}${esc(txt)}<b data-tema-v="${k}">${fmt(t[k])}</b></span>
      <input type="range" data-tema-k="${k}" min="${min}" max="${max}" step="${passo}" value="${t[k]}" aria-label="${esc(txt)}"></label>`;
    const pct = v => Math.round(v) + '%', px = v => Math.round(v) + ' px', vezes = v => Math.round(v * 100) + '%';
    const pouco = Tema.contraste(t.texto, t.fundo) < 4.5;
    folha(`<div class="linha sep u-mb6"><span class="linha"><span class="titulo-folha">${I('pincel', 'g')}</span><h3>Aparência</h3></span>${btn('confirmar', 'Pronto', 'r cheio', 'data-folha="ok"')}</div>
      <h4 class="sub">${I('paleta', 'p')}Temas prontos</h4>
      <div class="amostras todas">${Tema.PRONTOS.map((x, i) => amostraTema(x, i, t)).join('')}</div>
      <h4 class="sub">${I('tamanho', 'p')}Leitura & Acessibilidade (Apple HIG)</h4>
      <div class="col">
        <div>
          <span class="suave peq">Tamanho do Texto (Dynamic Type)</span>
          <div class="escala-seg" role="radiogroup" aria-label="Tamanho do texto">
            <button type="button" class="bt ${t.escalaTxt === 'padrao' ? 'ativo' : ''}" data-tema-escala="padrao" role="radio" aria-checked="${t.escalaTxt === 'padrao'}">Padrão</button>
            <button type="button" class="bt ${t.escalaTxt === 'grande' ? 'ativo' : ''}" data-tema-escala="grande" role="radio" aria-checked="${t.escalaTxt === 'grande'}">Grande</button>
            <button type="button" class="bt ${t.escalaTxt === 'extra' ? 'ativo' : ''}" data-tema-escala="extra" role="radio" aria-checked="${t.escalaTxt === 'extra'}">Extra</button>
          </div>
        </div>
        <div class="linha sep u-py4"><span class="linha">${I('cor', 'p')}Alto Contraste (≥ 4.5:1)</span><button type="button" class="chave ${t.altoContraste ? 'on' : ''}" data-tema-chave="altoContraste" role="switch" aria-checked="${t.altoContraste}" aria-label="Alto Contraste"></button></div>
        <div class="linha sep u-py4"><span class="linha">${I('paleta', 'p')}Modo Claro/Escuro automático</span><button type="button" class="chave ${t.modoAutoClaro ? 'on' : ''}" data-tema-chave="modoAutoClaro" role="switch" aria-checked="${!!t.modoAutoClaro}" aria-label="Modo Claro/Escuro automático"></button></div>
      </div>
      <h4 class="sub">${I('cor', 'p')}Cores</h4>
      <div class="col">${cor('fundo', 'Fundo')}${cor('brilho', 'Brilho principal')}${cor('brilho2', 'Brilho secundário')}${cor('texto', 'Textos, números e ícones')}${cor('destaque', 'Destaque (botões ativos e barras)')}</div>
      <div class="linha peq aviso-contraste" ${pouco ? '' : 'hidden'}>${I('alerta', 'p')}Contraste abaixo de 4.5:1 (WCAG AA): ative Alto Contraste ou clareie o texto.</div>
      <h4 class="sub">${I('vidro_ef', 'p')}Vidro</h4>
      <div class="col">${faixa('vidro', 'vidro_ef', 'Opacidade das caixas', 0, 35, .5, pct)}${faixa('desfoque', 'vidro_ef', 'Desfoque', 0, 40, 1, px)}${faixa('borda', 'cantos', 'Contorno', 0, 45, 1, pct)}</div>
      <h4 class="sub">${I('cantos', 'p')}Formato</h4>
      <div class="col">${faixa('raio', 'cantos', 'Arredondamento', .2, 1.6, .05, vezes)}${faixa('tamanho', 'tamanho', 'Tamanho do painel', 85, 125, 1, pct)}
        <div class="linha sep u-py4"><span class="linha">${I('pulso', 'p')}Fundo animado</span><button class="chave ${t.animado ? 'on' : ''}" data-tema-chave="animado" role="switch" aria-checked="${t.animado}" aria-label="Fundo animado"></button></div></div>
      <h4 class="sub">${I('copiar', 'p')}Compartilhar</h4>
      <div class="campo"><input id="tema-codigo" placeholder="Cole aqui um código GPC-TEMA" aria-label="Código do tema">${btn('confirmar', 'Aplicar código', 'p r', 'data-a="tema-colar"')}${btn('copiar', 'Copiar código deste tema', 'p r', 'data-a="tema-copiar"')}</div>
      <div class="acoes">${btn('nuvem', 'Sincronizar com PC', 'p r', 'data-a="tema-sincronizar-pc"')}${btn('restaurar', 'Restaurar padrão', 'g r', 'data-a="tema-restaurar"')}${btn('aleatorio', 'Surpresa: cores ao acaso', 'g r', 'data-a="tema-surpresa"')}${btn('confirmar', 'Pronto', 'g r cheio', 'data-folha="ok"')}</div>`,
      raiz => {
        let tempo = null;
        const mudar = (k, v) => {
          const novo = Object.assign(Tema.atual(), { [k]: v, nome: 'Personalizado' });
          Tema.aplicar(novo);
          const rot = raiz.querySelector(`[data-tema-v="${k}"]`);
          if (rot) rot.textContent = ({ vidro: pct, desfoque: px, borda: pct, raio: vezes, tamanho: pct }[k] || String)(+v);
          const aviso = raiz.querySelector('.aviso-contraste'); if (aviso) aviso.hidden = Tema.contraste(novo.texto, novo.fundo) >= 4.5;
          raiz.querySelectorAll('.amostra').forEach(b => b.classList.toggle('ativa', Tema.igual(Tema.PRONTOS[+b.dataset.tema] || {}, novo)));
          clearTimeout(tempo); tempo = setTimeout(() => { Tema.salvar(novo); agendarSyncTema(); }, 250);
        };
        raiz.querySelectorAll('input[data-tema-k]').forEach(i => i.addEventListener('input', () => mudar(i.dataset.temaK, i.type === 'range' ? +i.value : i.value)));
        raiz.querySelectorAll('[data-tema-chave]').forEach(b => b.addEventListener('click', e => {
          e.stopPropagation(); const on = !b.classList.contains('on'); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); mudar(b.dataset.temaChave, on);
        }));
        raiz.querySelectorAll('[data-tema-escala]').forEach(b => b.addEventListener('click', e => {
          e.stopPropagation();
          const escVal = b.dataset.temaEscala;
          raiz.querySelectorAll('[data-tema-escala]').forEach(x => {
            const at = x.dataset.temaEscala === escVal;
            x.classList.toggle('ativo', at);
            x.setAttribute('aria-checked', at);
          });
          mudar('escalaTxt', escVal);
        }));
      }).then(() => { if (pagina === 'ajustes') render(); });
  }

  /* ------------------------------------------------------------------ ajuda em vídeo */
  const viuAjuda = () => { try { return !!localStorage.getItem('gpc_viu_ajuda'); } catch (e) { return true; } };
  async function abrirAjuda() {
    await garantirCapitulosAjuda().catch(() => { });
    const CAPITULOS = window.GPC_CAPITULOS || [];
    try { localStorage.setItem('gpc_viu_ajuda', '1'); } catch (e) { }
    const b = $('#topo .ajuda'); if (b) b.classList.remove('chamando');
    const mmss = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
    const narrar = () => prefs.narrarAjuda !== false && Voz.suportaFalar;
    folha(`<div class="linha sep u-mb12"><span class="linha"><span class="titulo-folha">${I('ajuda', 'g')}</span><h3>Ajuda em vídeo</h3></span>
        <span class="linha">${Voz.suportaFalar ? btn('conversa', 'Narração por voz', 'r ' + (narrar() ? 'ativo' : ''), 'data-narrar="1"') : ''}${btn('cancelar', 'Fechar', 'r', 'data-folha="nao"')}</span></div>
      <video id="video-ajuda" class="video-ajuda" src="video/tutorial.mp4" poster="video/capa.jpg" controls playsinline preload="metadata"></video>
      ${CAPITULOS.length ? `<h4 class="sub">${I('play', 'p')}Ir direto para</h4><div class="capitulos">${CAPITULOS.map(c => `<button class="capitulo" data-a="ajuda-ir" data-t="${c.t}">${I(c.ic, 'p')}<span>${esc(c.nome)}</span><small>${mmss(c.t)}</small></button>`).join('')}</div>` : ''}
      <div class="linha peq suave u-mt12">${I('manual', 'p')}O manual de ícones (livro no menu) explica cada símbolo.</div>`,
      raiz => {
        const v = raiz.querySelector('video'), FALAS = window.GPC_FALAS || [];
        let falaAtual = -1;
        // narração: a voz do aparelho lê a legenda de cada trecho, no ritmo do vídeo
        const falarTrecho = forcar => {
          let i = -1; FALAS.forEach((f, k) => { if (v.currentTime >= f.t - .05) i = k; });
          if (i === falaAtual && !forcar) return;
          falaAtual = i;
          if (narrar() && !v.paused && i >= 0 && v.currentTime - FALAS[i].t < 1.5) Voz.falarNavegador(FALAS[i].texto);
        };
        v.addEventListener('timeupdate', () => {
          let atual = -1; CAPITULOS.forEach((c, i) => { if (v.currentTime >= c.t) atual = i; });
          raiz.querySelectorAll('.capitulo').forEach((b, i) => b.classList.toggle('ativo', i === atual));
          falarTrecho(false);
        });
        v.addEventListener('pause', () => Voz.suportaFalar && speechSynthesis.cancel());
        v.addEventListener('seeking', () => { Voz.suportaFalar && speechSynthesis.cancel(); falaAtual = -2; });
        v.addEventListener('play', () => { falaAtual = -2; falarTrecho(true); });
        const bn = raiz.querySelector('[data-narrar]');
        if (bn) bn.addEventListener('click', e => {
          e.stopPropagation(); prefs.narrarAjuda = !narrar(); salvarPrefs(); bn.classList.toggle('ativo', narrar());
          if (!narrar()) speechSynthesis.cancel(); else { falaAtual = -2; falarTrecho(true); }
        });
        v.play().catch(() => { });
      }, 'larga');
  }

  /* ------------------------------------------------------------------ voz do assistente (<50ms nativa neural; nuvem só se vozPremium=true) */
  Voz.usarProvedorNuvem = () => !!prefs.vozPremium;
  Voz.provedor = async texto => {
    if (!prefs.vozPremium || !cx || cx.demo || !cx.online || !pcLigado()) return null;
    try {
      const r = await cx.pedir('voz_falar', { texto }, { tempo: 8000 });
      return (r && r.mp3) || null;
    } catch (_) { return null; }
  };
  document.addEventListener('pointerdown', () => Voz.desbloquear(), { once: true, capture: true });

  let vozEstado = null, vozBusca = null, vozBuscando = false;
  async function folhaVozPremium(recarregar) {
    try {
      await garantirNexus();
      if (window.GPCNexus && typeof window.GPCNexus.abrirCentral === 'function') {
        return window.GPCNexus.abrirCentral(cx, apiNexus());
      }
    } catch (_) { }
    if (recarregar !== false && pcLigado() && cx && !cx.demo) { try { vozEstado = await cx.pedir('voz_situacao'); } catch (e) { vozEstado = null; } }
    const v = vozEstado || {};
    const vozPronta = !!(v.pronto || v.configurada);
    const vozTemChave = !!(v.tem_chave || (v.motor === 'elevenlabs' && v.pronto));
    const usar = prefs.vozPremium;
    const faixa = (k, txt, min, max, passo) => `<label class="faixa-linha"><span class="linha">${I('voz_premium', 'p')}${esc(txt)}<b data-voz-v="${k}">${(+v[k] || 0).toFixed(2).replace('.', ',')}</b></span>
      <input type="range" data-voz-k="${k}" min="${min}" max="${max}" step="${passo}" value="${v[k] != null ? v[k] : 0}" aria-label="${esc(txt)}"></label>`;
    const resultado = x => `<div class="item"><div class="ico">${I(x.minha ? 'ok' : 'baixar')}</div>
      <div class="meio"><b>${esc(x.nome)}</b><span>${x.minha ? 'Na sua conta' : 'Biblioteca do ElevenLabs'}${x.idioma ? ' · ' + esc(x.idioma) : ''}${x.descricao ? ' · ' + esc(x.descricao) : ''}</span></div>
      ${x.amostra ? btn('play', 'Ouvir amostra', 'p r', `data-amostra="${esc(x.amostra)}"`) : ''}
      ${btn('confirmar', 'Usar esta voz', 'p r cheio', `data-usar-voz="${esc(x.voice_id)}" data-dono="${esc(x.dono || '')}" data-nome="${esc(x.nome)}" data-minha="${x.minha ? 1 : 0}"`)}</div>`;
    const lista = vozBusca ? (vozBusca.erro ? `<div class="alerta">${I('alerta')}<div>${esc(vozBusca.erro)}</div></div>`
      : (vozBusca.minhas || []).concat(vozBusca.biblioteca || []).map(resultado).join('') || vazio('voz_premium', 'Nenhuma voz encontrada')) : '';
    folha(`<div class="linha sep u-mb6"><span class="linha"><span class="titulo-folha">${I('voz_premium', 'g')}</span><h3>Voz do assistente</h3></span>${btn('confirmar', 'Pronto', 'r cheio', 'data-folha="ok"')}</div>
      <div class="segmentos gpc-u-e038d2">${btn('celular', 'Voz do aparelho (grátis)', usar ? '' : 'ativo', 'data-voz-modo="0"')}${btn('voz_premium', 'Voz realista do ElevenLabs', usar ? 'ativo' : '', 'data-voz-modo="1"')}</div>
      ${!pcLigado() || (cx && cx.demo) ? `<div class="alerta">${I('info')}<div>Ligue o PC para configurar: a chave do ElevenLabs fica guardada só nele.</div></div>` : `
      <div class="linha peq ${vozPronta ? '' : 'suave'} u-mb8">${I(vozPronta ? 'ok' : 'info', 'p')}${vozPronta ? 'Voz pronta: <b class="gpc-u-641307">' + esc(v.nome || v.voz_edge || v.voice_id || v.motor) + '</b>' + (v.motor ? ` <span class="suave">(${esc(v.motor)})</span>` : '') : 'Siga os 3 passos abaixo.'}</div>
      <h4 class="sub">${I('pin', 'p')}1. Chave da API</h4>
      <div class="campo"><input id="voz-chave" type="password" autocomplete="off" placeholder="${vozTemChave ? 'Chave salva no PC (cole outra para trocar)' : 'Cole a chave do ElevenLabs (sk_…)'}" aria-label="Chave da API do ElevenLabs">${btn('confirmar', 'Salvar chave no PC', 'p r', 'data-a-voz="chave"')}</div>
      <div class="suave peq u-mt6">Em elevenlabs.io: seu perfil > API Keys. Vozes da biblioteca (como a Will) só funcionam pela API em planos pagos.</div>
      <h4 class="sub">${I('buscar', 'p')}2. Escolher a voz</h4>
      <div class="campo"><input id="voz-termo" value="${esc((vozBusca && vozBusca.termo) || 'Will')}" aria-label="Nome da voz">${btn('buscar', 'Procurar a voz', 'p r', 'data-a-voz="buscar"' + (vozTemChave ? '' : ' disabled'))}</div>
      <div class="lista u-mt8">${vozBuscando ? carregando() : lista}</div>
      <h4 class="sub">${I('ajustes', 'p')}3. Ajuste fino</h4>
      <div class="col">${faixa('estabilidade', 'Estabilidade (menor = mais emoção)', 0, 1, .01)}${faixa('similaridade', 'Semelhança com a voz original', 0, 1, .01)}${faixa('velocidade', 'Velocidade', .7, 1.2, .01)}
        <label class="cor-linha"><span class="linha">${I('voz_premium', 'p')}Modelo</span><select id="voz-modelo" class="campo gpc-u-cc37ec">${(v.modelos || ['eleven_v4_turbo', 'eleven_v4', 'eleven_flash_v2_5', 'eleven_multilingual_v2']).map(m => `<option ${m === v.modelo ? 'selected' : ''} value="${m}">${{ eleven_v4_turbo: 'v4 Turbo (rápido)', eleven_v4: 'v4 (melhor qualidade)', eleven_flash_v2_5: 'Flash 2.5 (mais barato)', eleven_multilingual_v2: 'Multilingual v2' }[m] || m}</option>`).join('')}</select></label></div>
      <div class="acoes">${vozTemChave ? btn('apagar', 'Apagar a chave do PC', 'g r perigo', 'data-a-voz="apagar"') : ''}${btn('play', 'Testar a voz', 'g r', 'data-a-voz="testar"' + (vozPronta ? '' : ' disabled'))}${btn('confirmar', 'Pronto', 'g r cheio', 'data-folha="ok"')}</div>`}`,
      raiz => {
        raiz.querySelectorAll('[data-voz-modo]').forEach(b => b.addEventListener('click', e => {
          e.stopPropagation(); prefs.vozPremium = b.dataset.vozModo === '1'; prefs.vozPremiumNome = (vozEstado && vozEstado.nome) || ''; salvarPrefs();
          if (prefs.vozPremium && !(vozEstado && (vozEstado.pronto || vozEstado.configurada))) aviso('info', 'Configure a chave e a voz abaixo. Até lá, uso a voz do aparelho.', 6000);
          folhaVozPremium(false);
        }));
        let tempo = null;
        raiz.querySelectorAll('input[data-voz-k]').forEach(i => i.addEventListener('input', () => {
          const k = i.dataset.vozK; raiz.querySelector(`[data-voz-v="${k}"]`).textContent = (+i.value).toFixed(2).replace('.', ',');
          if (vozEstado) vozEstado[k] = +i.value;
          clearTimeout(tempo); tempo = setTimeout(() => cx.pedir('voz_salvar', { [k]: +i.value }).catch(erro), 400);
        }));
        const sel = raiz.querySelector('#voz-modelo');
        if (sel) sel.addEventListener('change', () => { vozEstado.modelo = sel.value; cx.pedir('voz_salvar', { modelo: sel.value }).catch(erro); });
        raiz.querySelectorAll('[data-amostra]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); Voz.pararFala(); new Audio(b.dataset.amostra).play().catch(erro); }));
        raiz.querySelectorAll('[data-usar-voz]').forEach(b => b.addEventListener('click', async e => {
          e.stopPropagation(); const d = b.dataset;
          try {
            if (d.minha === '1') vozEstado = await cx.pedir('voz_salvar', { voice_id: d.usarVoz, nome: d.nome });
            else { const r = await cx.pedir('voz_adicionar', { dono: d.dono, voice_id: d.usarVoz, nome: d.nome }, { tempo: 40000 }); if (r.erro) throw new Error(r.erro); vozEstado = await cx.pedir('voz_situacao'); }
            prefs.vozPremium = true; prefs.vozPremiumNome = d.nome; salvarPrefs();
            aviso('voz_premium', 'Voz escolhida: ' + d.nome); vozBusca = null; folhaVozPremium(false);
          } catch (err) { erro(err); }
        }));
        raiz.querySelectorAll('[data-a-voz]').forEach(b => b.addEventListener('click', async e => {
          e.stopPropagation();
          try {
            switch (b.dataset.aVoz) {
              case 'chave': { const k = raiz.querySelector('#voz-chave').value.trim(); if (!k) return erro(new Error('Cole a chave primeiro')); vozEstado = await cx.pedir('voz_salvar', { chave: k }); aviso('ok', 'Chave salva no PC'); vozBusca = null; vozBuscando = true; folhaVozPremium(false); vozBusca = Object.assign({ termo: 'Will' }, await cx.pedir('voz_procurar', { termo: 'Will' }, { tempo: 40000 })); vozBuscando = false; return folhaVozPremium(false); }
              case 'buscar': { const t = raiz.querySelector('#voz-termo').value.trim() || 'Will'; vozBuscando = true; folhaVozPremium(false); vozBusca = Object.assign({ termo: t }, await cx.pedir('voz_procurar', { termo: t }, { tempo: 40000 })); vozBuscando = false; return folhaVozPremium(false); }
              case 'testar': { const r = await cx.pedir('voz_falar', { texto: 'Olá! Eu sou o seu assistente. Estou pronto para ajudar com o que você precisar.' }, { tempo: 40000 }); if (r.erro) throw new Error(r.erro); Voz.guardarAudio('teste-voz', r.mp3); return Voz.falar('teste-voz'); }
              case 'apagar': if (!await perguntar('apagar', 'Apagar a chave do ElevenLabs do PC?')) return folhaVozPremium(false); vozEstado = await cx.pedir('voz_salvar', { apagar: true }); prefs.vozPremium = false; salvarPrefs(); return folhaVozPremium(false);
            }
          } catch (err) { vozBuscando = false; erro(err); folhaVozPremium(false); }
        }));
      }).then(() => { if (pagina === 'ajustes') render(); });
  }

  /* ------------------------------------------------------------------ memória (rede de lembranças) */
  let memoriaCache = null, memoriaCarregando = false, memoriaCarregadaEm = 0, memoriaSel = null, memoriaBusca = '', memoriaRascunho = '';
  const TIPOS_MEM = { pessoa: ['pessoa', 'Pessoas'], preferencia: ['pref', 'Gostos'], rotina: ['rotina', 'Rotina'], projeto: ['projeto', 'Projetos'], lugar: ['lugar', 'Lugares'],
    objetivo: ['objetivo', 'Objetivos'], saude: ['saude', 'Saúde'], trabalho: ['trabalho', 'Trabalho'], regra: ['regra', 'Regras'], macro: ['macro', 'Macros'], fato: ['fato', 'Outros'] };
  function carregarMemoria(forcar) {
    const recente = memoriaCarregadaEm && (Date.now() - memoriaCarregadaEm < 45000);
    if (memoriaCarregando || (!forcar && recente) || !pcLigado() || !cx || cx.demo) return;
    memoriaCarregando = true;
    let mudou = false;
    cx.pedir('memoria').then(g => {
      if (g && Array.isArray(g.nos)) {
        memoriaCache = g;
        gravarSnap('memoria', g);
        mudou = true;
      }
    }).catch(erro).finally(() => {
      memoriaCarregando = false;
      memoriaCarregadaEm = Date.now();
      if (pagina === 'memoria' && (mudou || forcar) && !usuarioEditando()) render();
    });
  }
  function memoriaDemo() {
    const n = (id, rotulo, texto, tipo, forca) => ({ id, rotulo, texto, tipo, forca, usos: forca });
    return { nos: [n('joao', 'João Vitor', 'É o dono deste PC; designer.', 'pessoa', 6), n('design', 'Design', 'Trabalha criando interfaces em HTML.', 'trabalho', 5),
      n('baixatudo', 'Baixatudo', 'Site de downloads que ele está melhorando.', 'projeto', 4), n('cafe', 'Café', 'Gosta de café forte de manhã.', 'preferencia', 3),
      n('manha', 'Manhã', 'Começa a trabalhar cedo.', 'rotina', 2), n('azul', 'Azul-marinho', 'Cor preferida para interfaces.', 'preferencia', 3),
      n('frutas', 'Novelas de Frutas', 'Série de vídeos curtos com frutas 3D.', 'projeto', 3), n('tiktok', 'TikTok', 'Publica vídeos curtos.', 'trabalho', 2)],
      ligacoes: [['joao', 'design', 'trabalha com', 5], ['design', 'baixatudo', 'usa em', 3], ['joao', 'cafe', 'gosta de', 2], ['cafe', 'manha', 'toma de', 2],
        ['design', 'azul', 'prefere', 2], ['joao', 'frutas', 'cria', 3], ['frutas', 'tiktok', 'publica no', 2], ['joao', 'baixatudo', 'cuida do', 4]].map(([a, b, rel, peso]) => ({ a, b, rel, peso })) };
  }
  PAG.memoria = {
    html() {
      if (cx && cx.demo && !memoriaCache) memoriaCache = memoriaDemo();
      if (!pcLigado() && !memoriaCache) return offline();
      if (!memoriaCache) return skeleton('memoria');
      const g = memoriaCache, busca = Voz.normalizar(memoriaBusca);
      const nos = g.nos.filter(n => !busca || Voz.normalizar(n.rotulo + ' ' + n.texto).includes(busca)).sort((a, b) => (b.forca || 0) - (a.forca || 0));
      const sel = memoriaSel && g.nos.find(n => n.id === memoriaSel);
      const vizinhos = sel ? g.ligacoes.filter(l => l.a === sel.id || l.b === sel.id).map(l => ({ l, n: g.nos.find(n => n.id === (l.a === sel.id ? l.b : l.a)) })).filter(x => x.n) : [];
      return `<div class="grade">
        <section class="cartao vidro c8 rede-cartao">${cab('conexoes', 'Rede de lembranças', `<span class="linha"><span class="chip">${g.nos.length} lembranças · ${g.ligacoes.length} conexões</span>${btn('recarregar', 'Atualizar memória', 'p r', 'data-a="memoria-recarregar"')}</span>`)}
          <div class="rede" id="rede">${g.nos.length ? '<canvas id="rede-canvas"></canvas>' : vazio('memoria', 'Ainda não aprendi nada. Converse comigo e conte sobre você.')}</div>
          <div class="legenda">${Object.entries(TIPOS_MEM).filter(([k]) => g.nos.some(n => n.tipo === k)).map(([k, v]) => `<span><i class="ponto t-${k}"></i>${v[1]}</span>`).join('')}</div></section>
        <section class="cartao vidro c4">${cab('memoria', 'Lembrança', sel ? btn('apagar', 'Esquecer esta lembrança', 'p r perigo', `data-esquecer="${esc(sel.id)}"`) : '')}
          ${sel ? `<div class="col"><b class="u-fs-lg">${esc(sel.rotulo)}</b><span class="suave">${esc((TIPOS_MEM[sel.tipo] || ['', 'Outros'])[1])} · força ${Math.round(sel.forca || 1)}</span><div>${esc(sel.texto)}</div>
            ${vizinhos.length ? `<h4 class="sub">${I('conexoes', 'p')}Conexões</h4><div class="col">${vizinhos.sort((a, b) => b.l.peso - a.l.peso).map(x => `<button class="item toque gpc-u-a095d4" data-mem="${esc(x.n.id)}"><div class="meio"><b>${esc(x.n.rotulo)}</b><span>${esc(!x.l.rel || x.l.rel === 'associado' ? 'aparecem juntos' : x.l.a === sel.id ? sel.rotulo + ' ' + x.l.rel + ' ' + x.n.rotulo : x.n.rotulo + ' ' + x.l.rel + ' ' + sel.rotulo)}</span></div>${barra(Math.min(100, x.l.peso * 10), 'fina')}</button>`).join('')}</div>` : ''}</div>`
            : `<div class="suave peq">Toque em um nó da rede para inspecionar conexões.</div>`}
          <div class="col u-mt14"><div class="campo"><input id="mem-ensinar" value="${esc(memoriaRascunho)}" placeholder="Me ensine algo sobre você…" aria-label="Ensinar algo">${btn('enviar', 'Ensinar', 'p r cheio', 'data-a="ensinar"')}</div></div></section>
        <section class="cartao vidro c12">${cab('buscar', 'Todas as lembranças', btn('lixeira', 'Apagar toda a memória', 'p r perigo', 'data-a="memoria-apagar-tudo"' + (g.nos.length ? '' : ' disabled')))}
          <div class="campo u-mb10"><input id="mem-busca" value="${esc(memoriaBusca)}" placeholder="Buscar" aria-label="Buscar lembrança"></div>
          <div class="lista">${nos.map(n => `<button class="item toque ${n.id === memoriaSel ? 'sel' : ''}" data-mem="${esc(n.id)}"><div class="ico"><i class="ponto t-${esc(n.tipo)}"></i></div><div class="meio"><b>${esc(n.rotulo)}</b><span>${esc(n.texto)}</span></div></button>`).join('') || vazio('buscar', 'Nada encontrado')}</div></section>
      </div>`;
    },
    montar() {
      carregarMemoria(false);
      const b = $('#mem-busca'); if (b) b.addEventListener('input', () => { memoriaBusca = b.value; const pos = b.selectionStart; render(); const nb = $('#mem-busca'); if (nb) { nb.focus(); nb.setSelectionRange(pos, pos); } });
      const e = $('#mem-ensinar'); if (e) {
        e.addEventListener('input', () => { memoriaRascunho = e.value; });
        e.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); ensinarMemoria(); } });
      }
      desenharRede();
    }
  };
  async function ensinarMemoria() {
    const i = $('#mem-ensinar'), t = (i ? i.value : memoriaRascunho).trim(); if (!t) return;
    if (!pcLigado() || cx.demo) return erro(new Error('A memória fica no PC: ligue o PC para ensinar.'));
    if (i) i.value = '';
    memoriaRascunho = '';
    aviso('aprendeu', 'Guardando…');
    try {
      const r = await cx.pedir('memoria_ensinar', { texto: t }, { tempo: 35000 });
      if (r && r.grafo && Array.isArray(r.grafo.nos)) {
        memoriaCache = r.grafo;
        memoriaCarregadaEm = Date.now();
        gravarSnap('memoria', r.grafo);
        if (r.aprendeu && r.aprendeu.length) {
          const novo = r.grafo.nos.find(n => n.rotulo === r.aprendeu[0]);
          if (novo) memoriaSel = novo.id;
          aviso('aprendeu', 'Aprendi: ' + r.aprendeu.join(', '));
        } else {
          aviso('ok', 'Memória atualizada');
        }
        if (pagina === 'memoria') render();
        return;
      }
    } catch (e) {
      const msg = String((e && e.message) || '');
      if (!/desconhecid/i.test(msg)) {
        erro(e);
        return;
      }
    }
    const r = await perguntarIA('Guarde na memória o que eu vou contar, ligando com o que você já sabe: ' + t, false);
    memoriaCache = null; memoriaCarregadaEm = 0; gravarSnap('memoria', null); carregarMemoria(true);
    if (r && r.aprendeu && r.aprendeu.length) aviso('aprendeu', 'Aprendi: ' + r.aprendeu.join(', '));
  }
  async function apagarMemoria() {
    if (!await confirmar('lixeira', 'Apagar toda a memória?', 'O assistente esquece tudo o que aprendeu sobre você. Não dá para desfazer.')) return;
    try { await cx.pedir('memoria_apagar_tudo'); memoriaCache = null; memoriaCarregadaEm = 0; memoriaSel = null; carregarMemoria(true); aviso('ok', 'Memória apagada'); } catch (e) { erro(e); }
  }

  /* rede de lembranças: simulação de forças leve em canvas (nós se repelem, conexões puxam) */
  let redeAnim = null;
  window.addEventListener('resize', () => { if (pagina === 'memoria') { clearTimeout(desenharRede.t); desenharRede.t = setTimeout(desenharRede, 200); } });
  function desenharRede() {
    cancelAnimationFrame(redeAnim);
    const cv = $('#rede-canvas'); if (!cv || !memoriaCache) return;
    const g = memoriaCache, caixa = cv.parentElement, dpr = window.devicePixelRatio || 1;
    const W = caixa.clientWidth, H = caixa.clientHeight;
    if (W < 10 || H < 10) { redeAnim = requestAnimationFrame(desenharRede); return; }
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    const css = getComputedStyle(document.documentElement), rgb = v => css.getPropertyValue(v).trim();
    const tx = rgb('--tx'), ds = rgb('--ds');
    const cores = { pessoa: ds, preferencia: rgb('--br'), rotina: rgb('--br2'), projeto: ds, lugar: rgb('--f4'), objetivo: ds, saude: rgb('--br'), trabalho: rgb('--br2'), fato: tx };
    const ant = desenharRede.pos || {};
    const nos = g.nos.map((n, i) => {
      const a = (i / Math.max(1, g.nos.length)) * Math.PI * 2, p = ant[n.id];
      const raioInit = g.nos.length === 1 ? 0 : 0.3;
      return Object.assign({}, n, { x: p ? p.x : W / 2 + Math.cos(a) * W * raioInit, y: p ? p.y : H / 2 + Math.sin(a) * H * raioInit, vx: 0, vy: 0, r: 7 + Math.min(16, (n.forca || 1) * 1.6) });
    });
    const porId = Object.fromEntries(nos.map(n => [n.id, n]));
    const ligs = g.ligacoes.filter(l => porId[l.a] && porId[l.b]);
    // poucas lembranças: rede mais espalhada; muitas: mais compacta
    const escala = Math.max(.7, Math.min(2.2, Math.min(W, H) / 260 / Math.sqrt(Math.max(1, nos.length) / 4)));
    const forcaRep = 1400 * escala * escala;
    let passos = 0, t0 = performance.now();
    const quadro = agora => {
      if (!document.body.contains(cv)) return;
      if (passos < 320) {
        for (let k = 0; k < 2; k++) {
          for (let i = 0; i < nos.length; i++) for (let j = i + 1; j < nos.length; j++) {
            const a = nos[i], b = nos[j]; let dx = b.x - a.x, dy = b.y - a.y; const d2 = Math.max(dx * dx + dy * dy, 60), f = forcaRep / d2, d = Math.sqrt(d2);
            dx /= d; dy /= d; a.vx -= dx * f; a.vy -= dy * f; b.vx += dx * f; b.vy += dy * f;
          }
          for (const l of ligs) {
            const a = porId[l.a], b = porId[l.b], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
            const alvo = escala * (70 + 50 / Math.max(1, l.peso)), f = (d - alvo) * 0.012 * Math.min(3, .6 + l.peso * .2);
            a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
          }
          for (const n of nos) {
            n.vx += (W / 2 - n.x) * 0.002; n.vy += (H / 2 - n.y) * 0.002;
            if (n.id !== arrastando) { n.x += n.vx; n.y += n.vy; }
            n.vx *= 0.82; n.vy *= 0.82;
            n.x = Math.max(n.r + 4, Math.min(W - n.r - 4, n.x)); n.y = Math.max(n.r + 4, Math.min(H - n.r - 18, n.y));
          }
        }
        passos++;
      }
      const pulso = (Math.sin((agora - t0) / 700) + 1) / 2;
      c.clearRect(0, 0, W, H);
      for (const l of ligs) {
        const a = porId[l.a], b = porId[l.b], ativa = memoriaSel && (l.a === memoriaSel || l.b === memoriaSel);
        c.strokeStyle = `rgba(${ativa ? ds : tx}, ${ativa ? .75 : .12 + Math.min(.4, l.peso * .05)})`;
        c.lineWidth = Math.min(6, .8 + l.peso * .5); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        if (ativa) { // impulso andando pela conexão, como um sinal entre neurônios
          const t = ((agora - t0) / 1400 + (l.peso % 1)) % 1, de = l.a === memoriaSel ? a : b, para = l.a === memoriaSel ? b : a;
          c.fillStyle = `rgba(${ds}, .95)`; c.beginPath(); c.arc(de.x + (para.x - de.x) * t, de.y + (para.y - de.y) * t, 3, 0, 7); c.fill();
        }
      }
      for (const n of nos) {
        const cor = cores[n.tipo] || tx, sel = n.id === memoriaSel;
        const grad = c.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r * 2.4);
        grad.addColorStop(0, `rgba(${cor}, ${sel ? .55 : .28 + pulso * .08})`); grad.addColorStop(1, `rgba(${cor}, 0)`);
        c.fillStyle = grad; c.beginPath(); c.arc(n.x, n.y, n.r * 2.4, 0, 7); c.fill();
        c.fillStyle = `rgba(${cor}, .95)`; c.beginPath(); c.arc(n.x, n.y, n.r * (sel ? 1.15 : 1), 0, 7); c.fill();
        c.strokeStyle = `rgba(${tx}, ${sel ? .95 : .35})`; c.lineWidth = sel ? 2.5 : 1; c.stroke();
        c.fillStyle = `rgba(${tx}, ${sel ? 1 : .85})`; c.font = `${sel ? 700 : 400} 13px Calibri, Carlito, sans-serif`; c.textAlign = 'center';
        c.fillText(n.rotulo.length > 18 ? n.rotulo.slice(0, 17) + '…' : n.rotulo, n.x, n.y + n.r + 14);
      }
      desenharRede.pos = Object.fromEntries(nos.map(n => [n.id, { x: n.x, y: n.y }]));
      redeAnim = requestAnimationFrame(quadro);
    };
    let arrastando = null, moveu = false;
    const ponto = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const achar = p => nos.slice().reverse().find(n => Math.hypot(n.x - p.x, n.y - p.y) <= n.r + 8);
    cv.onpointerdown = e => { const n = achar(ponto(e)); if (n) { arrastando = n.id; moveu = false; cv.setPointerCapture(e.pointerId); } };
    cv.onpointermove = e => { if (!arrastando) return; const p = ponto(e), n = porId[arrastando]; n.x = p.x; n.y = p.y; moveu = true; passos = Math.min(passos, 200); };
    cv.onpointerup = e => {
      const id = arrastando; arrastando = null;
      if (id && !moveu) { memoriaSel = memoriaSel === id ? null : id; render(); }
      else if (!id) { const n = achar(ponto(e)); if (!n && memoriaSel) { memoriaSel = null; render(); } }
    };
    redeAnim = requestAnimationFrame(quadro);
  }

  /* ------------------------------------------------------------------ Ajustes: trava */
  let bioSuportada = { verificado: false, ok: false };
  function cartaoTrava() {
    const ativa = Trava.ativa(), bio = Trava.temBiometria();
    const ch = (attr, on, ic, txt, extra) => `<div class="linha sep u-py6"><span class="linha">${I(ic)}${esc(txt)}</span><button class="chave ${on ? 'on' : ''}" ${attr} role="switch" aria-checked="${!!on}" aria-label="${esc(txt)}" ${extra || ''}></button></div>`;
    return `<section class="cartao vidro c6">${cab('trava', 'Trava do app')}
      ${ch('data-a="' + (ativa ? 'trava-desativar' : 'trava-ativar') + '"', ativa, 'pin', 'Pedir PIN para abrir')}
      ${ativa ? `
        ${ch('data-a="trava-bio"', bio, icBio(), nomeBio(), bioSuportada.verificado && !bioSuportada.ok && !bio ? 'disabled' : '')}
        ${ch('data-pref="travaAcoes"', prefs.travaAcoes, 'seguranca', 'Confirmar ações perigosas')}
        <div class="campo u-mt8">${I('uptime', 'p')}<select id="trava-tempo" aria-label="Travar de novo após">
          ${[[0, 'Travar ao sair do app'], [1, 'Travar após 1 min fora'], [5, 'Travar após 5 min fora'], [15, 'Travar após 15 min fora']].map(o => `<option value="${o[0]}" ${+prefs.travaTempo === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></div>
        <div class="linha u-end u-mt10">${btn('pin', 'Trocar PIN', '', 'data-a="trava-pin"')}</div>
        ${bio ? `<div class="linha peq suave u-mt6">${I('info', 'p')}${Trava.modoBiometria() === 'prf' ? 'A biometria protege a chave dos dados (proteção máxima).' : 'Neste aparelho a biometria funciona como porta de entrada; o PIN protege a chave dos dados.'}</div>` : ''}`
        : `<div class="linha peq suave u-mt6">${I('info', 'p')}Com a trava, o código do PC e a conversa ficam criptografados neste aparelho.</div>`}
      ${ch('data-pref="confirmacaoDupla"', prefs.confirmacaoDupla, 'seguranca', 'Confirmação dupla (Modo Assistivo)')}
    </section>`;
  }

  /* ------------------------------------------------------------------ Ajustes: avisos no celular */
  let avisos = { carregado: false, inscricao: null, prefs: null, cadastrado: false };
  const instaladoComoApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const suportaAvisos = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  async function carregarAvisos() {
    avisos.carregado = true;
    if (!suportaAvisos() || cx && cx.demo) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      avisos.inscricao = await reg.pushManager.getSubscription();
      if (avisos.inscricao && pcLigado()) {
        const r = await cx.pedir('avisos_situacao', { endpoint: avisos.inscricao.endpoint });
        avisos.cadastrado = r.cadastrado; avisos.prefs = r.prefs;
      }
    } catch (e) { }
    if (pagina === 'ajustes') render();
  }
  function cartaoAvisos() {
    let corpo;
    const ativo = !!(avisos.inscricao && (avisos.cadastrado || !pcLigado()));
    if (cx && cx.demo) corpo = `<span class="suave peq">Indisponível na demonstração.</span>`;
    else if (!suportaAvisos()) corpo = `<div class="linha peq suave">${I('info', 'p')}${ehApple ? 'No iPhone, instale o app na Tela de Início (Compartilhar > Adicionar à Tela de Início) e abra por lá para receber avisos.' : 'Este navegador não suporta avisos.'}</div>`;
    else if (ehApple && !instaladoComoApp()) corpo = `<div class="linha peq suave">${I('info', 'p')}No iPhone, os avisos só funcionam pelo app instalado na Tela de Início.</div>`;
    else {
      const pr = avisos.prefs || { alertas: true, energia: true, resumo: false, hora_resumo: 9 };
      const ch = (k, ic, txt) => `<div class="linha sep u-py6"><span class="linha">${I(ic)}${esc(txt)}</span><button class="chave ${pr[k] ? 'on' : ''}" data-aviso-pref="${k}" role="switch" aria-checked="${!!pr[k]}" aria-label="${esc(txt)}" ${ativo ? '' : 'disabled'}></button></div>`;
      corpo = `<div class="linha sep u-py6"><span class="linha">${I(ativo ? 'avisos' : 'avisos_off')}Avisos neste aparelho</span>
          <button class="chave ${ativo ? 'on' : ''}" data-a="${ativo ? 'avisos-desligar' : 'avisos-ligar'}" role="switch" aria-checked="${ativo}" aria-label="Avisos neste aparelho"></button></div>
        ${ch('alertas', 'alerta', 'Alertas de saúde')}${ch('energia', 'energia', 'Ligou, desligou ou caiu')}${ch('resumo', 'relatorio', 'Resumo diário')}
        ${pr.resumo && ativo ? `<div class="campo u-mt6">${I('uptime', 'p')}<select id="aviso-hora" aria-label="Hora do resumo">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${pr.hora_resumo === h ? 'selected' : ''}>Resumo às ${String(h).padStart(2, '0')}:00</option>`).join('')}</select></div>` : ''}
        ${ativo ? `<div class="linha u-end u-mt10">${btn('aviso_teste', 'Enviar aviso de teste', '', 'data-a="aviso-teste"')}</div>` : ''}
        ${!pcLigado() ? `<div class="linha peq suave u-mt6">${I('info', 'p')}Ligue o PC para mudar os avisos.</div>` : ''}`;
    }
    return `<section class="cartao vidro c6">${cab('avisos', 'Avisos no celular')}${corpo}</section>`;
  }
  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const deB64url = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)), c => c.charCodeAt(0));
  function nomeAparelho() { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Navegador'; }
  async function ligarAvisos() {
    if (!pcLigado()) return aviso('alerta', 'Ligue o PC para ativar os avisos');
    const info = await buscarInfo(true);
    if (!info || !info.vapid) return erro(new Error('Atualize o agente do PC para usar avisos'));
    if (await Notification.requestPermission() !== 'granted') return erro(new Error('Permita as notificações para este app nas configurações do aparelho'));
    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      const chave = sub && sub.options && sub.options.applicationServerKey ? b64url(sub.options.applicationServerKey) : null;
      if (sub && chave && chave !== info.vapid) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: deB64url(info.vapid) });
      const r = await cx.pedir('avisos_registrar', { assinatura: sub.toJSON(), aparelho: nomeAparelho() });
      if (r && r.erro) throw new Error(r.erro);
      avisos.inscricao = sub; avisos.cadastrado = true; avisos.prefs = null;
      await carregarAvisos();
      aviso('avisos', 'Avisos ligados');
    } catch (e) { erro(e); }
  }
  async function desligarAvisos() {
    try {
      const sub = avisos.inscricao;
      if (sub && pcLigado()) await cx.pedir('avisos_remover', { endpoint: sub.endpoint }).catch(() => { });
      if (sub) await sub.unsubscribe();
      avisos = { carregado: true, inscricao: null, prefs: null, cadastrado: false };
      render(); aviso('avisos_off', 'Avisos desligados');
    } catch (e) { erro(e); }
  }
  async function mudarPrefAviso(k, v) {
    if (!avisos.inscricao || !pcLigado()) return;
    const pr = Object.assign({}, avisos.prefs || {}); pr[k] = v;
    try { const r = await cx.pedir('avisos_prefs', { endpoint: avisos.inscricao.endpoint, prefs: pr }); avisos.prefs = r.prefs; render(); } catch (e) { erro(e); }
  }

  /* ------------------------------------------------------------------ Ajustes: ponte ESP32 */
  function cartaoPonte() {
    const e = cx && cx.esp, android = e && e.tipo === 'android';
    return `<section class="cartao vidro c6">${cab('ponte', 'Ponte de ligação', `<span class="chip">${android ? I('android', 'p') : ''}${espOnline() ? 'online' : 'offline'}${e && e.versao ? ' · ' + esc(String(e.versao).replace(/^android-/, 'v')) : ''}</span>`)}
      <div class="col peq"><span class="suave">Aparelho que fica em casa e liga o PC desligado: a placa ESP32 (aperta o botão) ou um celular Android antigo (manda o Wake-on-LAN).</span>
      ${e && e.aviso ? `<div class="linha">${I('info', 'p')}${esc(e.aviso)}</div>` : ''}
      <div class="linha gpc-u-2ae29d">
        ${btn('android', 'Instalar no Celular via USB', '', 'data-a="ponte-instalar-usb"')}
        ${btn('codigo', 'Copiar código da ponte', '', 'data-a="ponte-codigo"')}
        ${btn('firmware', 'Atualizar a placa ESP32', '', 'data-a="ponte-firmware"' + (espOnline() && !android ? '' : ' disabled'))}
        ${btn('android', 'Manual do Android', '', 'data-a="ponte-android"')}
        ${btn('ponte_config', 'Configurar a placa ESP32', '', 'data-a="ponte-config"')}
      </div></div></section>`;
  }
  const servidorLocal = () => !!(par && /^(127\.0\.0\.1|localhost)$/i.test(par.h || ''));

  let folhaConectarAtiva = false;
  async function folhaConectarCelular() {
    folhaConectarAtiva = true;
    let codigo = '';
    let link = '';
    if (par) {
      try {
        const obj = { v: 1, d: par.d, n: par.n, h: par.h, p: par.p || 8884, w: par.w || '/mqtt', u: par.u || '', s: par.s || '', k: par.k, t: par.t !== false, o: par.o || 8883 };
        const str = unescape(encodeURIComponent(JSON.stringify(obj)));
        codigo = btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      } catch (e) { }
    }

    async function buscarDadosConexao(garantir) {
      const url = '/api/local' + (garantir ? '?garantir=1' : '') + (garantir ? '&' : '?') + 't=' + Date.now();
      try {
        const r = await (await fetch(url, { cache: 'no-store' })).json();
        if (r.codigo) codigo = r.codigo;
        if (r.link) link = r.link;
      } catch (e) { }
      if (!link && codigo) {
        const base = location.href.split('#')[0].split('?')[0];
        link = base + '#par=' + codigo;
      }
    }

    // Busca dados imediatamente e em seguida valida/garante túnel ativo
    await buscarDadosConexao(false);

    const qrImg = link ? ('/api/qr?t=' + encodeURIComponent(link) + '&v=' + Date.now()) : ('img/qrcode_celular.png?v=' + Date.now());

    const pFolha = folha(`
      <div class="linha sep u-mb12">
        <span class="linha"><span class="titulo-folha">${I('qrcode', 'g')}</span><h3>Conectar Celular</h3></span>
        ${btn('confirmar', 'Pronto', 'r cheio', 'data-folha="ok"')}
      </div>
      <div class="col u-tc u-items-center">
        <div id="qr-box-container" class="u-qr-card">
          <img id="qr-img-tag" src="${qrImg}" alt="QR Code Conectar Celular" class="u-qr-img">
        </div>
        <p class="suave peq u-mb14-lh">Aponte a <b>câmera do seu iPhone 16</b> ou <b>Android</b> para este QR Code para conectar e controlar o PC imediatamente.</p>
        
        <div class="u-w100 u-tl u-mb10">
          <span class="rotulo-campo peq suave">Link direto (copiar e abrir no celular)</span>
          <div class="campo u-mt4">
            <input class="gpc-u-267805" readonly value="${esc(link)}" id="qr-input-link" aria-label="Link de conexão">
            ${btn('copiar', 'Copiar', 'p r cheio', 'id="bt-copiar-link"')}
          </div>
        </div>

        <div class="u-w100 u-tl">
          <span class="rotulo-campo peq suave">Código de pareamento manual</span>
          <div class="campo u-mt4">
            <input class="gpc-u-b65790" readonly value="${esc(codigo)}" id="qr-input-cod" aria-label="Código de pareamento">
            ${btn('copiar', 'Copiar', 'p r', 'id="bt-copiar-cod"')}
          </div>
        </div>

        <div class="linha u-g8 u-w100 u-mt14">
          ${btn('ponte', 'Ligar / Conectar Ponte USB', 'p r cheio u-f1', 'id="bt-ligar-ponte"')}
          ${btn('nuvem', 'Atualizar QR Code & Rota', 'p r u-f1', 'id="bt-atualizar-servidor"')}
        </div>

        <div class="col peq suave gpc-u-d8306d">
          <b class="u-col-txt">Dica para iPhone (virar app na tela):</b>
          <span>1. Abra o link no <b>Safari</b>.</span>
          <span>2. Toque em <b>Compartilhar</b> (ícone do quadrado com seta para cima).</span>
          <span>3. Selecione <b>"Adicionar à Tela de Início"</b>.</span>
        </div>
      </div>
    `, raiz => {
      const imgInit = raiz.querySelector('#qr-img-tag');
      if (imgInit && link) {
        imgInit.addEventListener('error', () => {
          imgInit.src = '/api/qr?t=' + encodeURIComponent(link);
        }, { once: true });
      }
      function aplicarDados(novoLink, novoCod) {
        const inpL = raiz.querySelector('#qr-input-link');
        const inpC = raiz.querySelector('#qr-input-cod');
        const imgTag = raiz.querySelector('#qr-img-tag');
        if (inpL && novoLink) inpL.value = novoLink;
        if (inpC && novoCod) inpC.value = novoCod;
        if (imgTag && novoLink) {
          imgTag.src = '/api/qr?t=' + encodeURIComponent(novoLink) + '&v=' + Date.now();
        }
      }

      async function revalidarModal() {
        await buscarDadosConexao(true);
        aplicarDados(link, codigo);
      }

      // Revalida em segundo plano logo após abrir
      setTimeout(revalidarModal, 300);

      const bL = raiz.querySelector('#bt-copiar-link');
      if (bL) bL.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(link); aviso('copiar', 'Link copiado!'); } catch (e) {
          const inp = raiz.querySelector('#qr-input-link'); if (inp) { inp.select(); document.execCommand('copy'); aviso('copiar', 'Link copiado!'); }
        }
      });
      const bC = raiz.querySelector('#bt-copiar-cod');
      if (bC) bC.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(codigo); aviso('copiar', 'Código copiado!'); } catch (e) {
          const inp = raiz.querySelector('#qr-input-cod'); if (inp) { inp.select(); document.execCommand('copy'); aviso('copiar', 'Código copiado!'); }
        }
      });
      const bPonte = raiz.querySelector('#bt-ligar-ponte');
      if (bPonte) bPonte.addEventListener('click', async () => {
        try {
          aviso('ponte', 'Verificando e ligando ponte no celular USB...');
          const hdrPonte = typeof window.gpcAuthHeaders === 'function'
            ? window.gpcAuthHeaders({ 'Content-Type': 'application/json' })
            : { 'Content-Type': 'application/json' };
          const r = await (await fetch('/api/ponte/instalar', { method: 'POST', headers: hdrPonte, body: JSON.stringify({}) })).json();
          if (r.erro) throw new Error(r.erro);
          aviso('ok', 'Ponte USB ligada com sucesso!');
        } catch (e) { aviso('alerta', e.message || 'Falha ao ligar ponte USB'); }
      });
      const bSrv = raiz.querySelector('#bt-atualizar-servidor');
      if (bSrv) bSrv.addEventListener('click', async () => {
        try {
          aviso('nuvem', 'Garantindo túnel ativo e gerando novo QR Code...');
          bSrv.disabled = true;
          await buscarDadosConexao(true);
          aplicarDados(link, codigo);
          aviso('ok', 'QR Code e rota sincronizados!');
        } catch (e) {
          aviso('alerta', e.message || 'Falha ao sincronizar servidor');
        } finally {
          bSrv.disabled = false;
        }
      });
    }, 'media');

    try {
      await pFolha;
    } finally {
      folhaConectarAtiva = false;
      // Ao fechar a folha, revalida em segundo plano para a próxima abertura estar 100% pronta
      buscarDadosConexao(false).catch(() => {});
    }
  }

  async function folhaDiagnosticoRecursos() {
    if (!pcLigado()) {
      return aviso('alerta', 'O PC precisa estar ligado para ver o diagnóstico de recursos.');
    }

    aviso('ram', 'Carregando diagnóstico de processos…', 1500);

    let diag = null;
    try {
      diag = await cx.pedir('diagnostico_recursos', {}, { tempo: 15000 });
    } catch (e) {
      return erro('Não foi possível obter os dados de diagnóstico: ' + (e.message || e));
    }

    if (!diag || !diag.processos) {
      return aviso('alerta', 'Nenhum dado de diagnóstico retornado.');
    }

    function renderConteudo(d, raiz) {
      const ram = d.ram || {};
      const cpu = d.cpu || {};
      const procs = d.processos || [];

      const html = `
        <div class="linha sep u-mb12 u-items-start">
          <div class="linha u-g10">
            <div class="titulo-folha">${I('ram')}</div>
            <div>
              <h3 class="u-m0 u-fs-md">Diagnóstico de Recursos & Memória</h3>
              <span class="suave peq">Consumo detalhado de memória RAM e processador com sugestões inteligentes.</span>
            </div>
          </div>
          <button class="bt" data-folha-fechar="sim" aria-label="Fechar">${I('cancelar')}</button>
        </div>

        <div class="banner-otimizacao">
          <div class="col gpc-u-443efd">
            <div class="linha u-g8 u-wrap">
              <b>Uso Total de RAM:</b>
              <span class="chip on gpc-u-c5fae6">${ram.pct}%</span>
              <span class="suave peq">(${bytes(ram.usada)} de ${bytes(ram.total)})</span>
            </div>
            ${barra(ram.pct, 'fina')}
            <div class="linha peq suave gpc-u-4aabe1">
              <span>Disponível: <b>${bytes(ram.livre)}</b></span>
              <span>Uso do Processador: <b>${cpu.pct}%</b></span>
            </div>
          </div>
          <div>
            <button class="bt cheio gpc-u-f17001" id="bt-otimizar-ram">
              ${I('energia', 'p')}<span>Otimizar & Liberar RAM</span>
            </button>
          </div>
        </div>

        <div class="linha sep gpc-u-55c2f8">
          <b class="peq">Softwares que mais consomem Recursos (${procs.length})</b>
          <div class="chips u-g6">
            <span class="badge-seguro">🟢 Seguro fechar</span>
            <span class="badge-atencao">🟡 Cuidado: Utilitário</span>
            <span class="badge-sistema">🔴 Sistema Windows</span>
          </div>
        </div>

        <div class="lista proc-diag-lista">
          ${procs.map((p) => {
            const badgeClass = p.categoria === 'sistema' ? 'badge-sistema' : p.categoria === 'atencao' ? 'badge-atencao' : 'badge-seguro';
            const sugestaoClass = p.categoria;
            const ehSeguro = p.pode_encerrar;

            return `
              <div class="item proc-diag-item">
                <div class="proc-diag-topo">
                  <div class="proc-diag-cab">
                    <div class="proc-diag-titulo-linha">
                      <b class="proc-diag-nome">${esc(p.nome)}</b>
                      <span class="${badgeClass} proc-diag-badge">${esc(p.badge)}</span>
                    </div>
                    <span class="proc-diag-exe">(${esc(p.nome_exe)}${p.pids.length > 1 ? ` · ${p.pids.length} instâncias` : ''})</span>
                  </div>
                  <div class="proc-diag-met">
                    <div class="proc-diag-nums">
                      <div class="gpc-u-48dfc2">${bytes(p.mem)}</div>
                      <div class="peq suave">${p.mem_pct}% RAM · ${p.cpu}% CPU</div>
                    </div>
                    ${ehSeguro ? `
                      <button class="bt p gpc-u-a2e3a7" data-encerrar-nome="${esc(p.nome_exe)}" data-encerrar-titulo="${esc(p.nome)}" data-pids="${p.pids.join(',')}">
                        ${I('cancelar', 'p')}<span>Encerrar</span>
                      </button>
                    ` : ''}
                  </div>
                </div>
                <div class="sugestao-box ${sugestaoClass}">
                  <b>Sugestão do sistema:</b> ${esc(p.sugestao)}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;

      raiz.innerHTML = html;

      const btFechar = raiz.querySelector('[data-folha-fechar]');
      if (btFechar) btFechar.addEventListener('click', () => fecharFolha(true));

      const btOtimizar = raiz.querySelector('#bt-otimizar-ram');
      if (btOtimizar) {
        btOtimizar.addEventListener('click', async () => {
          btOtimizar.disabled = true;
          btOtimizar.innerHTML = '<span>Otimizando…</span>';
          try {
            const res = await cx.pedir('liberar_memoria', {}, { tempo: 10000 });
            if (res && res.ok) {
              const libMb = (res.liberado_bytes / (1024 * 1024)).toFixed(0);
              aviso('ok', `Memória otimizada! ${libMb > 0 ? libMb + ' MB' : 'Vários MB'} de RAM liberados.`);
              const novoDiag = await cx.pedir('diagnostico_recursos', {}, { tempo: 10000 });
              if (novoDiag) renderConteudo(novoDiag, raiz);
            } else {
              erro(res && res.erro ? res.erro : 'Não foi possível otimizar a memória.');
              btOtimizar.disabled = false;
              btOtimizar.innerHTML = `${I('energia', 'p')}<span>Otimizar & Liberar RAM</span>`;
            }
          } catch (err) {
            erro('Erro ao liberar memória: ' + (err.message || err));
            btOtimizar.disabled = false;
            btOtimizar.innerHTML = `${I('energia', 'p')}<span>Otimizar & Liberar RAM</span>`;
          }
        });
      }

      raiz.querySelectorAll('[data-encerrar-nome]').forEach(b => {
        b.addEventListener('click', async () => {
          const nomeExe = b.getAttribute('data-encerrar-nome');
          const titulo = b.getAttribute('data-encerrar-titulo');
          const pids = (b.getAttribute('data-pids') || '').split(',').filter(Boolean);

          const ok = await perguntar('cancelar', `Deseja encerrar ${titulo}?`, `Isso vai fechar o processo (${nomeExe}) imediatamente. Dados não salvos nele podem ser perdidos.`);
          if (!ok) return;

          b.disabled = true;
          try {
            const res = await cx.pedir('encerrar', { nome: nomeExe, pids: pids }, { tempo: 10000 });
            if (res && !res.erro) {
              aviso('ok', `${titulo} foi encerrado com sucesso.`);
              const novoDiag = await cx.pedir('diagnostico_recursos', {}, { tempo: 10000 });
              if (novoDiag) renderConteudo(novoDiag, raiz);
            } else {
              erro(res && res.erro ? res.erro : 'Falha ao encerrar processo.');
              b.disabled = false;
            }
          } catch (err) {
            erro('Erro ao encerrar: ' + (err.message || err));
            b.disabled = false;
          }
        });
      });
    }

    folha('<div id="area-diagnostico-recursos"></div>', raiz => {
      const area = raiz.querySelector('#area-diagnostico-recursos');
      if (area) renderConteudo(diag, area);
    }, 'larga');
  }

  async function folhaPonteInstalarUSB() {
    if (!pcLigado()) {
      return aviso('alerta', 'O PC precisa estar ligado para instalar a ponte no celular.');
    }

    aviso('android', 'Procurando celulares conectados via USB ou Wi-Fi…', 2000);

    let res = null;
    try {
      if (window.location.protocol.startsWith('http')) {
        try {
          const hdrDisp = typeof window.gpcAuthHeaders === 'function' ? window.gpcAuthHeaders() : {};
          const r = await fetch('/api/ponte/dispositivos', { headers: hdrDisp });
          if (r.ok) res = await r.json();
        } catch (_) {}
      }
      if (!res || !res.aparelhos) {
        res = await cx.pedir('ponte_dispositivos', {}, { tempo: 10000 });
      }
    } catch (e) {
      return erro('Erro ao buscar celulares: ' + (e.message || e));
    }

    const aparelhos = (res && res.aparelhos) || [];

    if (!aparelhos.length) {
      return folha(`
        <div class="grande">
          <div class="ico">${I('android')}</div>
          <h3>Nenhum Celular Conectado</h3>
          <div class="suave peq gpc-u-c18ae5">
            Não foi encontrado nenhum celular Android via USB ou Wi-Fi.<br><br>
            <b>Como conectar:</b><br>
            1. Conecte o celular Android ao PC pelo <b>cabo USB</b>.<br>
            2. Ative a <b>Depuração USB</b> em <i>Configurações &gt; Opções do Desenvolvedor</i> no Android.<br>
            3. Se aparecer na tela do celular, marque <b>"Sempre permitir a partir deste computador"</b> e toque em OK.
          </div>
        </div>
        <div class="acoes">
          ${btn('cancelar', 'Fechar', 'g r cheio', 'data-folha-fechar="sim"')}
        </div>
      `, raiz => {
        const bF = raiz.querySelector('[data-folha-fechar]');
        if (bF) bF.addEventListener('click', () => fecharFolha(false));
      });
    }

    let selecionado = aparelhos[0].id;
    const listaHtml = aparelhos.map((a, idx) => `
      <label class="item gpc-u-8011c5">
        <input class="gpc-u-593c77" type="radio" name="aparelho-ponte" value="${esc(a.id)}" ${idx === 0 ? 'checked' : ''}>
        <div class="ico gpc-u-216f28">${I('android')}</div>
        <div class="meio">
          <b>${esc(a.nome)}</b>
          <div class="suave peq">${esc(a.id)} · <span class="badge-seguro">${esc(a.conexao)}</span></div>
        </div>
      </label>
    `).join('');

    folha(`
      <div class="linha sep u-mb12 u-items-start">
        <div class="linha u-g10">
          <div class="titulo-folha">${I('android')}</div>
          <div>
            <h3 class="u-m0 u-fs-md">Instalar Ponte no Celular</h3>
            <span class="suave peq">Configure este celular para ligar seu PC à distância via Wake-on-LAN.</span>
          </div>
        </div>
        <button class="bt" data-folha-fechar="sim" aria-label="Fechar">${I('cancelar')}</button>
      </div>

      <div class="col u-g12">
        <div class="sugestao-box seguro u-lh145">
          <b>O que isso faz:</b> O sistema copia o script da ponte e o código criptografado do PC para o celular via conexão USB/ADB e aciona o <b>Termux</b> para que ele fique ouvindo os comandos de ligar enviados pelo seu iPhone.
        </div>

        <b class="peq">Escolha o celular conectado:</b>
        <div class="lista">${listaHtml}</div>

        <div class="linha peq suave gpc-u-954f91">
          ${I('info', 'p')}<span><b>Importante:</b> Desbloqueie a tela do celular Android antes de confirmar.</span>
        </div>
      </div>

      <div class="acoes u-mt16">
        ${btn('cancelar', 'Cancelar (Não instalar)', 'g r', 'data-folha-fechar="sim"')}
        <button class="bt g r cheio gpc-u-35ecb1" id="bt-confirmar-instalacao-ponte">
          ${I('confirmar', 'p')}<span>Confirmar e Instalar</span>
        </button>
      </div>
    `, raiz => {
      const bFechar = raiz.querySelectorAll('[data-folha-fechar]');
      bFechar.forEach(b => b.addEventListener('click', () => fecharFolha(false)));

      const radios = raiz.querySelectorAll('input[name="aparelho-ponte"]');
      radios.forEach(r => r.addEventListener('change', () => { selecionado = r.value; }));

      const btConfirmar = raiz.querySelector('#bt-confirmar-instalacao-ponte');
      if (btConfirmar) {
        btConfirmar.addEventListener('click', async () => {
          const ap = aparelhos.find(x => x.id === selecionado) || aparelhos[0];
          btConfirmar.disabled = true;
          btConfirmar.innerHTML = '<span>Instalando no celular…</span>';

          try {
            let resInst = null;
            if (window.location.protocol.startsWith('http')) {
              try {
                const hdrInst = typeof window.gpcAuthHeaders === 'function'
                  ? window.gpcAuthHeaders({ 'Content-Type': 'application/json' })
                  : { 'Content-Type': 'application/json' };
                const postR = await fetch('/api/ponte/instalar', {
                  method: 'POST',
                  headers: hdrInst,
                  body: JSON.stringify({ id: ap.id })
                });
                if (postR.ok) resInst = await postR.json();
              } catch (_) {}
            }
            if (!resInst) {
              resInst = await cx.pedir('ponte_instalar_usb', { id: ap.id }, { tempo: 25000 });
            }

            if (resInst && resInst.ok) {
              fecharFolha(true);
              aviso('ok', `Ponte enviada com sucesso para ${ap.nome}! Em instantes o status mudará para Online.`, 7000);
            } else {
              erro(resInst && resInst.erro ? resInst.erro : 'Falha na instalação da ponte.');
              btConfirmar.disabled = false;
              btConfirmar.innerHTML = `${I('confirmar', 'p')}<span>Confirmar e Instalar</span>`;
            }
          } catch (err) {
            erro('Erro ao instalar: ' + (err.message || err));
            btConfirmar.disabled = false;
            btConfirmar.innerHTML = `${I('confirmar', 'p')}<span>Confirmar e Instalar</span>`;
          }
        });
      }
    }, 'media');
  }

  function folhaPonteAndroid() {
    const passos = [
      ['celular', 'Use um Android que fique <b>em casa</b>, ligado no carregador e no mesmo Wi-Fi do PC. Pode ser um aparelho antigo.'],
      ['baixar', 'Instale o app <b>Termux</b> e o <b>Termux:Boot</b> pela loja <b>F-Droid</b> (a versão da Play Store está desatualizada).'],
      ['pasta', 'Ligue o Android no PC pelo cabo USB (modo "Transferência de arquivos") e copie <b>GERENCIADOR PC\\android\\instalar_ponte.sh</b> para a pasta <b>Download</b> do celular.'],
      ['teclado', 'Abra o Termux e digite <b>termux-setup-storage</b> (toque em Permitir). Depois: <b>bash ~/storage/downloads/instalar_ponte.sh</b>'],
      ['codigo', 'Quando pedir, cole o <b>código da ponte</b> (botão abaixo; mande para o Android por e-mail ou WhatsApp para você mesmo).'],
      ['bateria', 'Em Configurações do Android > Apps > Termux > Bateria, escolha <b>Sem restrições</b>. Abra o Termux:Boot uma vez.'],
      ['ok', 'Em até 1 minuto o ícone da ponte acende aqui. Teste desligando o PC e tocando em Ligar.']];
    folha(`<div class="grande"><div class="ico">${I('android')}</div><h3>Ponte com celular Android</h3>
        <div class="suave">O iPhone (ou qualquer celular) manda "ligar" pela internet, e o Android em casa acorda o PC pela rede com Wake-on-LAN.</div></div>
      ${servidorLocal() ? `<div class="alerta u-mt14">${I('alerta')}<div>Seu servidor atual (<b>${esc(par.h)}</b>) só funciona dentro deste PC: quando o PC desliga, ele desliga junto. Para ligar à distância, configure um servidor na internet (ex.: HiveMQ Cloud, grátis) em <b>localhost:8765/configurar</b> e pareie de novo.</div></div>` : ''}
      <div class="col u-mt14">${passos.map((p, i) => `<div class="item"><div class="ico">${I(p[0])}</div><div class="u-f1-min0">${i + 1}. ${p[1]}</div></div>`).join('')}</div>
      <div class="linha peq suave u-mt12">${I('info', 'p')}O Wake-on-LAN precisa estar ativo na BIOS do PC ("Wake on LAN" ou "Power on by PCI-E") e o PC ligado por cabo de rede.</div>
      <div class="acoes">${btn('codigo', 'Copiar código da ponte', 'g r', 'data-a="ponte-codigo"')}${btn('ok', 'Pronto', 'g r cheio', 'data-folha="ok"')}</div>`);
  }
  function codigoPonte() {
    if (!par || !cx || !cx.espHex) throw new Error('Pareie com o PC primeiro');
    const d = { v: 1, h: par.h, o: par.o || (infoPC && infoPC.porta_tls) || 8883, u: par.u, s: par.s, d: par.d, k: cx.espHex, m: (infoPC && infoPC.mac_pc) || '', t: par.t !== false };
    return b64url(new TextEncoder().encode(JSON.stringify(d)));
  }
  async function copiarCodigoPonte() {
    try {
      const c = codigoPonte();
      try { await navigator.clipboard.writeText(c); aviso('codigo', 'Código da ponte copiado'); }
      catch (e) { await folha(`<div class="grande"><div class="ico">${I('codigo')}</div><h3>Código da ponte</h3></div><textarea class="campo gpc-u-4bb900" readonly>${esc(c)}</textarea><div class="acoes">${btn('ok', 'Fechar', 'g r cheio', 'data-folha="ok"')}</div>`); }
      if (!(infoPC && infoPC.mac_pc)) aviso('info', 'Sem o endereço da placa de rede: o Wake-on-LAN fica desligado na ponte. Abra Ajustes com o PC ligado.', 6000);
    } catch (e) { erro(e); }
  }
  function folhaPonte() {
    const passos = [
      ['ligar', 'Ligue a placa na tomada. Na primeira vez (ou segurando o botão BOOT por 5 segundos) ela cria a rede Wi-Fi <b>GerenciadorPC-Ponte</b>.'],
      ['codigo', 'Copie o código da ponte no botão abaixo.'],
      ['wifi', 'Nas configurações de Wi-Fi do celular, conecte em <b>GerenciadorPC-Ponte</b> (senha <b>gerenciador</b>).'],
      ['site', 'A página da ponte abre sozinha. Se não abrir, acesse <b>192.168.4.1</b>.'],
      ['ponte_config', 'Escolha o Wi-Fi da sua casa, digite a senha, cole o código e toque em salvar.'],
      ['ok', 'Volte para o Wi-Fi de casa. Em até 1 minuto o ícone da ponte acende aqui.']];
    folha(`<div class="grande"><div class="ico">${I('ponte_config')}</div><h3>Configurar a ponte</h3></div>
      <div class="col u-mt14">${passos.map((p, i) => `<div class="item"><div class="ico">${I(p[0])}</div><div class="u-f1-min0">${i + 1}. ${p[1]}</div></div>`).join('')}</div>
      <div class="acoes">${btn('codigo', 'Copiar código da ponte', 'g r', 'data-a="ponte-codigo"')}${btn('ok', 'Pronto', 'g r cheio', 'data-folha="ok"')}</div>`);
  }
  async function atualizarPonte() {
    if (location.protocol !== 'https:') return erro(new Error('Use o painel publicado (https) para atualizar a ponte.'));
    try {
      const r = await fetch('firmware/ponte.json', { cache: 'no-store' });
      if (!r.ok) return erro(new Error('Nenhum firmware publicado em firmware/ponte.json (veja o guia).'));
      const info = await r.json(), atual = cx.esp && cx.esp.versao;
      if (atual && atual === info.versao && !await perguntar('firmware', 'A ponte já está na versão ' + atual, 'Enviar de novo mesmo assim?')) return;
      if (atual !== info.versao && !await confirmar('firmware', 'Atualizar a ponte para ' + info.versao + '?', 'A placa reinicia sozinha em cerca de 1 minuto. Não tire da tomada.')) return;
      const bin = await (await fetch('firmware/' + info.arquivo, { cache: 'no-store' })).arrayBuffer();
      const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bin)), x => x.toString(16).padStart(2, '0')).join('');
      if (info.sha256 && sha !== info.sha256) throw new Error('O arquivo do firmware não confere. Publique de novo.');
      await cx.comandoEsp('atualizar', { url: new URL('firmware/' + info.arquivo, location.href).href, sha256: sha, tamanho: bin.byteLength });
      aviso('firmware', 'Atualização enviada para a ponte', 6000);
    } catch (e) { erro(e); }
  }

  /* ------------------------------------------------------------------ Ajustes: atualização do agente */
  let atualizacao = null;
  function cartaoAtualizacao() {
    const a = atualizacao, i = infoPC;
    return `<section class="cartao vidro c12">${cab('atualizar_agente', 'Atualização')}
      <div class="col"><div class="linha sep"><span class="suave">Painel</span><b>${VERSAO}</b></div>
      <div class="linha sep"><span class="suave">Agente do PC</span><b>${esc(i && i.versao_agente || '—')}${i && i.exe ? ' · .exe' : ''}</b></div>
      ${a ? `<div class="linha sep"><span class="suave">Publicada</span><b>${esc(a.disponivel || '—')}</b></div>
        ${a.notas ? `<span class="suave peq">${esc(a.notas)}</span>` : ''}${a.aviso || a.erro ? `<div class="linha peq suave">${I('info', 'p')}${esc(a.aviso || a.erro)}</div>` : ''}` : ''}
      <div class="linha gpc-u-177c6f">${btn('recarregar', 'Procurar atualização', '', 'data-a="agente-verificar"' + (pcLigado() ? '' : ' disabled'))}
        ${a && a.pode_atualizar ? btn('atualizar_agente', 'Atualizar agora', 'cheio', 'data-a="agente-atualizar"') : ''}</div></div></section>`;
  }

  function telaBoasVindas() {
    const forcarRemoto = new URLSearchParams(location.search).get('remoto') === '1';
    const local = !forcarRemoto && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    return `<section class="boas-vindas vidro">
      <div class="bv-icone">${I('trava', 'g')}</div>
      <h2 class="bv-titulo">Conecte ao seu <em>PC</em></h2>
      <span class="suave peq">${local ? 'O agente ainda não foi configurado neste computador.' : 'Cole o código de pareamento gerado no PC (ou escaneie o QR Code) para controlar tudo em tempo real com criptografia AES-256.'}</span>
      ${local ? `<a class="bt cheio texto gpc-u-02ffb5" href="/configurar">${I('ajustes')}<span>Configurar agora</span></a>` : `
      <textarea class="campo" id="codigo-par" placeholder="Cole o código de pareamento aqui…" aria-label="Código de pareamento"></textarea>
      <div class="linha gpc-u-e8a489">
        <button type="button" class="bt cheio texto gpc-u-78836f" data-a="parear-codigo">${I('parear')}<span>Conectar PC</span></button>
        <button type="button" class="bt texto gpc-u-278c36" data-a="ligar-boas-vindas">${I('ligar')}<span>Ligar PC</span></button>
        <button type="button" class="bt texto gpc-u-278c36" data-a="demo">${I('demo')}<span>Modo Demo</span></button>
      </div>
      <div class="bv-dica-pwa">
        <b>Dica para iPhone (24h · Liga/Desliga):</b> use sempre o <b>link fixo permanente</b> no Safari (Compartilhar → Adicionar à Tela de Início) para salvar o pareamento e ligar o PC mesmo desligado.
        <div class="u-mt8"><button type="button" class="bt p" data-a="guia-iphone">${I('qrcode', 'p')}<span>Ver / Salvar link fixo</span></button></div>
      </div>`}
    </section>`;
  }

  /* ------------------------------------------------------------------ cliques (delegados) */
  document.addEventListener('click', async e => {
    const el = e.target.closest('button, [data-a], [data-pasta], [data-abrir], [data-ir]');
    if (!el) return;
    const d = el.dataset;
    if (d.ir) { fecharFolha(false); return irPara(d.ir); }
    if (d.folha) return fecharFolha(d.folha === 'sim' || d.folha === 'ok');
    if (d.energia) { ultimaFoiVoz = false; return energia(d.energia, null); }
    if (d.midia) return midia(d.midia);
    if (d.esp) {
      const perigosos = { forcar: ['forcar', 'Forçar o desligamento?', 'Segura o botão por 6 segundos. Arquivos não salvos serão perdidos.'], pulso: ['pulso', 'Apertar o botão power do PC?', 'Se o PC estiver ligado, o Windows pode desligar.'] };
      if (perigosos[d.esp] && !await confirmar(...perigosos[d.esp])) return;
      try { await cx.comandoEsp(d.esp); aviso(d.esp, nomeIcone(d.esp)); if (d.esp !== 'forcar') { ligandoAte = Date.now() + 120000; render(); } } catch (err) { erro(err); }
      return;
    }
    if (d.pref) {
      prefs[d.pref] = !prefs[d.pref]; salvarPrefs();
      if (d.pref === 'voz' && !prefs.voz) Voz.parar();
      return render();
    }
    if (d.jan) {
      const j = janelasPC && janelasPC.janelas && janelasPC.janelas[+d.janI]; if (!j) return;
      if (d.jan === 'fechar' && !await perguntar('fechar_janela', 'Fechar "' + j.titulo + '"?', 'O programa pode perguntar se você quer salvar.')) return;
      try { const r = await cx.pedir('janela_acao', { alvo: j.titulo, acao: d.jan }); if (r.erro) throw new Error(r.erro); aviso(d.jan === 'fechar' ? 'fechar_janela' : 'janela', { focar: 'Na frente: ', minimizar: 'Minimizada: ', fechar: 'Fechando: ' }[d.jan] + j.titulo); setTimeout(() => { janelasPC = null; carregarJanelas(); }, 900); } catch (err) { erro(err); }
      return;
    }
    if (d.mem) { memoriaSel = memoriaSel === d.mem && el.closest('.lista') ? null : d.mem; return render(); }
    if (d.esquecer) {
      const n = memoriaCache && memoriaCache.nos.find(x => x.id === d.esquecer);
      if (!await perguntar('apagar', 'Esquecer "' + (n ? n.rotulo : '') + '"?', 'O assistente deixa de lembrar disso.')) return;
      try { await cx.pedir('memoria_esquecer', { id: d.esquecer }); memoriaSel = null; memoriaCache = null; memoriaCarregadaEm = 0; carregarMemoria(true); aviso('ok', 'Esquecido'); } catch (err) { erro(err); }
      return;
    }
    if (d.aba) { abaApps = d.aba; render(); return; }
    if (d.limparBusca) {
      if (d.limparBusca === 'apps') {
        buscaApps = '';
        const n = $('#busca-apps'); if (n) { n.value = ''; n.focus(); }
        const lb = document.querySelector('[data-limpar-busca="apps"]'); if (lb) lb.hidden = true;
        const c = $('#apps-corpo'); if (c) c.innerHTML = htmlCorpoApps(); else render();
      } else if (d.limparBusca === 'manual') {
        manualBusca = '';
        const n = $('#manual-busca'); if (n) { n.value = ''; n.focus(); }
        const lb = document.querySelector('[data-limpar-busca="manual"]'); if (lb) lb.hidden = true;
        const c = $('#manual-corpo'); if (c) c.innerHTML = htmlCorpoManual(); else render();
      }
      return;
    }
    if (d.monitor !== undefined) {
      telaMonitor = +d.monitor;
      telaMonitorEscolhido = true;
      fecharPopoversCrd();
      document.querySelectorAll('[data-monitor]').forEach(b => b.classList.toggle('ativo', +b.dataset.monitor === telaMonitor));
      const rot = telaMonitor === 0 ? 'Todos os Monitores' : 'Monitor ' + telaMonitor;
      if (window.TelaWebRTC) window.TelaWebRTC.definirMonitor(telaMonitor);
      if (cx && cx.demo) {
        const palco = $('#crd-palco');
        if (palco) palco.innerHTML = telaDemo(telaMonitor);
        const pill = $('#crd-status-pill');
        if (pill) pill.textContent = 'Demo · ' + (telaMonitor === 0 ? 'Todos (3)' : 'Monitor ' + telaMonitor);
        aviso('ok', rot + ' selecionado', 1500);
        return;
      }
      if (window.TelaWebRTC && window.TelaWebRTC.ativo()) {
        aviso('ok', rot + ' selecionado', 1500);
        return;
      }
      return capturarTela();
    }
    if (d.crdCombo) {
      fecharPopoversCrd();
      if (window.TelaWebRTC) window.TelaWebRTC.enviarAtalho(d.crdCombo);
      aviso('teclado', 'Atalho ' + d.crdCombo.toUpperCase() + ' enviado', 1400);
      return;
    }
    if (d.rtcPerfil) {
      const p = d.rtcPerfil;
      fecharPopoversCrd();
      document.querySelectorAll('[data-rtc-perfil]').forEach(b => b.classList.toggle('ativo', b.dataset.rtcPerfil === p));
      if (window.TelaWebRTC) window.TelaWebRTC.definirPerfil(p);
      aviso('ok', p === 'ultra' ? 'Qualidade Ultra (60 FPS)' : p === 'eco' ? 'Modo Eco 4G (15 FPS)' : 'Equilibrado (30 FPS)', 1800);
      return;
    }
    if (d.camCor) {
      camCor = d.camCor;
      prefs.camCor = camCor;
      salvarPrefs();
      document.querySelectorAll('[data-cam-cor]').forEach(b => b.classList.toggle('ativo', b.dataset.camCor === camCor));
      aviso('camera', `Cor da webcam: ${CAM_COR_ROTULO[camCor] || camCor}`, 1800);
      if (window.WebcamWebRTC && window.WebcamWebRTC.conectado() && window.WebcamWebRTC.definirCor) {
        window.WebcamWebRTC.definirCor(camCor);
      }
      return;
    }
    if (d.camPerfil) {
      camPerfil = d.camPerfil;
      camFullHD = camPerfil === 'fhd';
      prefs.camPerfil = camPerfil;
      prefs.camFullHD = camFullHD;
      salvarPrefs();
      document.querySelectorAll('[data-cam-perfil]').forEach(b => b.classList.toggle('ativo', b.dataset.camPerfil === camPerfil));
      aviso('camera', `Webcam: ${camParams().rotulo}`, 1800);
      if (window.WebcamWebRTC && window.WebcamWebRTC.conectado()) {
        window.WebcamWebRTC.definirPerfil(camPerfil);
        return;
      }
      render();
      return capturarCam();
    }
    if (d.sentinelaSens) {
      return definirSentinela({ sensibilidade: d.sentinelaSens });
    }
    if (d.pasta) return analisarPasta(d.pasta);
    if (d.abrir) { try { const r = await cx.pedir('abrir_app', { id: d.abrir, nome: d.nome }); aviso('abrir', 'Abrindo ' + (r.aberto || d.nome)); } catch (err) { erro(err); } return; }
    if (d.encerrar) {
      if (!await confirmar('encerrar', 'Encerrar ' + d.encerrar + '?', 'Dados não salvos nesse programa serão perdidos.')) return;
      try { await cx.pedir('encerrar', { nome: d.encerrar }); aviso('ok', d.encerrar + ' encerrado'); cache.saude = null; render(); } catch (err) { erro(err); }
      return;
    }
    if (d.desinstalar) {
      if (!await confirmar('desinstalar', 'Desinstalar ' + d.nome + '?', 'O programa será removido do PC.')) return;
      aviso('desinstalar', 'Desinstalando ' + d.nome + '…', 6000);
      try { const r = await cx.tarefa('desinstalar', { app_id: d.desinstalar }); aviso(r.modo === 'interativo' ? 'info' : 'ok', r.aviso || d.nome + ' removido', 7000); cache.apps = null; if (pagina === 'apps') carregarApps(false); } catch (err) { erro(err); }
      return;
    }
    if (d.atualizar) {
      el.disabled = true; aviso('atualizar', 'Atualizando ' + d.nome + '…');
      try { await cx.tarefa('atualizar_app', { id: d.atualizar }); aviso('ok', d.nome + ' atualizado'); cache.upd.lista = cache.upd.lista.filter(a => a.id !== d.atualizar); render(); } catch (err) { el.disabled = false; erro(err); }
      return;
    }
    if (d.avisoPref) { const pr = avisos.prefs || {}; return mudarPrefAviso(d.avisoPref, !pr[d.avisoPref]); }
    if (d.nxPrint) {
      const [i, k] = d.nxPrint.split(':').map(Number);
      const im = chat[i] && chat[i].imagens && chat[i].imagens[k];
      if (im && im.jpeg) {
        return folha(`<div class="linha sep u-mb10"><span class="linha">${I('tela', 'p')}<h3>${esc(im.legenda || 'Print da tela')}</h3></span>${btn('cancelar', 'Fechar', 'p r', 'data-folha="ok"')}</div><img class="nx-print-full" src="data:image/jpeg;base64,${im.jpeg}" alt="${esc(im.legenda || 'Print da tela')}"><div class="acoes u-mt12"><a class="bt cheio" href="data:image/jpeg;base64,${im.jpeg}" download="print_nopc_${Date.now()}.jpg">${I('baixar', 'p')}<span>Salvar imagem</span></a>${btn('ok', 'Fechar', 'p r', 'data-folha="ok"')}</div>`, null, 'larga');
      }
      return;
    }
    if (d.pend) { const [i, j] = d.pend.split(':').map(Number); return executarPendente(i, j); }
    if (d.pendNao) { const [i, j] = d.pendNao.split(':').map(Number); chat[i].pendentes[j].estado = 'cancelado'; salvarChat(); return render(); }

    switch (d.a) {
      case 'ligar': ultimaFoiVoz = false; return ligar();
      case 'orbe': ultimaFoiVoz = false; return pcLigado() ? folha(`<div class="grande"><div class="ico">${I('energia')}</div><h3>Energia</h3></div><div class="grupo-bt u-mt14">${['desligar', 'reiniciar', 'hibernar', 'suspender', 'bloquear'].map(m => btn(m, nomeIcone(m), '', `data-energia="${m}"`)).join('')}</div>`) : estadoPC() === 'ligando' ? null : ligar();
      case 'saude': cache.saude = null; render(); return PAG.saude.montar();
      case 'analisar': return analisarPasta(null);
      case 'lixeira':
        if (!await confirmar('lixeira', 'Esvaziar a lixeira?', 'Os arquivos serão apagados para sempre.')) return;
        try { const r = await cx.pedir('esvaziar_lixeira'); aviso('ok', bytes(r.liberado) + ' liberados'); cache.arm = null; render(); PAG.armazenamento.montar(); } catch (err) { erro(err); }
        return;
      case 'limpar':
        if (!await confirmar('limpar', 'Limpar arquivos temporários?', 'Apaga temporários com mais de 1 dia. Programas abertos não são afetados.')) return;
        aviso('limpar', 'Limpando…');
        try { const r = await cx.tarefa('limpar_temp'); aviso('ok', bytes(r.liberado) + ' liberados · ' + r.arquivos + ' arquivos'); cache.arm = null; render(); PAG.armazenamento.montar(); } catch (err) { erro(err); }
        return;
      case 'otimizar-rapido':
        aviso('energia', 'Otimizando RAM e limpando temporários…', 4000);
        try {
          const [resMem, resTmp] = await Promise.all([
            cx.pedir('liberar_memoria', {}, { tempo: 12000 }).catch(() => null),
            cx.tarefa('limpar_temp').catch(() => null)
          ]);
          const partes = [];
          if (resMem && resMem.ok) {
            const mb = Math.round((resMem.liberado_bytes || 0) / (1024 * 1024));
            partes.push(mb > 0 ? `${mb} MB de RAM liberados` : 'RAM otimizada');
          }
          if (resTmp && resTmp.liberado != null) {
            partes.push(`${bytes(resTmp.liberado)} temporários limpos`);
          }
          aviso('ok', partes.length ? `Otimização concluída: ${partes.join(' · ')}` : 'Otimização concluída!');
          cache.saude = null; cache.arm = null;
          if (pagina === 'saude') PAG.saude.montar();
          else render();
        } catch (err) { erro(err); }
        return;
      case 'recarregar-apps': return carregarApps(true);
      case 'recarregar-arm': armErro = ''; cache.arm = null; render(); return PAG.armazenamento.montar();
      case 'recarregar-mixer': return carregarHardwareControles(true);
      case 'atualizar-todos':
        if (!await confirmar('atualizacoes', 'Atualizar todos os programas?', 'Pode levar alguns minutos. Programas abertos podem fechar.')) return;
        aviso('atualizacoes', 'Atualizando tudo…', 6000);
        try { await cx.tarefa('atualizar_todos'); aviso('ok', 'Atualizações concluídas'); cache.upd = null; carregarApps(false); } catch (err) { erro(err); }
        return;
      case 'crd-monitores': {
        const popM = $('#crd-pop-mon'), popO = $('#crd-pop-menu');
        if (popO) popO.classList.remove('aberto');
        if (popM) popM.classList.toggle('aberto');
        return;
      }
      case 'crd-menu': {
        const popO = $('#crd-pop-menu'), popM = $('#crd-pop-mon');
        if (popM) popM.classList.remove('aberto');
        if (popO) popO.classList.toggle('aberto');
        return;
      }
      case 'crd-fit': {
        fecharPopoversCrd();
        if (window.TelaWebRTC) window.TelaWebRTC.alternarAjusteTela();
        return;
      }
      case 'crd-zoom-in': {
        if (window.TelaWebRTC && window.TelaWebRTC.zoomMais) window.TelaWebRTC.zoomMais();
        return;
      }
      case 'crd-zoom-out': {
        if (window.TelaWebRTC && window.TelaWebRTC.zoomMenos) window.TelaWebRTC.zoomMenos();
        return;
      }
      case 'crd-rclick': {
        fecharPopoversCrd();
        if (window.TelaWebRTC && window.TelaWebRTC.cliqueDireitoCentro) window.TelaWebRTC.cliqueDireitoCentro();
        aviso('mouse', 'Clique direito enviado', 1400);
        return;
      }
      case 'crd-modo': {
        fecharPopoversCrd();
        if (window.TelaWebRTC) {
          const novo = window.TelaWebRTC.alternarModoControle();
          atualizarBotoesBarraCrd({ modo: novo });
          aviso('mouse', novo === 'trackpad' ? 'Modo Trackpad (arraste p/ mover cursor)' : 'Modo Toque Direto (toque direto na tela)', 2000);
        }
        return;
      }
      case 'tela':
        fecharPopoversCrd();
        if (window.TelaWebRTC && $('#visor') && cx && !cx.demo) {
          return window.TelaWebRTC.conectar(cx, $('#visor'), { monitor: telaMonitor, perfil: window.TelaWebRTC.obterPerfil(), audio: window.TelaWebRTC.audioAtivo(), onEstado: (_st, info) => atualizarBotoesBarraCrd(info), onFallback: () => capturarTela() });
        }
        return capturarTela();
      case 'tela-auto':
        fecharPopoversCrd();
        telaAuto = !telaAuto;
        if (!telaAuto && window.TelaWebRTC) window.TelaWebRTC.desconectar(true);
        render();
        if (telaAuto && (!window.TelaWebRTC || !window.TelaWebRTC.ativo())) capturarTela();
        return;
      case 'rtc-audio':
        fecharPopoversCrd();
        if (window.TelaWebRTC) {
          const on = window.TelaWebRTC.alternarAudio();
          atualizarBotoesBarraCrd({ audio: on });
          aviso('vol_mais', on ? 'Áudio do PC ativado' : 'Áudio do PC silenciado', 1600);
        }
        return;
      case 'rtc-teclado':
        fecharPopoversCrd();
        if (window.TelaWebRTC) window.TelaWebRTC.abrirTeclado();
        return;
      case 'crd-toggle-bar': {
        fecharPopoversCrd();
        if (window.TelaWebRTC && window.TelaWebRTC.alternarBarraOculta) {
          const oculta = window.TelaWebRTC.alternarBarraOculta();
          if (oculta) aviso('info', 'Barra oculta — toque com 3 dedos ou em ⋯ para mostrar', 2200);
        }
        return;
      }
      case 'rtc-turn': {
        fecharPopoversCrd();
        await garantirTelaWebRTC().catch(() => { });
        const atual = (window.TelaWebRTC && window.TelaWebRTC.obterTurnConfig()) || {};
        const url = prompt('Servidor TURN opcional p/ 4G bloqueado (ex.: turn:global.relay.metered.ca:80 ou turn.cloudflare.com:3478). Deixe vazio para usar apenas STUN:', atual.urls || '');
        if (url === null) return;
        if (!url.trim()) {
          window.TelaWebRTC && window.TelaWebRTC.salvarTurnConfig(null);
          if (window.TelaWebRTC && window.TelaWebRTC.sincronizarTurnComPC) {
            await window.TelaWebRTC.sincronizarTurnComPC(cx, null);
          }
          aviso('ok', 'TURN removido do aparelho e do PC (usando STUN + fallback automático)');
          return;
        }
        const username = prompt('Usuário TURN:', atual.username || '') || '';
        const credential = prompt('Senha/Credencial TURN:', atual.credential || '') || '';
        const cfgTurn = { urls: url.trim(), username, credential };
        window.TelaWebRTC && window.TelaWebRTC.salvarTurnConfig(cfgTurn);
        let sinc = false;
        if (window.TelaWebRTC && window.TelaWebRTC.sincronizarTurnComPC) {
          sinc = await window.TelaWebRTC.sincronizarTurnComPC(cx, cfgTurn);
        }
        aviso('ok', sinc ? 'TURN salvo no iPhone e sincronizado no PC! Toque em Reconectar.' : 'TURN salvo neste aparelho! Toque em Reconectar WebRTC.');
        return;
      }
      case 'tela-expandir': {
        fecharPopoversCrd();
        telaImersiva = !telaImersiva;
        document.body.classList.toggle('modo-crd', pagina === 'tela' && pcLigado() && telaImersiva);
        const sh = $('#crd-shell');
        if (sh) sh.classList.toggle('imersivo', telaImersiva);
        if (window.TelaWebRTC) setTimeout(() => window.TelaWebRTC.resetarZoom(false), 60);
        return;
      }
      case 'tela-baixar': {
        fecharPopoversCrd();
        const frameRtc = window.TelaWebRTC && window.TelaWebRTC.capturarFrameJpeg();
        const b64Img = frameRtc || (telaUltima && telaUltima.jpeg);
        return b64Img && baixar('tela-pc.jpg', Uint8Array.from(atob(b64Img), c => c.charCodeAt(0)), 'image/jpeg');
      }
      case 'tela-ia': fecharPopoversCrd(); prefs.verTela = true; salvarPrefs(); irPara('assistente'); return perguntarIA('Olhe a tela do meu PC agora e me diga o que está acontecendo.', false);
      case 'cam-toggle': camAtiva = !camAtiva; if (camAtiva) { camAuto = true; } else { camAuto = false; } render(); return;
      case 'cam-snap': return capturarCam();
      case 'cam-auto': camAuto = !camAuto; render(); if (camAuto) capturarCam(); return;
      case 'cam-baixar': return baixarFotoCam();
      case 'cam-flip':
        camFlip = !camFlip;
        prefs.camFlip = camFlip;
        salvarPrefs();
        aplicarTransformCam();
        document.querySelectorAll('[data-a="cam-flip"]').forEach(b => { b.classList.toggle('ativo', camFlip); b.classList.toggle('cheio', camFlip); });
        aviso('camera', camFlip ? 'Imagem espelhada (Flip H)' : 'Espelhamento desativado', 1600);
        return;
      case 'cam-zoom':
        camZoom = camZoom > 1 ? 1 : 2;
        if (camZoom === 1) { camPanX = 0; camPanY = 0; }
        aplicarTransformCam();
        document.querySelectorAll('[data-a="cam-zoom"]').forEach(b => {
          b.classList.toggle('ativo', camZoom > 1);
          b.classList.toggle('cheio', camZoom > 1);
          b.dataset.dica = `Zoom ${camZoom}x (toque para alternar)`;
          b.setAttribute('aria-label', `Zoom ${camZoom}x`);
        });
        aviso('camera', camZoom > 1 ? 'Zoom 2x ativo — arraste a imagem para mover' : 'Zoom 1x normal', 1800);
        return;
      case 'sentinela-toggle':
        return definirSentinela({ ativo: !sentinelaEst.ativo });
      case 'cam-fullhd':
        camFullHD = !camFullHD;
        camPerfil = camFullHD ? 'fhd' : 'hd';
        prefs.camFullHD = camFullHD;
        prefs.camPerfil = camPerfil;
        salvarPrefs();
        aviso('camera', `Qualidade: ${camParams().rotulo}`, 2000);
        render();
        return capturarCam();
      case 'cam-tela-cheia': return abrirCamTelaCheia();
      case 'cam-fechar': camAtiva = false; camAuto = false; render(); return;
      case 'limpar-chat': if (await perguntar('lixeira', 'Apagar a conversa?')) { chat = []; salvarChat(); render(); } return;
      case 'voz-rapida': return ouvirUmaVez();
      case 'conversa': return modoConversa();
      case 'nexus-escuta-toggle': return alternarEscutaNexusGlobal();
      case 'ditar':
        try {
          Voz.desbloquear();
          ultimaFoiVoz = true;
          definirEstadoNexus('ouvindo');
          const stHud = $('#nx-hud-estado');
          const cap = typeof Voz.ouvirOuAudio === 'function'
            ? await Voz.ouvirOuAudio(
              p => { const m = $('#msg'); if (m) m.value = p; },
              st => { if (stHud) stHud.textContent = st; }
            )
            : { tipo: 'texto', texto: await Voz.ouvir(p => { const m = $('#msg'); if (m) m.value = p; }, st => { if (stHud) stHud.textContent = st; }) };
          if (cap && cap.tipo === 'audio' && cap.b64 && cx && !cx.demo && pcLigado()) {
            const m = $('#msg'); if (m) m.value = '';
            definirEstadoNexus('pensando');
            if (stHud) stHud.textContent = 'Processando…';
            const res = await processarAudio1Hop(cap);
            if (pagina === 'assistente' && !atualizarChatDOM(true)) render();
            if (res && res.resposta) {
              definirEstadoNexus('falando');
              Voz.falar(res.resposta, () => { if (!conversaAtiva && !pensando) definirEstadoNexus('ocioso'); });
            } else {
              definirEstadoNexus('ocioso');
            }
          } else {
            const t = (cap && cap.texto ? cap.texto : '').trim();
            if (t && !/^(gravando|ouvindo|captando|transcrevendo)/i.test(t)) {
              const m = $('#msg'); if (m) m.value = '';
              definirEstadoNexus('pensando');
              const r = await executarFrase(t);
              if (r) {
                definirEstadoNexus('falando');
                Voz.falar(r, () => { if (!conversaAtiva && !pensando) definirEstadoNexus('ocioso'); });
              } else {
                definirEstadoNexus('ocioso');
              }
            } else {
              definirEstadoNexus('ocioso');
            }
          }
        } catch (err) {
          definirEstadoNexus('ocioso');
          erro(err);
        }
        return;
      case 'agendar': return salvarAgendamentoEnergia();
      case 'ag-cancelar-todos': return cancelarAgendamentoEnergia('todos');
      case 'gerar-relatorio': relatorioAba = 'saude'; return gerarRelatorio();
      case 'abrir-setup-links': relatorioAba = 'setup'; return irPara('relatorio');
      case 'setup-rescan': return carregarSetupPC(true);
      case 'setup-salvar': return salvarSetupPC(false);
      case 'setup-add-item': return folhaAdicionarItemSetup();
      case 'setup-pdf-claro': return exportarPdfSetup('claro');
      case 'setup-pdf-escuro': return exportarPdfSetup('escuro');
      case 'setup-txt-wa': return copiarTextoSetup('whatsapp');
      case 'setup-txt-social': return copiarTextoSetup('social');
      case 'imprimir': return window.print();
      case 'baixar-relatorio': return baixarRelatorio();
      case 'testar-voz': return Voz.falarNavegador('Olá! Eu sou o assistente do seu computador.');
      case 'voz-premium': return folhaVozPremium();
      case 'janelas': janelasPC = null; render(); return carregarJanelas();
      case 'digitar': return digitarNoPC(false);
      case 'digitar-enviar': return digitarNoPC(true);
      case 'ia-chave': {
        const k = $('#ia-chave').value.trim(); if (!k) return erro(new Error('Cole a chave primeiro'));
        try { const r = await cx.pedir('ia_salvar', { chave_api: k }); if (r.erro) throw new Error(r.erro); aviso('ok', 'Chave da IA salva no PC'); await buscarInfo(true); render(); } catch (err) { erro(err); }
        return;
      }
      case 'ensinar': return ensinarMemoria();
      case 'memoria-recarregar': return carregarMemoria(true);
      case 'memoria-apagar-tudo': return apagarMemoria();
      case 'copiar-atalho': try { await navigator.clipboard.writeText($('#url-ligar').value); aviso('copiar', 'Copiado'); } catch (err) { $('#url-ligar').select(); } return;
      case 'demo': return alternarDemo();
      case 'ponte-instalar-usb': return folhaPonteInstalarUSB();
      case 'ponte-android': return folhaPonteAndroid();
      case 'ajuda': return abrirAjuda();
      case 'aparencia': return folhaAparencia();
        case 'personalizar-ferramentas': return folhaPersonalizarFerramentas();
        case 'toggle-ferramenta': {
          const fid = el.dataset.fid;
          if (fid) {
            alternarVisibilidadeFerramenta(fid);
            aviso('ajustes', ferramentaVisivel(fid) ? 'Ferramenta ativada' : 'Ferramenta ocultada');
            if ($('#fundo.on')) folhaPersonalizarFerramentas();
          }
          return;
        }
        case 'restaurar-todas-ferramentas': {
          prefs.ferramentasOcultas = [];
          salvarPrefs();
          render();
          aviso('ok', 'Todas as ferramentas estão visíveis');
          if ($('#fundo.on')) folhaPersonalizarFerramentas();
          return;
        }
        case 'sincronizar-ferramentas-pc': {
          sincronizarFerramentasComPC().then(ok => {
            aviso(ok ? 'ok' : 'info', ok ? 'Preferências salvas no PC!' : 'Salvo localmente neste celular');
          });
          return;
        }
        case 'tema-sincronizar-pc': {
          Tema.sincronizarComPC(cx, true).then(ok => {
            aviso(ok ? 'ok' : 'info', ok ? 'Paleta sincronizada entre PC e celular!' : 'Paleta salva neste aparelho');
          });
          return;
        }
      case 'tema-pronto': { const t = Tema.PRONTOS[+el.dataset.tema]; if (t) { Tema.salvar(Tema.aplicar(Object.assign(Tema.atual(), t))); agendarSyncTema(true); aviso('pincel', 'Tema ' + t.nome); } return $('#fundo.on') ? folhaAparencia() : render(); }
      case 'tema-surpresa': Tema.salvar(Tema.aplicar(Tema.surpresa())); agendarSyncTema(true); return folhaAparencia();
      case 'tema-restaurar': Tema.salvar(Tema.aplicar(Tema.PADRAO)); agendarSyncTema(true); aviso('restaurar', 'Aparência original'); return folhaAparencia();
      case 'tema-copiar': { const c = Tema.codigo(); try { await navigator.clipboard.writeText(c); aviso('copiar', 'Código do tema copiado'); } catch (err) { const i = $('#tema-codigo'); if (i) { i.value = c; i.select(); } } return; }
      case 'tema-colar': { const i = $('#tema-codigo'); try { Tema.salvar(Tema.aplicar(Tema.lerCodigo(i && i.value))); agendarSyncTema(true); aviso('ok', 'Tema aplicado'); folhaAparencia(); } catch (err) { erro(err); } return; }
      case 'ajuda-ir': { const v = $('#video-ajuda'); if (v) { v.currentTime = +el.dataset.t; v.play().catch(() => { }); } return; }
      case 'desparear':
        if (!await confirmar('cancelar', 'Desparear este aparelho?', 'Você vai precisar do código de novo para controlar o PC.')) return;
        limparTodosSnapshots();
        par = null; salvarPar(); chat = []; salvarChat(); infoPC = null; gravar('gpc_info', null); cx && cx.sair(); cx = null; return render();
      case 'qr-celular': return folhaConectarCelular();
      case 'ponte-detalhe': return folhaPonteDetalhe();
      case 'servidor-reiniciar': return acaoReiniciarServidor();
      case 'sidebar-toggle': {
        const compacta = document.documentElement.dataset.sidebar === 'compacta';
        if (compacta) {
          delete document.documentElement.dataset.sidebar;
          try { localStorage.setItem('gpc_sidebar_col', '0'); } catch (_) { }
        } else {
          document.documentElement.dataset.sidebar = 'compacta';
          try { localStorage.setItem('gpc_sidebar_col', '1'); } catch (_) { }
        }
        return;
      }
      case 'ir-setup-3d': {
        forcar3dImediato = true;
        irPara('saude');
        const rolar3d = (tent = 0) => {
          const alvo = $('.diagrama-hw-box') || $('#hw-card-saude');
          if (alvo) alvo.scrollIntoView({ behavior: 'smooth', block: 'center' });
          else if (tent < 12) setTimeout(() => rolar3d(tent + 1), 180);
        };
        setTimeout(() => rolar3d(0), 220);
        return;
      }
      case 'testar-wol-cluster': {
        if (!cx) return;
        const box = $('#wol-teste-res');
        if (box) {
          box.hidden = false;
          box.innerHTML = `<div class="suave peq">📡 Enviando pacote de teste Wake-on-LAN para todas as pontes…</div>`;
        }
        const t0 = Date.now();
        if (cx.espTesteWol) cx.espTesteWol = {};
        const respostas = {};
        const renderWol = final => {
          if (!box) return;
          const itens = Object.values(respostas).sort((a, b) => (a.prioridade ?? 9) - (b.prioridade ?? 9));
          if (!itens.length) {
            box.innerHTML = final
              ? `<div class="ponte-bat-alerta">⚠️ Nenhuma ponte respondeu em 3,5s. Verifique se o cluster está online (ou se está em versão antiga).</div>`
              : `<div class="suave peq">📡 Aguardando resposta das pontes…</div>`;
            return;
          }
          box.innerHTML = `<div class="wol-teste-tit">✅ ${itens.length} ${itens.length === 1 ? 'ponte disparou' : 'pontes dispararam'} Magic Packet${final ? '' : '…'}</div>`
            + itens.map(r => `<div class="linha sep peq"><span><b>${esc(r.modelo || r.no_id || 'Ponte')}</b> <small class="suave">(${esc(r.versao || 'v1.6')})</small></span><b>${r.pacotes || 12} pcts · ${r.rtt_ms != null ? r.rtt_ms + ' ms' : 'OK'}</b></div>`).join('');
        };
        const off = cx.on('teste_wol', (d, nid) => {
          const rtt = Math.max(1, Date.now() - t0);
          respostas[nid || d.no_id || 'ponte'] = Object.assign({}, d, { rtt_ms: rtt });
          renderWol(false);
        });
        try {
          await cx.comandoEsp('testar_wol', { t0 });
        } catch (err) {
          off();
          if (box) box.innerHTML = `<div class="ponte-bat-alerta">❌ Falha ao enviar teste WoL: ${esc(err && err.message || err)}</div>`;
          return;
        }
        setTimeout(() => { off(); renderWol(true); }, 3500);
        return;
      }
      case 'guia-iphone': return folhaGuiaIphone();
      case 'salvar-link-fixo': {
        const inp = $('#url-app-fixo');
        try {
          const salvo = salvarLinkFixo(inp ? inp.value : '');
          if (inp) inp.value = salvo;
          aviso('ok', 'Link fixo salvo com sucesso!');
        } catch (err) { erro(err); }
        return;
      }
      case 'copiar-url-app': {
        const inp = $('#url-app-fixo');
        const u = (inp && /^https?:\/\//i.test(inp.value.trim()) ? inp.value.trim() : obterLinkFixoSalvo());
        try { await navigator.clipboard.writeText(u); aviso('ok', 'Link fixo copiado! Abra no Safari.'); }
        catch (_) { if (inp) { inp.select(); document.execCommand('copy'); aviso('ok', 'Link fixo copiado!'); } }
        return;
      }
      case 'ligar-boas-vindas': {
        const campo = $('#codigo-par');
        const cod = campo && campo.value ? campo.value.trim() : '';
        if (cod) {
          await parearCom(cod);
          if (cx && !pcLigado()) setTimeout(() => ligar(), 800);
          return;
        }
        if (cx && (par || cx.demo)) return ligar();
        folha(`<div class="grande"><div class="ico">${I('ligar')}</div><h3>Ligar PC à distância</h3>
          <div class="suave">Para enviar o sinal Wake-on-LAN pelo navegador, o app precisa do seu <b>código de pareamento</b> salvo uma única vez (ou abra o <b>App Permanente</b> já pareado enviado pelo bot do Telegram).</div></div>
          <div class="acoes u-mt14 u-wrap">
            <button type="button" class="bt cheio" data-a="guia-iphone">${I('qrcode', 'p')}<span>Ver / Salvar link fixo</span></button>
            <button type="button" class="bt" data-folha="nao">Voltar e colar código</button>
          </div>`);
        return;
      }
      case 'diagnostico-recursos': return folhaDiagnosticoRecursos();
      case 'parear': {
        const ok = await folha(`<div class="grande"><div class="ico">${I('parear')}</div><h3>Novo pareamento</h3></div><textarea class="campo gpc-u-dffc4d" id="codigo-novo" placeholder="Código de pareamento"></textarea>
          <div class="acoes">${btn('cancelar', 'Cancelar', 'g r', 'data-folha="nao"')}${btn('parear', 'Parear', 'g r cheio', 'data-folha="sim"')}</div>`);
        if (!ok) return;
        return parearCom($('#codigo-novo').value);
      }
      case 'parear-codigo': return parearCom($('#codigo-par').value);
      case 'trava-ativar': {
        const pin = await criarPin(); if (!pin) return;
        await Trava.configurar(pin); await Trava.salvar('par', par); await Trava.salvar('chat', chat.slice(-60));
        limparTodosSnapshots();
        aviso('trava', 'Trava ativada');
        if (await Trava.suportaBiometria() && await perguntar(icBio(), 'Usar ' + nomeBio() + ' também?', 'Fica mais rápido abrir o app.')) {
          try { const m = await Trava.ativarBiometria(); aviso(icBio(), nomeBio() + ' ativado' + (m === 'prf' ? '' : ' (porta de entrada)')); } catch (err) { erro(err); }
        }
        return render();
      }
      case 'trava-desativar':
        if (!await verificarIdentidade(true)) return;
        await Trava.desativar(); aviso('trava', 'Trava desativada'); return render();
      case 'trava-bio':
        if (Trava.temBiometria()) { Trava.desativarBiometria(); aviso(icBio(), nomeBio() + ' desativado'); return render(); }
        try { const m = await Trava.ativarBiometria(); aviso(icBio(), nomeBio() + ' ativado' + (m === 'prf' ? '' : ' (porta de entrada)')); } catch (err) { if (err.name !== 'NotAllowedError') erro(err); }
        return render();
      case 'trava-pin': {
        if (!await pedirPin('Digite o PIN atual')) return;
        const novo = await criarPin(); if (!novo) return;
        await Trava.trocarPin(novo); return aviso('pin', 'PIN trocado');
      }
      case 'avisos-ligar': return ligarAvisos();
      case 'avisos-desligar': return desligarAvisos();
      case 'aviso-teste':
        try { await cx.pedir('avisos_testar', { endpoint: avisos.inscricao.endpoint }); aviso('aviso_teste', 'Aviso enviado'); } catch (err) { erro(err); }
        return;
      case 'ponte-config': return folhaPonte();
      case 'ponte-codigo': return copiarCodigoPonte();
      case 'ponte-firmware': return atualizarPonte();
      case 'agente-verificar':
        el.disabled = true;
        try { atualizacao = await cx.pedir('atualizacao', {}, { tempo: 40000 }); } catch (err) { erro(err); }
        return render();
      case 'agente-atualizar':
        if (!await confirmar('atualizar_agente', 'Atualizar o agente para ' + atualizacao.disponivel + '?', 'O agente reinicia sozinho e volta em menos de 1 minuto.')) return;
        try { await cx.pedir('atualizar_agente', {}, { tempo: 300000 }); aviso('atualizar_agente', 'Atualizando… o PC volta em instantes', 7000); atualizacao = null; infoPC = null; } catch (err) { erro(err); }
        return;
    }
  });

  /* ------------------------------------------------------------------ pareamento e conexão */
  async function parearCom(codigo) {
    try {
      const p = GPC.lerPareamento(codigo);
      par = p; salvarPar();
      cache.saude = cache.arm = cache.apps = cache.upd = cache.atalhos = null; historico = null; telaUltima = null; relatorio = null;
      await iniciarConexao();
      aviso('ok', 'Pareado com ' + p.n);
    } catch (e) { erro(new Error('Código inválido. Copie o código inteiro mostrado no PC.')); }
  }

  async function alternarDemo() {
    if (cx && cx.demo) { cx = null; history.replaceState(null, '', location.pathname); if (par) return iniciarConexao(); return render(); }
    cx && cx.sair();
    cx = new GPC.Demo();
    ligarEventos();
    await cx.conectar();
    irPara('inicio');
  }

  window.addEventListener('gpc:aviso', e => {
    if (e && e.detail && e.detail.txt) aviso(e.detail.ic || 'info', e.detail.txt, 2200);
  });

  let timerSyncTema = null;
  function agendarSyncTema(imediato) {
    if (!cx || cx.demo || !cx.online) return;
    clearTimeout(timerSyncTema);
    timerSyncTema = setTimeout(() => {
      Tema.sincronizarComPC(cx).catch(() => { });
    }, imediato ? 80 : 450);
  }

  let syncTemaInicialFeito = false;
  async function sincronizarTemaInicial() {
    if (syncTemaInicialFeito || !cx || cx.demo || !cx.online) return;
    syncTemaInicialFeito = true;
    try {
      if (cx.temaRemoto) {
        if (Tema.aplicarRemoto(cx.temaRemoto) && pagina === 'ajustes' && !$('#fundo.on')) render();
        return;
      }
      const st = await cx.pedirWebrtc('webrtc_status', {}, { tempo: 5000 });
      if (st && st.tema_personalizado) {
        if (Tema.aplicarRemoto(st.tema_personalizado) && pagina === 'ajustes' && !$('#fundo.on')) render();
      } else if (st && !st.tema_personalizado && Tema.temSalvoLocal()) {
        // Semeia automaticamente a paleta já escolhida nas configurações deste aparelho para o PC/celular
        await Tema.sincronizarComPC(cx, true);
      }
    } catch (_) {
      syncTemaInicialFeito = false;
    }
  }

  function ligarEventos() {
    cx.on('conexao', (on, msg) => {
      if (!on && msg && !cx.demo) aviso('conexao', 'Reconectando…', 2500);
      if (!on) render();
      else {
        atualizarSe('inicio');
        sincronizarTemaInicial();
        agendarPreaquecimento();
      }
    });
    cx.on('estado', () => { atualizarSe('inicio', 'controle'); if (!pcLigado()) { cache.saude = null; } else { buscarInfo(); agendarPreaquecimento(); } });
    cx.on('esp', () => atualizarSe('inicio', 'controle'));
    cx.on('agendamentos', () => atualizarSe('controle'));
    cx.on('resumo', () => atualizarSe('inicio'));
    cx.on('tema', t => {
      if (Tema.aplicarRemoto(t) && pagina === 'ajustes' && !$('#fundo.on')) render();
    });
  }

  let buscandoInfo = false;
  async function buscarInfo(forcar) {
    if (!cx || cx.demo || buscandoInfo || !pcLigado()) return infoPC;
    if (!forcar && infoPC && infoPC.dev === (par && par.d) && Date.now() - (infoPC.quando || 0) < 600000) return infoPC;
    buscandoInfo = true;
    try { infoPC = Object.assign(await cx.pedir('info'), { dev: par && par.d, quando: Date.now() }); gravar('gpc_info', infoPC); }
    catch (e) { } finally { buscandoInfo = false; }
    return infoPC;
  }

  async function iniciarConexao() {
    if (cx) cx.sair();
    syncTemaInicialFeito = false;
    preaquecendoCache = false;
    if (!par) return render();
    hidratarSnapshots();
    cx = new GPC.Conexao(par);
    window.cx = cx;
    ligarEventos();
    render();
    try { await cx.conectar(); }
    catch (e) { erro(e); setTimeout(() => { if (cx && !cx.online && !cx.demo) iniciarConexao(); }, 8000); }
  }

  async function autoParearLocal() {
    if (new URLSearchParams(location.search).get('remoto') === '1') return;
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
    try {
      const r = await (await fetch('/api/local', { cache: 'no-store' })).json();
      if (r.codigo) {
        const p = GPC.lerPareamento(r.codigo);
        if (!par || par.d !== p.d || par.k !== p.k || par.s !== p.s || par.h !== p.h) { par = p; salvarPar(); }
      }
    } catch (e) { }
  }

  /* ------------------------------------------------------------------ início */
  function ativarJanelaUnicaLocal() {
    if (typeof BroadcastChannel !== 'function') return;
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname || '')) return;
    if (location.pathname !== '/' && location.pathname !== '/index.html') return;
    if (new URLSearchParams(location.search).has('demo')) return;
    try {
      const ch = new BroadcastChannel('gpc_janela_unica');
      const meuId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nascidoEm = Date.now();
      ch.onmessage = ev => {
        const d = ev && ev.data;
        if (!d || d.id === meuId) return;
        if (d.tipo === 'ping') {
          ch.postMessage({ tipo: 'ja_aberta', id: meuId, nascidoEm });
          try { window.focus(); } catch (_) { }
        } else if (d.tipo === 'ja_aberta' && (Date.now() - nascidoEm) < 2500 && (d.nascidoEm || 0) <= nascidoEm) {
          try { ch.close(); } catch (_) { }
          try { window.close(); } catch (_) { }
        }
      };
      ch.postMessage({ tipo: 'ping', id: meuId, nascidoEm });
      window.addEventListener('beforeunload', () => { try { ch.close(); } catch (_) { } });
    } catch (_) { }
  }

  async function iniciar() {
    // Limpa eventuais chaves residuais de log Paho/MQTT em localStorage
    try {
      Object.keys(localStorage).forEach(k => {
        if (/^(Sent:|Received:|Paho)/i.test(k)) localStorage.removeItem(k);
      });
    } catch (_) { }
    ativarJanelaUnicaLocal();
    if (prefs.vozNome) Voz.escolherVoz(prefs.vozNome);
    if (Trava.ativa()) await mostrarTrava();
    try { par = await Trava.ler('par'); chat = (await Trava.ler('chat')) || []; } catch (e) { par = null; chat = []; }
    const hash = location.hash;
    if (hash.startsWith('#par=')) {
      try { par = GPC.lerPareamento(hash); salvarPar(); aviso('ok', 'Pareado com ' + par.n); } catch (e) { erro(new Error('Link de pareamento inválido')); }
      history.replaceState(null, '', location.pathname + location.search);
    }
    await autoParearLocal();
    const h = (location.hash.match(/^#\/(\w+)/) || [])[1];
    if (h && PAGINAS.includes(h)) pagina = h;
    const q = new URLSearchParams(location.search);
    if (q.has('demo')) { await alternarDemo(); }
    else await iniciarConexao();

    // ?cmd=ligar (atalho da Siri, Google Assistente ou do ícone do app)
    const cmd = q.get('cmd');
    if (cmd && cx) {
      history.replaceState(null, '', location.pathname + location.hash);
      const esperar = () => new Promise(ok => { if (cx.online && (cx.estado || cx.demo)) return ok(); const t0 = Date.now(); const i = setInterval(() => { if ((cx.online && cx.estado) || Date.now() - t0 > 10000) { clearInterval(i); ok(); } }, 200); });
      await esperar();
      await new Promise(s => setTimeout(s, 600));
      ultimaFoiVoz = true;
      if (cmd === 'ligar') ligar();
      else if (MODOS[cmd]) energia(cmd);
    }
    window.addEventListener('hashchange', () => { const p = (location.hash.match(/^#\/(\w+)/) || [])[1]; if (p && p !== pagina) irPara(p); });
    // Navegação por swipe lateral entre abas principais no iPhone/celular
    (function ativarSwipeMobile() {
      const raizSwipe = $('#conteudo');
      if (!raizSwipe) return;
      let sx = 0, sy = 0, st = 0, ignorar = false;
      raizSwipe.addEventListener('touchstart', e => {
        if (ehFormatoPC() || e.touches.length !== 1 || $('#fundo.on')) { ignorar = true; return; }
        const alvo = e.target;
        if (alvo && alvo.closest('.trackpad-area, .visor, .hw3d-stage, .tela-controles-bar, .hw3d-topbar-acoes, input, textarea, select, [data-sem-swipe]')) {
          ignorar = true; return;
        }
        ignorar = false;
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        st = Date.now();
      }, { passive: true });
      raizSwipe.addEventListener('touchend', e => {
        if (ignorar || !e.changedTouches || !e.changedTouches.length) return;
        const dt = Date.now() - st;
        if (dt > 450) return;
        const dx = e.changedTouches[0].clientX - sx;
        const dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) < 74 || Math.abs(dx) < Math.abs(dy) * 1.85) return;
        const abasSwipe = BARRA.filter(p => p !== 'menu' && (p === 'inicio' || ferramentaVisivel(p)));
        const idx = abasSwipe.indexOf(pagina);
        if (idx < 0) return;
        const prox = dx < 0 ? idx + 1 : idx - 1;
        if (prox >= 0 && prox < abasSwipe.length) {
          if (navigator.vibrate) navigator.vibrate(6);
          irPara(abasSwipe[prox]);
        }
      }, { passive: true });
    })();
    setInterval(() => { if (cx && !document.hidden) { renderNav(); renderTopo(); } }, 30000);
  }

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const tinhaSwAtivo = !!navigator.serviceWorker.controller;
    let recarregandoSw = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!tinhaSwAtivo || recarregandoSw) return;
      recarregandoSw = true;
      location.reload();
    });
    navigator.serviceWorker.register('sw.js').then(reg => {
      const checarSw = () => { try { reg.update(); } catch (_) { } };
      document.addEventListener('visibilitychange', () => { if (!document.hidden) checarSw(); });
      setInterval(checarSw, 180000);
    }).catch(() => { });
  }
  iniciar();
})();
