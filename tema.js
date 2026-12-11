/* Gerenciador PC - temas: cores, vidro e formato personalizáveis (ícone de pincel nos Ajustes).
   O tema fica salvo neste aparelho e é aplicado antes de o painel aparecer. */
(function () {
  'use strict';
  const CHAVE = 'gpc_tema';
  const TEMA_REV_ATUAL = 3;
  let atual = null;
  let salvoLocal = false;

  const PADRAO = {
    nome: 'WAVES Obsidian', fundo: '#08090c', brilho: '#2563eb', brilho2: '#1d4ed8', texto: '#f4f6fa', destaque: '#2563eb',
    vidro: 0, desfoque: 0, borda: 8, raio: 1, tamanho: 100, animado: false, escalaTxt: 'padrao', altoContraste: false, modoAutoClaro: false, rev: TEMA_REV_ATUAL
  };

  const PRONTOS = [
    { nome: 'WAVES Obsidian', fundo: '#08090c', brilho: '#2563eb', brilho2: '#1d4ed8', texto: '#f4f6fa', destaque: '#2563eb', vidro: 0, desfoque: 0, borda: 8, raio: 1, rev: TEMA_REV_ATUAL },
    { nome: 'OLED Pitch Black', fundo: '#000000', brilho: '#ff670a', brilho2: '#222226', texto: '#ffffff', destaque: '#ff670a', vidro: 4.0, desfoque: 12, borda: 12, raio: 1 },
    { nome: 'Cyberpunk Neon', fundo: '#06060c', brilho: '#00f0ff', brilho2: '#ff007f', texto: '#ffffff', destaque: '#00f0ff', vidro: 9.0, desfoque: 25, borda: 24, raio: 1.15 },
    { nome: 'Titanium Minimalist', fundo: '#0e1117', brilho: '#64748b', brilho2: '#1e293b', texto: '#f8fafc', destaque: '#38bdf8', vidro: 6.5, desfoque: 18, borda: 15, raio: 0.9 },
    { nome: 'Deep Aurora', fundo: '#05111a', brilho: '#10b981', brilho2: '#6366f1', texto: '#f0fdf4', destaque: '#34d399', vidro: 8.5, desfoque: 22, borda: 20, raio: 1 },
    { nome: 'Emerald Clean', fundo: '#061a14', brilho: '#059669', brilho2: '#047857', texto: '#ffffff', destaque: '#10b981', vidro: 7.0, desfoque: 16, borda: 18, raio: 1 },
    { nome: 'Sunset Glow', fundo: '#180702', brilho: '#f97316', brilho2: '#ec4899', texto: '#fff7ed', destaque: '#fb923c', vidro: 8.0, desfoque: 20, borda: 19, raio: 1.1 },
    { nome: 'Baixa Tudo Original', fundo: '#08080a', brilho: '#ff670a', brilho2: '#ff3d00', texto: '#ffffff', destaque: '#ff670a', vidro: 7.5, desfoque: 20, borda: 17, raio: 1 },
    { nome: 'Marinho', fundo: '#0b1f4b', brilho: '#2858be', brilho2: '#1a4096', texto: '#ffffff', destaque: '#ffffff', vidro: 7.5, desfoque: 20, borda: 17, raio: 1 },
    { nome: 'Meia-noite', fundo: '#111318', brilho: '#3a3f4b', brilho2: '#23262e', texto: '#f5f5f7', destaque: '#ffffff', vidro: 7.5, desfoque: 20, borda: 17, raio: 1 },
    { nome: 'Oceano', fundo: '#032b3a', brilho: '#16a0c4', brilho2: '#0d5f8a', texto: '#ffffff', destaque: '#8be9ff', vidro: 7.5, desfoque: 20, borda: 17, raio: 1 },
    { nome: 'Ametista', fundo: '#24104a', brilho: '#7b3fe4', brilho2: '#4b23a0', texto: '#ffffff', destaque: '#e0ccff', vidro: 7.5, desfoque: 20, borda: 17, raio: 1 },
    { nome: 'Nuvem (Claro)', fundo: '#e9edf3', brilho: '#b8c6e0', brilho2: '#d7deea', texto: '#0b1f4b', destaque: '#0b1f4b', vidro: 7.5, desfoque: 20, borda: 17, raio: 1 }
  ];

  /* ---------------------------------------------------------------- cores */
  const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
  function hexRgb(h) {
    h = String(h || '').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16);
    return isNaN(n) || h.length !== 6 ? [255, 255, 255] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgbHex = c => '#' + c.map(v => Math.round(limitar(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  const misturar = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  function rgbHsl([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min, s = l > .5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, s, l];
  }
  function hslRgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    if (!s) return [l * 255, l * 255, l * 255];
    const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }
  function luminancia(c) {
    const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
    return .2126 * r + .7152 * g + .0722 * b;
  }
  function contraste(a, b) {
    const la = luminancia(hexRgb(a)), lb = luminancia(hexRgb(b));
    return (Math.max(la, lb) + .05) / (Math.min(la, lb) + .05);
  }
  const trio = c => c.map(v => Math.round(limitar(v, 0, 255))).join(', ');

  /* ---------------------------------------------------------------- tema */
  function normalizar(t) {
    const n = Object.assign({}, PADRAO, t || {});
    for (const k of ['fundo', 'brilho', 'brilho2', 'texto', 'destaque']) if (!/^#[0-9a-f]{6}$/i.test(n[k])) n[k] = PADRAO[k];
    n.vidro = limitar(+n.vidro || 0, 0, 35); n.desfoque = limitar(+n.desfoque || 0, 0, 40); n.borda = limitar(+n.borda || 0, 0, 45);
    n.raio = limitar(+n.raio || 1, .2, 1.6); n.tamanho = limitar(+n.tamanho || 100, 85, 125); n.animado = !!n.animado;
    n.escalaTxt = ['padrao', 'grande', 'extra'].includes(n.escalaTxt) ? n.escalaTxt : 'padrao';
    n.altoContraste = !!n.altoContraste;
    n.modoAutoClaro = !!n.modoAutoClaro;
    n.rev = Number(t && t.rev) || TEMA_REV_ATUAL;
    n.ts = Number(t && t.ts) || 0;
    return n;
  }

  const mqClaro = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function temaEfetivo(t) {
    if (t.modoAutoClaro && mqClaro && mqClaro.matches && luminancia(hexRgb(t.fundo)) <= .45) {
      const nuvem = PRONTOS.find(p => p.nome && p.nome.includes('Claro')) || { fundo: '#e9edf3', brilho: '#b8c6e0', brilho2: '#d7deea', texto: '#0b1f4b', destaque: '#0b1f4b' };
      return Object.assign({}, t, { fundo: nuvem.fundo, brilho: nuvem.brilho, brilho2: nuvem.brilho2, texto: nuvem.texto, destaque: nuvem.destaque });
    }
    return t;
  }

  function aplicar(t) {
    t = normalizar(t);
    const ef = temaEfetivo(t);
    const raiz = document.documentElement.style, f = hexRgb(ef.fundo), claro = luminancia(f) > .45;
    const preto = [0, 0, 0], branco = [255, 255, 255];
    const [h, s, l] = rgbHsl(f);
    const ehWaves = !claro && (t.vidro === 0 || String(t.nome || '').toLowerCase().includes('waves'));
    const ehWavesPadrao = ehWaves && (ef.fundo === '#090a0d' || ef.fundo === '#08090c' || String(t.nome || '').toLowerCase().includes('waves'));
    const wavesBase = ehWavesPadrao ? [8, 9, 12] : f;
    const f0 = claro ? misturar(f, preto, .1) : (ehWaves ? wavesBase : misturar(f, preto, .62));
    const f1 = claro ? misturar(f, preto, .05) : (ehWaves ? wavesBase : misturar(f, preto, .35));
    const f2 = claro ? f : (ehWaves ? wavesBase : f);
    const f3 = claro ? misturar(f, branco, .35) : (ehWaves ? [18, 20, 26] : hslRgb(h, s, limitar(l + .08, 0, 1)));
    const f4 = claro ? misturar(f, branco, .6) : (ehWaves ? [26, 29, 38] : hslRgb(h, s, limitar(l + .17, 0, 1)));
    // texto em cima do destaque: o que tiver mais contraste entre o fundo, branco e quase preto
    const opcoes = [ef.fundo, '#ffffff', '#0b1020'];
    const sobre = opcoes.reduce((m, c) => contraste(c, ef.destaque) > contraste(m, ef.destaque) ? c : m, opcoes[0]);
    const vars = {
      '--f0': trio(f0), '--f1': trio(f1), '--f2': trio(f2), '--f3': trio(f3), '--f4': trio(f4),
      '--br': trio(hexRgb(ef.brilho)), '--br2': trio(hexRgb(ef.brilho2)), '--tx': trio(hexRgb(ef.texto)),
      '--ds': trio(hexRgb(ef.destaque)), '--sobre-ds': trio(hexRgb(sobre)),
      '--vidro-a': (t.vidro / 100).toFixed(3), '--borda-a': (t.borda / 100).toFixed(3),
      '--desfoque': t.desfoque + 'px', '--raio-f': String(t.raio)
    };
    for (const k in vars) raiz.setProperty(k, vars[k]);
    raiz.colorScheme = luminancia(hexRgb(ef.texto)) > .5 ? 'dark' : 'light';
    raiz.zoom = t.tamanho === 100 ? '' : String(t.tamanho / 100);
    document.documentElement.dataset.modo = claro ? 'claro' : 'escuro';
    document.documentElement.dataset.estilo = ehWaves ? 'waves' : 'vidro';
    document.documentElement.dataset.escala = t.escalaTxt;
    document.documentElement.dataset.contraste = t.altoContraste ? 'alto' : 'normal';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', rgbHex(f1));
    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) metaScheme.setAttribute('content', claro ? 'light' : 'dark');
    const marcar = () => document.body && document.body.classList.toggle('fundo-vivo', t.animado);
    if (document.body) marcar(); else document.addEventListener('DOMContentLoaded', marcar, { once: true });
    atual = t;
    if (window.GPCNexus && typeof window.GPCNexus.atualizarEstadoEsferas === 'function') {
      try { window.GPCNexus.atualizarEstadoEsferas('ocioso'); } catch (_) {}
    }
    return t;
  }

  function carregar() {
    try {
      const bruto = localStorage.getItem(CHAVE);
      if (bruto) {
        const parsed = JSON.parse(bruto);
        if (parsed && Number(parsed.rev || 0) >= TEMA_REV_ATUAL) {
          salvoLocal = true;
          return normalizar(parsed);
        }
        // Migração automática única da v2.8.0 para o padrão WAVES Obsidian preservando acessibilidade
        const migrado = normalizar(Object.assign({}, PADRAO, {
          escalaTxt: parsed && parsed.escalaTxt || 'padrao',
          altoContraste: !!(parsed && parsed.altoContraste),
          modoAutoClaro: !!(parsed && parsed.modoAutoClaro),
          tamanho: parsed && parsed.tamanho || 100,
          rev: TEMA_REV_ATUAL,
          ts: Date.now()
        }));
        try { localStorage.setItem(CHAVE, JSON.stringify(migrado)); } catch (_) { }
        salvoLocal = true;
        return migrado;
      }
      return normalizar();
    } catch (e) { return normalizar(); }
  }
  function salvar(t, opcoes) {
    opcoes = opcoes || {};
    const norm = normalizar(Object.assign({}, t || {}, { rev: TEMA_REV_ATUAL }));
    if (!opcoes.manterTs) norm.ts = Date.now();
    atual = norm;
    salvoLocal = true;
    try { localStorage.setItem(CHAVE, JSON.stringify(atual)); } catch (e) { }
    return atual;
  }
  function igualCompleto(a, b) {
    if (!a || !b) return false;
    return ['fundo', 'brilho', 'brilho2', 'texto', 'destaque'].every(k => String(a[k] || '').toLowerCase() === String(b[k] || '').toLowerCase()) &&
      ['vidro', 'desfoque', 'borda', 'raio', 'tamanho', 'animado', 'escalaTxt', 'altoContraste', 'modoAutoClaro'].every(k => a[k] === b[k]);
  }
  function aplicarRemoto(remoto) {
    if (!remoto || typeof remoto !== 'object') return false;
    if (Number(remoto.rev || 0) < TEMA_REV_ATUAL && atual && Number(atual.rev || 0) >= TEMA_REV_ATUAL) return false;
    const r = normalizar(remoto);
    if (atual && atual.ts && r.ts && r.ts < atual.ts) return false;
    if (igualCompleto(r, atual) && r.ts === (atual && atual.ts)) return false;
    aplicar(r);
    salvar(r, { manterTs: true });
    return true;
  }

  /* combinação harmoniosa ao acaso: fundo escuro, brilhos vizinhos no círculo de cores, destaque claro */
  function surpresa() {
    const r = (a, b) => a + Math.random() * (b - a);
    const h = r(0, 360), viz = h + (Math.random() < .5 ? -1 : 1) * r(25, 60);
    const comp = Math.random() < .35;
    return normalizar(Object.assign({}, atual, {
      nome: 'Surpresa',
      fundo: rgbHex(hslRgb(h, r(.5, .78), r(.09, .17))),
      brilho: rgbHex(hslRgb(h, r(.6, .85), r(.38, .52))),
      brilho2: rgbHex(hslRgb(viz, r(.55, .8), r(.28, .4))),
      texto: '#ffffff',
      destaque: Math.random() < .3 ? '#ffffff' : rgbHex(hslRgb(comp ? h + 180 : h, r(.75, 1), r(.74, .84)))
    }));
  }

  /* código para copiar e colar o tema em outro aparelho */
  function codigo(t) {
    const j = JSON.stringify(normalizar(t || atual));
    return 'GPC-TEMA:' + btoa(unescape(encodeURIComponent(j))).replace(/=+$/, '');
  }
  function lerCodigo(txt) {
    const m = String(txt || '').trim().match(/^GPC-TEMA:([A-Za-z0-9+/]+)$/);
    if (!m) throw new Error('Código de tema inválido');
    return normalizar(JSON.parse(decodeURIComponent(escape(atob(m[1])))));
  }

  atual = aplicar(carregar());
  if (mqClaro && mqClaro.addEventListener) {
    mqClaro.addEventListener('change', () => { if (atual && atual.modoAutoClaro) aplicar(atual); });
  }

  window.Tema = {
    PADRAO, PRONTOS, atual: () => Object.assign({}, atual), aplicar, salvar, surpresa, codigo, lerCodigo, contraste,
    temSalvoLocal: () => salvoLocal,
    igualCompleto,
    aplicarRemoto,
    previa: t => { t = normalizar(t); return `linear-gradient(135deg, ${t.brilho} 0%, ${t.fundo} 62%, ${t.brilho2} 100%)`; },
    igual: (a, b) => ['fundo', 'brilho', 'brilho2', 'texto', 'destaque'].every(k => String(a[k] || '').toLowerCase() === String(b[k] || '').toLowerCase()),
    sincronizarComPC: async (cx, forcarTs) => {
      try {
        const t = forcarTs ? salvar(atual) : normalizar(atual);
        if (!t.ts) t.ts = Date.now();
        const conn = cx || (typeof window !== 'undefined' && window.cx) || null;
        if (conn && !conn.demo && conn.online && typeof conn.pedirWebrtc === 'function') {
          try {
            const res = await conn.pedirWebrtc('webrtc_tema_salvar', { tema: t }, { tempo: 8000 });
            if (res && res.ok) return true;
          } catch (_) { }
        }
        if (typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname)) {
          const hdrs = typeof window.gpcAuthHeaders === 'function'
            ? window.gpcAuthHeaders({ 'Content-Type': 'application/json' })
            : { 'Content-Type': 'application/json' };
          const r = await fetch('/api/config', {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({ tema_personalizado: t })
          });
          if (r && r.ok) return true;
        }
        return false;
      } catch (e) {
        return false;
      }
    }
  };

  /* ---------------------------------------------------------------- formato automático (PC vs Celular) */
  const ouvintesFormato = [];
  let formatoAtual = '';
  let larguraAtual = '';
  let rafFormato = 0;

  function detectarFormato() {
    if (typeof window === 'undefined') return { formato: 'pc', largura: 'ampla' };
    const w = window.innerWidth || document.documentElement.clientWidth || 1024;
    const h = window.innerHeight || document.documentElement.clientHeight || 768;
    const ua = (navigator.userAgent || '').toLowerCase();
    const ehMobileUA = /iphone|ipod|android.*mobile|windows phone|blackberry|iemobile|opera mini/.test(ua);
    const ehIpad = /ipad/.test(ua) || (/macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1);
    const mqToque = window.matchMedia && window.matchMedia('(pointer: coarse)').matches && window.matchMedia('(hover: none)').matches;
    const menorLado = Math.min(w, h);

    let formato = 'pc';
    if (ehMobileUA || w < 860 || (mqToque && menorLado < 600 && !ehIpad)) {
      formato = 'celular';
    }
    const largura = formato === 'celular' ? 'compacta' : (w >= 1120 ? 'ampla' : 'media');
    return { formato, largura };
  }

  function aplicarFormato() {
    const { formato, largura } = detectarFormato();
    const mudou = formato !== formatoAtual || largura !== larguraAtual;
    formatoAtual = formato;
    larguraAtual = largura;
    const root = document.documentElement;
    if (root) {
      root.dataset.formato = formato;
      root.dataset.largura = largura;
    }
    if (mudou) {
      for (let i = 0; i < ouvintesFormato.length; i++) {
        try { ouvintesFormato[i](formato, largura); } catch (_) { }
      }
    }
    return formato;
  }

  function agendarFormato() {
    if (rafFormato) return;
    rafFormato = (window.requestAnimationFrame || setTimeout)(() => {
      rafFormato = 0;
      aplicarFormato();
    }, 16);
  }

  aplicarFormato();
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', agendarFormato, { passive: true });
    window.addEventListener('orientationchange', agendarFormato, { passive: true });
    const mqPtr = window.matchMedia && window.matchMedia('(pointer: coarse)');
    if (mqPtr && mqPtr.addEventListener) mqPtr.addEventListener('change', agendarFormato);
  }

  window.GPCFormato = {
    atual: () => formatoAtual || aplicarFormato(),
    largura: () => larguraAtual,
    ehPC: () => (formatoAtual || aplicarFormato()) === 'pc',
    ehCelular: () => (formatoAtual || aplicarFormato()) === 'celular',
    atualizar: aplicarFormato,
    inscrever: fn => {
      if (typeof fn === 'function' && !ouvintesFormato.includes(fn)) ouvintesFormato.push(fn);
    }
  };

  /* Hidratador CSSOM leve para suportar CSP estrita (style-src 'self' sem 'unsafe-inline') */
  const SEL_EST = '[data-w],[data-h],[data-sz],[data-bg],[data-shadow],[data-filter],[data-disp]';
  function aplicarEmNo(el) {
    if (!el || el.nodeType !== 1 || !el.dataset) return;
    const d = el.dataset;
    if (d.w !== undefined) { el.style.width = d.w; el.removeAttribute('data-w'); }
    if (d.h !== undefined) { el.style.height = d.h; el.removeAttribute('data-h'); }
    if (d.sz !== undefined) { const px = /^\d+(\.\d+)?$/.test(d.sz) ? d.sz + 'px' : d.sz; el.style.width = px; el.style.height = px; el.removeAttribute('data-sz'); }
    if (d.bg !== undefined) { el.style.background = d.bg; el.removeAttribute('data-bg'); }
    if (d.shadow !== undefined) { el.style.boxShadow = d.shadow; el.removeAttribute('data-shadow'); }
    if (d.filter !== undefined) { el.style.filter = d.filter; el.removeAttribute('data-filter'); }
    if (d.disp !== undefined) { el.style.display = d.disp; el.removeAttribute('data-disp'); }
  }
  function hidratarEstilos(raiz) {
    const alvo = raiz || document.body;
    if (!alvo || alvo.nodeType !== 1) return;
    if (alvo.matches && alvo.matches(SEL_EST)) aplicarEmNo(alvo);
    const nos = alvo.querySelectorAll ? alvo.querySelectorAll(SEL_EST) : [];
    for (let i = 0; i < nos.length; i++) aplicarEmNo(nos[i]);
  }
  window.GPCEstilo = { hidratar: hidratarEstilos };
  const iniciarObsEstilo = () => {
    if (!document.body || typeof MutationObserver !== 'function') return;
    hidratarEstilos(document.body);
    new MutationObserver(muts => {
      for (let i = 0; i < muts.length; i++) {
        const add = muts[i].addedNodes;
        for (let j = 0; j < add.length; j++) {
          if (add[j].nodeType === 1) hidratarEstilos(add[j]);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (typeof document !== 'undefined') {
    if (document.body) iniciarObsEstilo();
    else document.addEventListener('DOMContentLoaded', iniciarObsEstilo, { once: true });
  }
})();
