/**
 * TelaWebRTC - Motor Estilo Google Chrome Remote Desktop (WebRTC 60 FPS + Áudio Opus + 3 Monitores + Pinch-Zoom/Pan + Toque/Trackpad)
 * Embutido diretamente no #visor da aba Tela do Gerenciador PC, com fallback interativo completo em 4G/CGNAT.
 */
(function () {
  'use strict';

  const KEY_PERFIL = 'gpc_webrtc_perfil';
  const KEY_TURN = 'gpc_webrtc_turn';
  const KEY_MODO = 'gpc_crd_modo';

  let estado = {
    pc: null,
    dc: null,
    cx: null,
    visor: null,
    palcoEl: null,
    videoEl: null,
    badgeEl: null,
    kbdWrap: null,
    kbdInput: null,
    monitor: 0, // 0 = Todos os monitores (panorama contínuo), 1..N = monitor individual
    monitoresTotal: 3,
    perfil: 'equilibrado',
    modoControle: 'toque', // 'toque' (Toque Direto) | 'trackpad' (Mouse relativo)
    audioAtivo: false, // inicia mudo igual Chrome Remote Desktop (toque no ícone ativa áudio)
    conectado: false,
    conectando: false,
    fallbackAtivo: false,
    statsTimer: null,
    timeoutTimer: null,
    pingTimer: null,
    ultimoRtt: null,
    ultimoFps: null,
    roiAtivo: null, // {x0, y0, x1, y1} quando Zoom Inteligente HD 1:1 estiver ativo
    roiTimer: null,
    baseNatW: 0,
    baseNatH: 0,
    barraOculta: false,
    cursorEl: null,
    cursorPos: { x: 0.5, y: 0.5 },
    clipResolver: null,
    onFallback: null,
    onEstado: null,
    limparListeners: [],
    limparCanvas: []
  };

  // Estado da câmera (Pinch-to-Zoom + Pan suave em GPU)
  let vp = { scale: 1, tx: 0, ty: 0, minScale: 1, maxScale: 6 };

  try {
    const salvo = localStorage.getItem(KEY_PERFIL);
    if (salvo && ['ultra', 'equilibrado', 'eco'].includes(salvo)) estado.perfil = salvo;
    const modoSalvo = localStorage.getItem(KEY_MODO);
    if (modoSalvo && ['toque', 'trackpad'].includes(modoSalvo)) estado.modoControle = modoSalvo;
  } catch (e) {}

  function obterTurnConfig() {
    try {
      const raw = localStorage.getItem(KEY_TURN);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      return obj && obj.urls ? obj : null;
    } catch (e) {
      return null;
    }
  }

  function salvarTurnConfig(cfg) {
    try {
      if (!cfg || !cfg.urls) localStorage.removeItem(KEY_TURN);
      else localStorage.setItem(KEY_TURN, JSON.stringify(cfg));
    } catch (e) {}
  }

  function obterPerfil() {
    return estado.perfil;
  }

  function obterModoControle() {
    return estado.modoControle;
  }

  function definirModoControle(modo) {
    if (!['toque', 'trackpad'].includes(modo)) return estado.modoControle;
    estado.modoControle = modo;
    try { localStorage.setItem(KEY_MODO, modo); } catch (e) {}
    atualizarCursorLocal();
    atualizarStatusUI();
    return estado.modoControle;
  }

  function atualizarCursorLocal() {
    const el = estado.cursorEl || (estado.visor && estado.visor.querySelector('#crd-cursor-local'));
    if (!el || !estado.visor) return;
    const vis = estado.modoControle === 'trackpad';
    el.hidden = !vis;
    if (vis) {
      const r = estado.visor.getBoundingClientRect();
      const px = Math.max(4, Math.min((r.width || 360) - 4, estado.cursorPos.x * (r.width || 360)));
      const py = Math.max(4, Math.min((r.height || 640) - 4, estado.cursorPos.y * (r.height || 640)));
      el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
    }
  }

  function moverCursorLocal(dx, dy) {
    if (!estado.visor) return;
    const r = estado.visor.getBoundingClientRect();
    const w = r.width || 360, h = r.height || 640;
    estado.cursorPos.x = Math.max(0.01, Math.min(0.99, estado.cursorPos.x + dx / w));
    estado.cursorPos.y = Math.max(0.01, Math.min(0.99, estado.cursorPos.y + dy / h));
    atualizarCursorLocal();
  }

  function alternarBarraOculta(forcar) {
    const shell = document.getElementById('crd-shell');
    if (!shell) return false;
    estado.barraOculta = typeof forcar === 'boolean' ? forcar : !estado.barraOculta;
    shell.classList.toggle('crd-bar-oculta', estado.barraOculta);
    setTimeout(() => aplicarTransformViewport(false), 60);
    atualizarStatusUI();
    return estado.barraOculta;
  }

  function alternarModoControle() {
    return definirModoControle(estado.modoControle === 'toque' ? 'trackpad' : 'toque');
  }

  function atualizarBadge(texto, classe) {
    const el = estado.badgeEl || document.getElementById('crd-status-pill') || document.getElementById('rtc-stats-pill');
    if (!el) return;
    el.textContent = texto;
    el.className = 'rtc-pill ' + (classe || '');
  }

  function atualizarStatusUI() {
    if (estado.onEstado) {
      try {
        estado.onEstado(estado.conectado ? 'conectado' : (estado.conectando ? 'conectando' : 'fallback'), {
          monitor: estado.monitor,
          modo: estado.modoControle,
          audio: audioAtivo(),
          zoom: Math.round(vp.scale * 10) / 10,
          roiHd: !!estado.roiAtivo,
          barraOculta: !!estado.barraOculta,
          fps: estado.ultimoFps,
          rtt: estado.ultimoRtt
        });
      } catch (_) {}
    }
  }

  // Envia evento via WebRTC DataChannel (baixa latência) ou traduz automaticamente para fallback MQTT/HTTP
  let ultimoFallbackMove = 0;
  function enviarControle(payload) {
    if (estado.dc && estado.dc.readyState === 'open') {
      try {
        estado.dc.send(JSON.stringify(payload));
        return true;
      } catch (e) {}
    }
    // Fallback interativo 4G/MQTT (garante controle completo mesmo quando WebRTC UDP é bloqueado)
    const cx = estado.cx;
    if (!cx || cx.demo) return false;
    const t = payload.t;
    const mon = estado.monitor;
    if (t === 'click') {
      if (payload.x != null && payload.y != null) cx.pedir('mouse', { tipo: 'posicao_absoluta', relX: payload.x, relY: payload.y, monitor: mon }).catch(() => {});
      else cx.pedir('mouse', { tipo: 'clique' }).catch(() => {});
      return true;
    }
    if (t === 'dblclick') {
      if (payload.x != null && payload.y != null) cx.pedir('mouse', { tipo: 'duplo_clique_abs', relX: payload.x, relY: payload.y, monitor: mon }).catch(() => {});
      else cx.pedir('mouse', { tipo: 'duplo_clique' }).catch(() => {});
      return true;
    }
    if (t === 'rclick') {
      if (payload.x != null && payload.y != null) cx.pedir('mouse', { tipo: 'clique_direito_abs', relX: payload.x, relY: payload.y, monitor: mon }).catch(() => {});
      else cx.pedir('mouse', { tipo: 'clique_direito' }).catch(() => {});
      return true;
    }
    if (t === 'down') {
      if (payload.x != null && payload.y != null) cx.pedir('mouse', { tipo: 'descer_abs', relX: payload.x, relY: payload.y, monitor: mon }).catch(() => {});
      else cx.pedir('mouse', { tipo: 'descer' }).catch(() => {});
      return true;
    }
    if (t === 'up') {
      if (payload.x != null && payload.y != null) cx.pedir('mouse', { tipo: 'subir_abs', relX: payload.x, relY: payload.y, monitor: mon }).catch(() => {});
      else cx.pedir('mouse', { tipo: 'subir' }).catch(() => {});
      return true;
    }
    if (t === 'move' || t === 'rmove') {
      const agora = performance.now();
      if (agora - ultimoFallbackMove < 95) return false;
      ultimoFallbackMove = agora;
      if (t === 'rmove') cx.pedir('mouse', { tipo: 'mover', dx: Math.round(payload.dx || 0), dy: Math.round(payload.dy || 0) }).catch(() => {});
      else if (payload.x != null && payload.y != null) cx.pedir('mouse', { tipo: 'mover_abs', relX: payload.x, relY: payload.y, monitor: mon }).catch(() => {});
      return true;
    }
    if (t === 'wheel') {
      const w = -Math.round((payload.dy || 0) / 36) || (payload.dy > 0 ? -1 : 1);
      if (payload.x != null && payload.y != null) cx.pedir('mouse', { tipo: 'rolar_abs', relX: payload.x, relY: payload.y, wheel: w, monitor: mon }).catch(() => {});
      else cx.pedir('mouse', { tipo: 'rolar', wheel: w }).catch(() => {});
      return true;
    }
    if (t === 'text' && payload.s) {
      cx.pedir('digitar', { texto: payload.s, enviar: false }).catch(() => {});
      return true;
    }
    if (t === 'key' && payload.k) {
      const mapa = { Enter: 'enter', Backspace: 'backspace', Escape: 'esc', Tab: 'tab', Delete: 'delete', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
      const k = mapa[payload.k] || payload.k.toLowerCase();
      const partes = [];
      if (payload.ctrl) partes.push('ctrl');
      if (payload.alt) partes.push('alt');
      if (payload.shift) partes.push('shift');
      partes.push(k);
      cx.pedir('teclas', { combinacao: partes.join('+') }).catch(() => {});
      return true;
    }
    if (t === 'shortcut' && payload.combo) {
      cx.pedir('teclas', { combinacao: payload.combo }).catch(() => {});
      return true;
    }
    return false;
  }

  function enviarAtalho(combo) {
    return enviarControle({ t: 'shortcut', combo });
  }

  function enviarTecla(k, mods) {
    mods = mods || {};
    return enviarControle({ t: 'key', k, ctrl: !!mods.ctrl, alt: !!mods.alt, shift: !!mods.shift });
  }

  // ---- Motor de Câmera (Zoom + Pan GPU) idêntico ao Google Chrome Remote Desktop ----
  function obterMediaAtiva(visor) {
    if (!visor) return null;
    if (estado.videoEl && estado.conectado && estado.videoEl.videoWidth > 0) return estado.videoEl;
    const img = visor.querySelector('#img-tela');
    if (img && img.style.display !== 'none') return img;
    const svg = visor.querySelector('.crd-palco svg, svg');
    if (svg) return svg;
    return estado.videoEl || img;
  }

  function obterDimensoesBase(visor) {
    const rect = visor.getBoundingClientRect();
    const vw = rect.width || 1, vh = rect.height || 1;
    const m = obterMediaAtiva(visor);
    let natW = vw, natH = vh;
    if (estado.roiAtivo && estado.baseNatW && estado.baseNatH) {
      natW = estado.baseNatW;
      natH = estado.baseNatH;
    } else if (m) {
      if (m.tagName === 'VIDEO' && m.videoWidth && m.videoHeight) {
        natW = m.videoWidth;
        natH = m.videoHeight;
        estado.baseNatW = natW;
        estado.baseNatH = natH;
      } else if (m.tagName === 'IMG' && m.naturalWidth && m.naturalHeight) {
        natW = m.naturalWidth;
        natH = m.naturalHeight;
      } else if (m.tagName === 'svg' || m.tagName === 'SVG') {
        const vb = m.viewBox && m.viewBox.baseVal;
        if (vb && vb.width && vb.height) { natW = vb.width; natH = vb.height; }
      }
    }
    const vr = natW / natH;
    const rr = vw / vh;
    let baseW = vw, baseH = vh, baseOffX = 0, baseOffY = 0;
    if (vr > rr) {
      baseH = vw / vr;
      baseOffY = (vh - baseH) / 2;
    } else {
      baseW = vh * vr;
      baseOffX = (vw - baseW) / 2;
    }
    return { vw, vh, baseW, baseH, baseOffX, baseOffY, natW, natH };
  }

  function aplicarTransformViewport(suave) {
    const visor = estado.visor;
    const palco = estado.palcoEl || (visor && visor.querySelector('.crd-palco'));
    if (!visor || !palco) return;
    const { vw, vh, baseW, baseH, baseOffX, baseOffY } = obterDimensoesBase(visor);
    vp.scale = Math.max(vp.minScale, Math.min(vp.maxScale, vp.scale));
    if (vp.scale <= 1.01) {
      vp.scale = 1;
      vp.tx = 0;
      vp.ty = 0;
    } else {
      const scaledW = baseW * vp.scale;
      const scaledH = baseH * vp.scale;
      if (scaledW <= vw) {
        vp.tx = (vw - scaledW) / 2 - baseOffX * vp.scale;
      } else {
        const minTx = vw - (baseOffX + baseW) * vp.scale;
        const maxTx = -baseOffX * vp.scale;
        vp.tx = Math.max(minTx, Math.min(maxTx, vp.tx));
      }
      if (scaledH <= vh) {
        vp.ty = (vh - scaledH) / 2 - baseOffY * vp.scale;
      } else {
        const minTy = vh - (baseOffY + baseH) * vp.scale;
        const maxTy = -baseOffY * vp.scale;
        vp.ty = Math.max(minTy, Math.min(maxTy, vp.ty));
      }
    }
    palco.style.transition = suave ? 'transform .22s cubic-bezier(.2,.8,.2,1)' : 'none';
    palco.style.transform = `translate3d(${vp.tx.toFixed(2)}px, ${vp.ty.toFixed(2)}px, 0) scale(${vp.scale.toFixed(4)})`;
    visor.classList.toggle('com-zoom', vp.scale > 1.05);
    const shell = document.getElementById('crd-shell');
    if (shell) shell.classList.toggle('com-zoom', vp.scale > 1.05);
    posicionarVideoRoi();
    atualizarCursorLocal();
    atualizarStatusUI();
  }

  function posicionarVideoRoi() {
    const v = estado.videoEl;
    const visor = estado.visor;
    if (!v || !visor) return;
    if (!estado.roiAtivo) {
      v.style.position = '';
      v.style.left = '';
      v.style.top = '';
      v.style.width = '';
      v.style.height = '';
      v.style.objectFit = '';
      return;
    }
    const { baseW, baseH, baseOffX, baseOffY } = obterDimensoesBase(visor);
    const r = estado.roiAtivo;
    v.style.position = 'absolute';
    v.style.left = (baseOffX + r.x0 * baseW).toFixed(2) + 'px';
    v.style.top = (baseOffY + r.y0 * baseH).toFixed(2) + 'px';
    v.style.width = ((r.x1 - r.x0) * baseW).toFixed(2) + 'px';
    v.style.height = ((r.y1 - r.y0) * baseH).toFixed(2) + 'px';
    v.style.objectFit = 'fill';
  }

  function agendarAtualizacaoRoi() {
    clearTimeout(estado.roiTimer);
    if (!estado.conectado || !estado.visor) return;
    estado.roiTimer = setTimeout(() => {
      if (!estado.conectado || !estado.visor) return;
      const ehPano = estado.monitor === 0;
      const limReset = ehPano ? 1.85 : 1.35;
      const limAtivar = ehPano ? 2.2 : 1.55;
      if (vp.scale < limReset) {
        if (estado.roiAtivo) enviarControle({ t: 'roi', reset: true });
        return;
      }
      if (vp.scale < limAtivar) return;
      const { vw, vh, baseW, baseH, baseOffX, baseOffY } = obterDimensoesBase(estado.visor);
      const visX0 = ((-vp.tx) / vp.scale - baseOffX) / baseW;
      const visY0 = ((-vp.ty) / vp.scale - baseOffY) / baseH;
      const visX1 = ((vw - vp.tx) / vp.scale - baseOffX) / baseW;
      const visY1 = ((vh - vp.ty) / vp.scale - baseOffY) / baseH;
      const padX = Math.max(0.05, (visX1 - visX0) * 0.25);
      const padY = Math.max(0.08, (visY1 - visY0) * 0.25);
      const x0 = Math.max(0, Math.min(0.9, visX0 - padX));
      const y0 = Math.max(0, Math.min(0.9, visY0 - padY));
      const x1 = Math.max(x0 + 0.08, Math.min(1, visX1 + padX));
      const y1 = Math.max(y0 + 0.08, Math.min(1, visY1 + padY));
      if (estado.roiAtivo &&
          visX0 >= estado.roiAtivo.x0 + 0.01 && visX1 <= estado.roiAtivo.x1 - 0.01 &&
          visY0 >= estado.roiAtivo.y0 + 0.01 && visY1 <= estado.roiAtivo.y1 - 0.01) {
        return; // janela atual ainda está totalmente coberta pelo recorte HD ativo
      }
      enviarControle({ t: 'roi', x0: +x0.toFixed(4), y0: +y0.toFixed(4), x1: +x1.toFixed(4), y1: +y1.toFixed(4) });
    }, 240);
  }

  async function colarDoCelularNoPC(textoOpcional) {
    let txt = typeof textoOpcional === 'string' ? textoOpcional : '';
    if (!txt && navigator.clipboard && navigator.clipboard.readText) {
      try { txt = await navigator.clipboard.readText(); } catch (_) {}
    }
    if (!txt) {
      txt = prompt('Cole aqui o texto para enviar ao PC (Ctrl+V):', '') || '';
    }
    if (!txt) return false;
    if (estado.dc && estado.dc.readyState === 'open') {
      enviarControle({ t: 'clip_set', s: txt, colar: true });
      return true;
    }
    if (estado.cx && estado.cx.pedirWebrtc && !estado.cx.demo) {
      try {
        const rw = await estado.cx.pedirWebrtc('webrtc_clipboard_colar', { texto: txt, colar: true }, { tempo: 5000 });
        if (rw && rw.ok) return true;
      } catch (_) {}
    }
    if (estado.cx) {
      await estado.cx.pedir('clipboard_colar', { texto: txt, colar: true }).catch(() => {});
      return true;
    }
    return false;
  }

  async function copiarDoPCParaCelular() {
    let txt = '';
    if (estado.dc && estado.dc.readyState === 'open') {
      txt = await new Promise(resolve => {
        const tm = setTimeout(() => { estado.clipResolver = null; resolve(''); }, 2500);
        estado.clipResolver = val => { clearTimeout(tm); estado.clipResolver = null; resolve(String(val || '')); };
        enviarControle({ t: 'clip_get' });
      });
    } else if (estado.cx && estado.cx.pedirWebrtc && !estado.cx.demo) {
      try {
        const rw = await estado.cx.pedirWebrtc('webrtc_clipboard_ler', {}, { tempo: 5000 });
        txt = (rw && rw.texto) || '';
      } catch (_) {}
    }
    if (!txt && estado.cx && !(estado.dc && estado.dc.readyState === 'open')) {
      try {
        const r = await estado.cx.pedir('clipboard_ler', {}, { tempo: 5000 });
        txt = (r && r.texto) || '';
      } catch (_) {}
    }
    if (!txt) return { ok: false, texto: '' };
    let copiado = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(txt); copiado = true; } catch (_) {}
    }
    return { ok: true, copiado, texto: txt };
  }

  async function sincronizarTurnComPC(cx, turnObj) {
    if (!cx || !cx.pedirWebrtc || cx.demo) return false;
    try {
      const r = await cx.pedirWebrtc('webrtc_turn_salvar', { turn: turnObj || null }, { tempo: 6000 });
      return !!(r && r.ok);
    } catch (_) {
      return false;
    }
  }

  function resetarZoom(suave) {
    vp.scale = 1;
    vp.tx = 0;
    vp.ty = 0;
    if (estado.roiAtivo) {
      estado.roiAtivo = null;
      enviarControle({ t: 'roi', reset: true });
    }
    aplicarTransformViewport(suave !== false);
  }

  function alternarAjusteTela() {
    const visor = estado.visor;
    if (!visor) return resetarZoom(true);
    if (vp.scale > 1.15) return resetarZoom(true);
    // Dá zoom ergonômico encaixando a altura do monitor central no visor (ideal em 3 monitores no iPhone)
    const { vw, vh, baseW, baseH, baseOffX, baseOffY } = obterDimensoesBase(visor);
    const alvoScale = Math.max(1.8, Math.min(4.2, (vh * 0.72) / Math.max(1, baseH)));
    const midX = vw / 2, midY = vh / 2;
    const oldScale = vp.scale;
    vp.scale = alvoScale;
    vp.tx = midX - (midX - vp.tx) * (vp.scale / oldScale);
    vp.ty = midY - (midY - vp.ty) * (vp.scale / oldScale);
    aplicarTransformViewport(true);
    agendarAtualizacaoRoi();
  }

  function zoomEmPonto(novoScale, clientX, clientY) {
    const visor = estado.visor;
    if (!visor) return;
    const rect = visor.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const oldScale = vp.scale;
    const clamped = Math.max(vp.minScale, Math.min(vp.maxScale, novoScale));
    const ratio = clamped / oldScale;
    vp.scale = clamped;
    vp.tx = px - (px - vp.tx) * ratio;
    vp.ty = py - (py - vp.ty) * ratio;
    aplicarTransformViewport(false);
  }

  function zoomMais() {
    const visor = estado.visor;
    if (!visor) return;
    const r = visor.getBoundingClientRect();
    zoomEmPonto(Math.min(vp.maxScale, vp.scale * 1.4), r.left + r.width / 2, r.top + r.height / 2);
    agendarAtualizacaoRoi();
  }

  function zoomMenos() {
    const visor = estado.visor;
    if (!visor) return;
    const r = visor.getBoundingClientRect();
    const alvo = vp.scale / 1.4;
    if (alvo <= 1.08) return resetarZoom(true);
    zoomEmPonto(alvo, r.left + r.width / 2, r.top + r.height / 2);
    agendarAtualizacaoRoi();
  }

  function cliqueDireitoCentro() {
    const visor = estado.visor;
    if (!visor) return false;
    const r = visor.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (estado.modoControle === 'trackpad') {
      enviarControle({ t: 'rclick' });
    } else {
      const c = coordsRelNoVisor(visor, cx, cy) || { x: 0.5, y: 0.5 };
      enviarControle({ t: 'rclick', x: c.x, y: c.y });
    }
    mostrarRipple(visor, cx, cy, 'rclick');
    if (navigator.vibrate) navigator.vibrate([18, 25, 18]);
    return true;
  }

  function coordsRelNoVisor(visor, clientX, clientY) {
    const { baseW, baseH, baseOffX, baseOffY } = obterDimensoesBase(visor);
    const vRect = visor.getBoundingClientRect();
    const x = ((clientX - vRect.left - vp.tx) / vp.scale - baseOffX) / baseW;
    const y = ((clientY - vRect.top - vp.ty) / vp.scale - baseOffY) / baseH;
    if (x < -0.02 || x > 1.02 || y < -0.02 || y > 1.02) return null;
    return {
      x: Math.round(Math.max(0, Math.min(1, x)) * 10000) / 10000,
      y: Math.round(Math.max(0, Math.min(1, y)) * 10000) / 10000
    };
  }

  function mostrarRipple(visor, clientX, clientY, tipo) {
    if (!visor) return;
    const rect = visor.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = 'crd-ripple ' + (tipo || 'click');
    el.style.left = (clientX - rect.left) + 'px';
    el.style.top = (clientY - rect.top) + 'px';
    visor.appendChild(el);
    setTimeout(() => el.remove(), 460);
  }

  function garantirEstruturaPalco(visor) {
    let palco = visor.querySelector('.crd-palco');
    if (!palco) {
      palco = document.createElement('div');
      palco.className = 'crd-palco';
      palco.id = 'crd-palco';
      // Move mídia existente (#img-tela ou svg demo) para dentro do palco zoomável
      Array.from(visor.children).forEach(ch => {
        if (ch.id === 'img-tela' || ch.tagName === 'SVG' || ch.tagName === 'svg' || ch.classList.contains('carregando')) {
          palco.appendChild(ch);
        }
      });
      visor.prepend(palco);
    }
    estado.palcoEl = palco;

    if (!visor.querySelector('#crd-cursor-local')) {
      const cur = document.createElement('div');
      cur.id = 'crd-cursor-local';
      cur.className = 'crd-cursor-local';
      cur.hidden = estado.modoControle !== 'trackpad';
      cur.setAttribute('aria-hidden', 'true');
      cur.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2l14 10-6.2 1.2L9.2 20 4 2z" fill="#fff" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/></svg>';
      visor.appendChild(cur);
      estado.cursorEl = cur;
    } else {
      estado.cursorEl = visor.querySelector('#crd-cursor-local');
    }

    if (!visor.querySelector('.crd-kbd-wrap')) {
      const kWrap = document.createElement('div');
      kWrap.className = 'crd-kbd-wrap';
      kWrap.id = 'crd-kbd-wrap';
      kWrap.innerHTML = `
        <div class="crd-teclas-esp">
          <button type="button" data-crd-clip="colar" data-dica="Colar do celular no PC" aria-label="Colar do celular no PC">📋</button>
          <button type="button" data-crd-clip="copiar" data-dica="Copiar do PC para o celular" aria-label="Copiar do PC para o celular">📥</button>
          <button type="button" data-crd-key="Escape">Esc</button>
          <button type="button" data-crd-key="Tab">Tab</button>
          <button type="button" data-crd-combo="win">Win</button>
          <button type="button" data-crd-combo="ctrl+c">Ctrl+C</button>
          <button type="button" data-crd-combo="ctrl+v">Ctrl+V</button>
          <button type="button" data-crd-combo="ctrl+z">Ctrl+Z</button>
          <button type="button" data-crd-combo="alt+tab">Alt+Tab</button>
          <button type="button" data-crd-key="Delete">Del</button>
          <button type="button" data-crd-key="ArrowLeft">←</button>
          <button type="button" data-crd-key="ArrowUp">↑</button>
          <button type="button" data-crd-key="ArrowDown">↓</button>
          <button type="button" data-crd-key="ArrowRight">→</button>
        </div>
        <div class="crd-kbd-linha">
          <input type="text" class="rtc-kbd-input visivel" id="rtc-kbd-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Digite para enviar ao PC…">
          <button type="button" class="crd-kbd-fechar" data-crd-kbd-fechar="1" aria-label="Fechar teclado">✕</button>
        </div>`;
      visor.appendChild(kWrap);
      estado.kbdWrap = kWrap;
      estado.kbdInput = kWrap.querySelector('#rtc-kbd-input');

      kWrap.addEventListener('click', e => {
        e.stopPropagation();
        const btClip = e.target.closest('[data-crd-clip]');
        if (btClip) {
          const ac = btClip.dataset.crdClip;
          if (ac === 'colar') {
            colarDoCelularNoPC().then(ok => {
              if (ok && window.dispatchEvent) window.dispatchEvent(new CustomEvent('gpc:aviso', { detail: { ic: 'copiar', txt: 'Colado no PC (Ctrl+V)!' } }));
            });
          } else if (ac === 'copiar') {
            copiarDoPCParaCelular().then(res => {
              if (res && res.ok) {
                const msg = res.copiado ? 'Copiado do PC para o iPhone!' : ('Área de transferência do PC: ' + res.texto.slice(0, 80));
                if (!res.copiado) prompt('Texto copiado do PC (selecione para copiar):', res.texto);
                window.dispatchEvent(new CustomEvent('gpc:aviso', { detail: { ic: 'copiar', txt: msg } }));
              } else {
                window.dispatchEvent(new CustomEvent('gpc:aviso', { detail: { ic: 'info', txt: 'Área de transferência do PC vazia' } }));
              }
            });
          }
          if (navigator.vibrate) navigator.vibrate(12);
          return;
        }
        const btK = e.target.closest('[data-crd-key]');
        if (btK) {
          enviarTecla(btK.dataset.crdKey);
          if (navigator.vibrate) navigator.vibrate(10);
          return;
        }
        const btC = e.target.closest('[data-crd-combo]');
        if (btC) {
          enviarAtalho(btC.dataset.crdCombo);
          if (navigator.vibrate) navigator.vibrate(12);
          return;
        }
        if (e.target.closest('[data-crd-kbd-fechar]')) {
          fecharTeclado();
        }
      });

      const kbd = estado.kbdInput;
      if (kbd) {
        kbd.addEventListener('input', () => {
          const val = kbd.value;
          if (val) {
            enviarControle({ t: 'text', s: val });
            kbd.value = '';
          }
        });
        kbd.addEventListener('keydown', e => {
          if (['Enter', 'Backspace', 'Escape', 'Tab', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            enviarControle({ t: 'key', k: e.key, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey });
          }
        });
      }
    } else {
      estado.kbdWrap = visor.querySelector('.crd-kbd-wrap');
      estado.kbdInput = visor.querySelector('#rtc-kbd-input');
    }
    return palco;
  }

  // Conecta todos os gestos estilo Chrome Remote Desktop no #visor (funciona em WebRTC, 4G Fallback e Demo!)
  function montarInteracaoVisor(visor, cx, monitorInicial, onEstado) {
    if (!visor) return;
    estado.limparCanvas.forEach(fn => { try { fn(); } catch (_) {} });
    estado.limparCanvas = [];

    estado.visor = visor;
    if (cx) estado.cx = cx;
    if (monitorInicial != null) estado.monitor = Number(monitorInicial);
    if (typeof onEstado === 'function') estado.onEstado = onEstado;
    garantirEstruturaPalco(visor);
    resetarZoom(false);

    let ultimoMove = 0;

    // --- Mouse Desktop ---
    const onPointerDown = e => {
      if (e.pointerType === 'touch') return;
      if (e.target.closest('.crd-kbd-wrap, .rtc-hud')) return;
      e.stopPropagation();
      if (estado.videoEl) estado.videoEl.focus();
      const c = coordsRelNoVisor(visor, e.clientX, e.clientY);
      if (!c) return;
      enviarControle({ t: 'down', b: e.button, x: c.x, y: c.y });
    };
    const onPointerMove = e => {
      if (e.pointerType === 'touch') return;
      if (e.target.closest('.crd-kbd-wrap, .rtc-hud')) return;
      const agora = performance.now();
      if (agora - ultimoMove < 16) return;
      ultimoMove = agora;
      const c = coordsRelNoVisor(visor, e.clientX, e.clientY);
      if (c) enviarControle({ t: 'move', x: c.x, y: c.y });
    };
    const onPointerUp = e => {
      if (e.pointerType === 'touch') return;
      if (e.target.closest('.crd-kbd-wrap, .rtc-hud')) return;
      e.stopPropagation();
      const c = coordsRelNoVisor(visor, e.clientX, e.clientY);
      if (c) enviarControle({ t: 'up', b: e.button, x: c.x, y: c.y });
    };
    const onContext = e => {
      if (e.target.closest('.crd-kbd-wrap')) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const onWheel = e => {
      if (e.target.closest('.crd-kbd-wrap')) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey || e.metaKey) {
        const fator = e.deltaY < 0 ? 1.16 : 0.86;
        zoomEmPonto(vp.scale * fator, e.clientX, e.clientY);
        agendarAtualizacaoRoi();
        return;
      }
      const c = coordsRelNoVisor(visor, e.clientX, e.clientY);
      if (!c) return;
      const dy = Math.round(Math.max(-360, Math.min(360, e.deltaY * 1.4)));
      const dx = Math.round(Math.max(-360, Math.min(360, e.deltaX * 1.4)));
      enviarControle({ t: 'wheel', dx, dy, x: c.x, y: c.y });
    };
    const onKeyDown = e => {
      if (document.activeElement && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      if (e.key === 'F12') return;
      e.preventDefault();
      e.stopPropagation();
      enviarControle({ t: 'key', k: e.key, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey });
    };

    // --- Máquina de Gestos Touch Estilo Google Chrome Remote Desktop ---
    let g = {
      modo: null, // 'one' | 'pan' | 'drag' | 'trackpad_move' | 'two_decide' | 'pinch' | 'scroll' | 'three' | 'long_done'
      sx: 0, sy: 0, lx: 0, ly: 0,
      armado: false,
      downEnviado: false,
      holdTimer: null,
      rclickTimer: null,
      ultTapTs: 0, ultTapX: 0, ultTapY: 0,
      d0: 0, s0: 1, tx0: 0, ty0: 0,
      mx0: 0, my0: 0, lmx: 0, lmy: 0,
      twoStartTs: 0, twoMoved: false,
      threeStartTs: 0, threeMoved: false
    };

    const limparTimers = () => {
      clearTimeout(g.holdTimer);
      clearTimeout(g.rclickTimer);
      g.holdTimer = null;
      g.rclickTimer = null;
    };

    const onTouchStart = e => {
      if (e.target.closest('.crd-kbd-wrap, .rtc-hud')) return;
      e.stopPropagation();
      limparTimers();

      if (e.touches.length === 1) {
        const t0 = e.touches[0];
        g.modo = 'one';
        g.sx = g.lx = t0.clientX;
        g.sy = g.ly = t0.clientY;
        g.armado = false;
        g.downEnviado = false;

        // Segurar 320ms: arma modo Arrastar/Seleção Retangular Azul (igual 00:26-00:30 do vídeo!)
        g.holdTimer = setTimeout(() => {
          if (g.modo === 'one') {
            g.armado = true;
            mostrarRipple(visor, g.sx, g.sy, 'drag');
            if (navigator.vibrate) navigator.vibrate(14);
          }
        }, 320);

        // Segurar parado 680ms sem arrastar: Clique Direito!
        g.rclickTimer = setTimeout(() => {
          if (g.modo === 'one' && g.armado && !g.downEnviado) {
            g.modo = 'long_done';
            if (estado.modoControle === 'trackpad') {
              enviarControle({ t: 'rclick' });
            } else {
              const c = coordsRelNoVisor(visor, g.sx, g.sy);
              if (c) enviarControle({ t: 'rclick', x: c.x, y: c.y });
            }
            mostrarRipple(visor, g.sx, g.sy, 'rclick');
            if (navigator.vibrate) navigator.vibrate([22, 28, 22]);
          }
        }, 680);
      } else if (e.touches.length === 2) {
        const a = e.touches[0], b = e.touches[1];
        if (g.downEnviado) {
          enviarControle({ t: 'up', b: 0 });
          g.downEnviado = false;
        }
        g.modo = 'two_decide';
        g.d0 = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY) || 1;
        g.s0 = vp.scale;
        g.tx0 = vp.tx;
        g.ty0 = vp.ty;
        g.mx0 = g.lmx = (a.clientX + b.clientX) / 2;
        g.my0 = g.lmy = (a.clientY + b.clientY) / 2;
        g.twoStartTs = performance.now();
        g.twoMoved = false;
      } else if (e.touches.length === 3) {
        if (g.downEnviado) {
          enviarControle({ t: 'up', b: 0 });
          g.downEnviado = false;
        }
        g.modo = 'three';
        g.threeStartTs = performance.now();
        g.threeMoved = false;
      }
    };

    const onTouchMove = e => {
      if (e.target.closest('.crd-kbd-wrap, .rtc-hud')) return;

      if (e.touches.length === 1 && ['one', 'pan', 'drag', 'trackpad_move'].includes(g.modo)) {
        e.preventDefault();
        const t0 = e.touches[0];
        const x = t0.clientX, y = t0.clientY;
        const dist = Math.hypot(x - g.sx, y - g.sy);

        if (g.modo === 'one' && dist > 9) {
          clearTimeout(g.rclickTimer);
          clearTimeout(g.holdTimer);
          if (g.armado) {
            // Arrasto armado -> segura botão esquerdo e desenha caixa de seleção azul do Windows!
            g.modo = 'drag';
            if (estado.modoControle === 'trackpad') {
              enviarControle({ t: 'down', b: 0 });
            } else {
              const cs = coordsRelNoVisor(visor, g.sx, g.sy);
              if (cs) enviarControle({ t: 'down', b: 0, x: cs.x, y: cs.y });
            }
            g.downEnviado = true;
          } else if (estado.modoControle === 'trackpad') {
            g.modo = 'trackpad_move';
          } else if (vp.scale > 1.03) {
            // Com zoom ativo no modo Toque: 1 dedo faz Pan fluido entre os 3 monitores!
            g.modo = 'pan';
          } else {
            // Em 1x no modo Toque: arrastar imediatamente também seleciona/arrasta!
            g.modo = 'drag';
            const cs = coordsRelNoVisor(visor, g.sx, g.sy);
            if (cs) {
              enviarControle({ t: 'down', b: 0, x: cs.x, y: cs.y });
              g.downEnviado = true;
            }
          }
        }

        if (g.modo === 'pan') {
          vp.tx += (x - g.lx);
          vp.ty += (y - g.ly);
          aplicarTransformViewport(false);
        } else if (g.modo === 'drag') {
          const dxD = x - g.lx, dyD = y - g.ly;
          if (estado.modoControle === 'trackpad') moverCursorLocal(dxD * 1.65, dyD * 1.65);
          const agora = performance.now();
          if (agora - ultimoMove >= 16) {
            ultimoMove = agora;
            if (estado.modoControle === 'trackpad') {
              const sens = 1.65;
              enviarControle({ t: 'rmove', dx: dxD * sens, dy: dyD * sens });
            } else {
              const c = coordsRelNoVisor(visor, x, y);
              if (c) enviarControle({ t: 'move', x: c.x, y: c.y });
            }
          }
        } else if (g.modo === 'trackpad_move') {
          const dxRaw = x - g.lx, dyRaw = y - g.ly;
          const vel = Math.hypot(dxRaw, dyRaw);
          const ganho = Math.min(3.4, 1.35 + vel * 0.06);
          moverCursorLocal(dxRaw * ganho, dyRaw * ganho);
          const agora = performance.now();
          if (agora - ultimoMove >= 14) {
            ultimoMove = agora;
            enviarControle({ t: 'rmove', dx: dxRaw * ganho, dy: dyRaw * ganho });
          }
        }
        g.lx = x;
        g.ly = y;
      } else if (e.touches.length === 2 && ['two_decide', 'pinch', 'scroll'].includes(g.modo)) {
        e.preventDefault();
        const a = e.touches[0], b = e.touches[1];
        const d = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY) || 1;
        const mx = (a.clientX + b.clientX) / 2;
        const my = (a.clientY + b.clientY) / 2;

        if (g.modo === 'two_decide') {
          const dDiff = Math.abs(d - g.d0);
          const mDiff = Math.hypot(mx - g.mx0, my - g.my0);
          if (dDiff > 11 || Math.abs(d / g.d0 - 1) > 0.09) {
            g.modo = 'pinch';
            g.twoMoved = true;
          } else if (mDiff > 14) {
            g.modo = 'scroll';
            g.twoMoved = true;
          }
        }

        if (g.modo === 'pinch') {
          const rect = visor.getBoundingClientRect();
          const fX = g.mx0 - rect.left;
          const fY = g.my0 - rect.top;
          const novoScale = Math.max(vp.minScale, Math.min(vp.maxScale, g.s0 * (d / g.d0)));
          const ratio = novoScale / g.s0;
          vp.scale = novoScale;
          vp.tx = (mx - rect.left) - (fX - g.tx0) * ratio;
          vp.ty = (my - rect.top) - (fY - g.ty0) * ratio;
          aplicarTransformViewport(false);
        } else if (g.modo === 'scroll') {
          const dy = Math.round((g.lmy - my) * 4.2);
          const dx = Math.round((g.lmx - mx) * 3.0);
          if (Math.abs(dy) > 4 || Math.abs(dx) > 4) {
            if (estado.modoControle === 'trackpad') {
              enviarControle({ t: 'wheel', dx, dy });
            } else {
              const c = coordsRelNoVisor(visor, mx, my);
              if (c) enviarControle({ t: 'wheel', dx, dy, x: c.x, y: c.y });
            }
          }
        }
        g.lmx = mx;
        g.lmy = my;
      }
    };

    const onTouchEnd = e => {
      if (e.target.closest('.crd-kbd-wrap, .rtc-hud')) return;
      limparTimers();

      if (g.modo === 'drag' && e.touches.length === 0) {
        if (g.downEnviado) {
          if (estado.modoControle === 'trackpad') {
            enviarControle({ t: 'up', b: 0 });
          } else {
            const ch = e.changedTouches[0];
            const ce = ch ? coordsRelNoVisor(visor, ch.clientX, ch.clientY) : coordsRelNoVisor(visor, g.lx, g.ly);
            if (ce) enviarControle({ t: 'up', b: 0, x: ce.x, y: ce.y });
          }
          g.downEnviado = false;
        }
      } else if (g.modo === 'one' && e.touches.length === 0) {
        if (g.armado) {
          // Segurou entre 320ms e 680ms e soltou parado -> Clique Direito
          if (estado.modoControle === 'trackpad') {
            enviarControle({ t: 'rclick' });
          } else {
            const c = coordsRelNoVisor(visor, g.sx, g.sy);
            if (c) enviarControle({ t: 'rclick', x: c.x, y: c.y });
          }
          mostrarRipple(visor, g.sx, g.sy, 'rclick');
          if (navigator.vibrate) navigator.vibrate([18, 25, 18]);
        } else {
          // Toque rápido -> Clique ou Duplo Clique!
          const agora = performance.now();
          const ehDuplo = (agora - g.ultTapTs) < 300 && Math.hypot(g.sx - g.ultTapX, g.sy - g.ultTapY) < 32;
          g.ultTapTs = ehDuplo ? 0 : agora;
          g.ultTapX = g.sx;
          g.ultTapY = g.sy;

          if (estado.modoControle === 'trackpad') {
            enviarControle({ t: ehDuplo ? 'dblclick' : 'click' });
            mostrarRipple(visor, g.sx, g.sy, 'click');
            if (navigator.vibrate) navigator.vibrate(ehDuplo ? [12, 22, 12] : 10);
          } else {
            const c = coordsRelNoVisor(visor, g.sx, g.sy);
            if (c) {
              enviarControle({ t: ehDuplo ? 'dblclick' : 'click', x: c.x, y: c.y });
              mostrarRipple(visor, g.sx, g.sy, 'click');
              if (navigator.vibrate) navigator.vibrate(ehDuplo ? [12, 22, 12] : 10);
            }
          }
        }
      } else if (g.modo === 'two_decide' && e.touches.length === 0 && !g.twoMoved && (performance.now() - g.twoStartTs) < 280) {
        // Toque rápido com 2 dedos = Clique Direito (igual trackpad do Chrome Remote Desktop!)
        if (estado.modoControle === 'trackpad') {
          enviarControle({ t: 'rclick' });
        } else {
          const c = coordsRelNoVisor(visor, g.mx0, g.my0);
          if (c) enviarControle({ t: 'rclick', x: c.x, y: c.y });
        }
        mostrarRipple(visor, g.mx0, g.my0, 'rclick');
        if (navigator.vibrate) navigator.vibrate([18, 25, 18]);
      } else if (g.modo === 'three' && e.touches.length === 0 && !g.threeMoved && (performance.now() - g.threeStartTs) < 380) {
        // Toque rápido com 3 dedos = Ocultar/Mostrar barra superior (tela 100% imersiva)
        alternarBarraOculta();
        if (navigator.vibrate) navigator.vibrate([12, 20, 12]);
      } else if ((g.modo === 'pinch' || g.modo === 'pan') && e.touches.length === 0) {
        agendarAtualizacaoRoi();
      }

      if (e.touches.length === 0) g.modo = null;
    };

    const onResize = () => aplicarTransformViewport(false);

    visor.addEventListener('pointerdown', onPointerDown);
    visor.addEventListener('pointermove', onPointerMove);
    visor.addEventListener('pointerup', onPointerUp);
    visor.addEventListener('contextmenu', onContext);
    visor.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    visor.addEventListener('touchstart', onTouchStart, { passive: true });
    visor.addEventListener('touchmove', onTouchMove, { passive: false });
    visor.addEventListener('touchend', onTouchEnd, { passive: true });
    visor.addEventListener('touchcancel', onTouchEnd, { passive: true });
    window.addEventListener('resize', onResize);

    estado.limparCanvas.push(() => {
      limparTimers();
      visor.removeEventListener('pointerdown', onPointerDown);
      visor.removeEventListener('pointermove', onPointerMove);
      visor.removeEventListener('pointerup', onPointerUp);
      visor.removeEventListener('contextmenu', onContext);
      visor.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      visor.removeEventListener('touchstart', onTouchStart);
      visor.removeEventListener('touchmove', onTouchMove);
      visor.removeEventListener('touchend', onTouchEnd);
      visor.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('resize', onResize);
    });
  }

  function montarOverlayNoVisor(visor) {
    const palco = garantirEstruturaPalco(visor);
    palco.querySelectorAll('.rtc-video').forEach(el => el.remove());

    const video = document.createElement('video');
    video.className = 'rtc-video';
    video.id = 'rtc-video-tela';
    video.autoplay = true;
    video.playsInline = true;
    video.muted = !estado.audioAtivo;
    video.tabIndex = 0;
    video.setAttribute('aria-label', 'Transmissão ao vivo WebRTC da tela do PC');
    const limparCarregando = () => {
      visor.querySelectorAll('.carregando').forEach(el => el.remove());
      const imgAnt = visor.querySelector('#img-tela');
      if (imgAnt) imgAnt.style.display = 'none';
      video.classList.remove('rtc-carregando');
      aplicarTransformViewport(false);
    };
    video.classList.add('rtc-carregando');
    video.addEventListener('loadedmetadata', () => aplicarTransformViewport(false));
    video.addEventListener('loadeddata', limparCarregando);
    video.addEventListener('playing', limparCarregando);

    palco.prepend(video);
    estado.videoEl = video;
    estado.badgeEl = document.getElementById('crd-status-pill') || document.getElementById('rtc-stats-pill');
  }

  function ehRedeLocalHttp() {
    if (typeof location === 'undefined') return false;
    return location.protocol === 'http:' && /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname || '');
  }

  async function montarIceServers(cx) {
    if (ehRedeLocalHttp()) {
      return { iceServers: [], turnLocal: null, ehLocal: true };
    }
    const iceServers = [
      { urls: ['stun:stun.cloudflare.com:3478'] }
    ];
    const turnLocal = obterTurnConfig();
    if (turnLocal) iceServers.push(turnLocal);
    if (cx && cx.pedirWebrtc && !cx.demo) {
      try {
        const st = await cx.pedirWebrtc('webrtc_status', {}, { tempo: 1400 });
        if (st && Array.isArray(st.iceServers)) {
          for (const srv of st.iceServers) {
            if (!srv || !srv.urls) continue;
            const u = Array.isArray(srv.urls) ? srv.urls.join(',') : String(srv.urls);
            const jaTem = iceServers.some(x => (Array.isArray(x.urls) ? x.urls.join(',') : String(x.urls)) === u);
            if (!jaTem) iceServers.push(srv);
          }
        }
      } catch (_) {}
    }
    return { iceServers, turnLocal, ehLocal: false };
  }

  async function conectar(cx, visor, opts) {
    opts = opts || {};
    if (!visor) return false;
    estado.cx = cx;
    estado.monitor = opts.monitor != null ? Number(opts.monitor) : 0;
    montarInteracaoVisor(visor, cx, estado.monitor);

    if (!cx || !window.RTCPeerConnection || !cx.pedirWebrtc) {
      if (opts.onFallback) opts.onFallback('Navegador sem suporte a WebRTC');
      return false;
    }

    desconectar(false);
    estado.cx = cx;
    estado.visor = visor;
    estado.monitor = opts.monitor != null ? Number(opts.monitor) : 0;
    estado.perfil = opts.perfil || estado.perfil || 'equilibrado';
    if (opts.audio === false) estado.audioAtivo = false;
    estado.onFallback = opts.onFallback || null;
    estado.onEstado = opts.onEstado || null;
    estado.conectando = true;
    estado.conectado = false;
    estado.fallbackAtivo = false;

    montarOverlayNoVisor(visor);
    visor.classList.add('rtc-modo');
    atualizarBadge('⚡ Conectando…', 'conectando');

    // Mantém #img-tela visível durante o handshake WebRTC (primeiro frame instantâneo) e oculta ao pintar o vídeo ao vivo!

    const { iceServers, turnLocal: turn, ehLocal } = await montarIceServers(cx);
    if (!estado.conectando) return false;

    const pc = new RTCPeerConnection({ iceServers });
    estado.pc = pc;

    const acionarFallback = motivo => {
      if (estado.fallbackAtivo || estado.conectado) return;
      estado.fallbackAtivo = true;
      estado.conectando = false;
      desconectar(true);
      atualizarBadge('📶 4G Interativo', '');
      if (estado.onFallback) estado.onFallback(motivo);
    };

    estado.timeoutTimer = setTimeout(() => {
      if (!estado.conectado) acionarFallback('Conexão P2P bloqueada (4G/CGNAT) — alternando p/ modo interativo');
    }, 6500);

    const stream = new MediaStream();
    pc.ontrack = ev => {
      if (ev.streams && ev.streams[0]) {
        ev.streams[0].getTracks().forEach(t => stream.addTrack(t));
      } else {
        stream.addTrack(ev.track);
      }
      if (estado.videoEl) {
        estado.videoEl.srcObject = stream;
        estado.videoEl.play().catch(() => {});
      }
    };

    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });

    const dc = pc.createDataChannel('controle', { ordered: false, maxRetransmits: 0 });
    estado.dc = dc;
    dc.onopen = () => {
      if (estado.pingTimer) clearInterval(estado.pingTimer);
      estado.pingTimer = setInterval(() => {
        enviarControle({ t: 'ping', ts: performance.now() });
      }, 2000);
    };
    dc.onmessage = ev => {
      try {
        const d = JSON.parse(ev.data);
        if (d.t === 'pong' && d.ts) {
          estado.ultimoRtt = Math.max(1, Math.round(performance.now() - d.ts));
        } else if (d.t === 'roi_ack') {
          if (!d.reset && (d.ativo !== false) && d.x1 > d.x0 && d.y1 > d.y0) {
            estado.roiAtivo = { x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1 };
          } else {
            estado.roiAtivo = null;
          }
          posicionarVideoRoi();
          atualizarStatusUI();
        } else if (d.t === 'clip_val') {
          if (typeof estado.clipResolver === 'function') estado.clipResolver(d.s || '');
        }
      } catch (e) {}
    };

    pc.onconnectionstatechange = () => {
      if (pc !== estado.pc) return;
      const st = pc.connectionState;
      if (st === 'connected') {
        clearTimeout(estado.timeoutTimer);
        estado.conectando = false;
        estado.conectado = true;
        atualizarBadge('⚡ Ao vivo', 'online');
        atualizarStatusUI();
        iniciarColetaStats();
      } else if (st === 'failed') {
        acionarFallback('WebRTC falhou na rede atual');
      } else if (st === 'disconnected') {
        atualizarBadge('⏳ Reconectando…', 'conectando');
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      await new Promise(resolve => {
        if (pc.iceGatheringState === 'complete') return resolve();
        const t = setTimeout(resolve, ehLocal ? 250 : 900);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve(); }
        };
      });

      if (pc !== estado.pc) return false;

      const resp = await cx.pedirWebrtc('webrtc_offer', {
        sdp: pc.localDescription.sdp,
        type: pc.localDescription.type,
        monitor: estado.monitor,
        perfil: estado.perfil,
        audio: true,
        local: ehLocal,
        iceServers: turn ? [turn] : []
      }, { tempo: 9000 });

      if (pc !== estado.pc) return false;
      if (!resp || !resp.sdp) throw new Error('Resposta WebRTC vazia');
      if (resp.monitores) estado.monitoresTotal = Number(resp.monitores);

      await pc.setRemoteDescription(new RTCSessionDescription({ sdp: resp.sdp, type: resp.type || 'answer' }));
      return true;
    } catch (e) {
      acionarFallback(e.message || 'Serviço WebRTC indisponível');
      return false;
    }
  }

  function iniciarColetaStats() {
    if (estado.statsTimer) clearInterval(estado.statsTimer);
    estado.statsTimer = setInterval(async () => {
      if (!estado.pc || !estado.conectado) return;
      try {
        const stats = await estado.pc.getStats();
        let fps = null;
        stats.forEach(r => {
          if (r.type === 'inbound-rtp' && r.kind === 'video' && r.framesPerSecond != null) {
            fps = Math.round(r.framesPerSecond);
          }
        });
        estado.ultimoFps = fps;
        const pFps = fps != null ? `${fps} FPS` : estado.perfil.toUpperCase();
        const pRtt = estado.ultimoRtt != null ? ` · ${estado.ultimoRtt}ms` : '';
        atualizarBadge(`${pFps}${pRtt}`, 'online');
        atualizarStatusUI();
      } catch (e) {}
    }, 1200);
  }

  function desconectar(restaurarImg) {
    clearTimeout(estado.timeoutTimer);
    clearTimeout(estado.roiTimer);
    clearInterval(estado.statsTimer);
    clearInterval(estado.pingTimer);
    estado.timeoutTimer = null;
    estado.roiTimer = null;
    estado.statsTimer = null;
    estado.pingTimer = null;
    estado.roiAtivo = null;
    estado.baseNatW = 0;
    estado.baseNatH = 0;
    posicionarVideoRoi();

    estado.limparListeners.forEach(fn => { try { fn(); } catch (e) {} });
    estado.limparListeners = [];

    if (estado.dc) { try { estado.dc.close(); } catch (e) {} estado.dc = null; }
    if (estado.pc) { try { estado.pc.close(); } catch (e) {} estado.pc = null; }

    if (estado.visor) {
      estado.visor.classList.remove('rtc-modo');
      estado.visor.querySelectorAll('.rtc-video').forEach(el => el.remove());
      if (restaurarImg !== false) {
        const imgAntiga = estado.visor.querySelector('#img-tela');
        if (imgAntiga) imgAntiga.style.display = '';
      }
    }

    estado.videoEl = null;
    estado.conectado = false;
    estado.conectando = false;
    estado.ultimoFps = null;
    estado.ultimoRtt = null;
  }

  function desmontarTudo() {
    desconectar(true);
    estado.limparCanvas.forEach(fn => { try { fn(); } catch (_) {} });
    estado.limparCanvas = [];
  }

  function definirMonitor(m) {
    estado.monitor = Number(m != null ? m : 0);
    estado.roiAtivo = null;
    estado.baseNatW = 0;
    estado.baseNatH = 0;
    clearTimeout(estado.roiTimer);
    resetarZoom(true);
    return enviarControle({ t: 'monitor', m: estado.monitor });
  }

  function definirPerfil(p) {
    if (!['ultra', 'equilibrado', 'eco'].includes(p)) return false;
    estado.perfil = p;
    try { localStorage.setItem(KEY_PERFIL, p); } catch (e) {}
    return enviarControle({ t: 'perfil', p });
  }

  function audioAtivo() {
    return !!(estado.audioAtivo && (!estado.videoEl || !estado.videoEl.muted));
  }

  function alternarAudio() {
    if (!estado.videoEl) {
      estado.audioAtivo = !estado.audioAtivo;
      atualizarStatusUI();
      return estado.audioAtivo;
    }
    const novoMudo = !estado.videoEl.muted;
    estado.videoEl.muted = novoMudo;
    estado.audioAtivo = !novoMudo;
    if (!novoMudo) estado.videoEl.play().catch(() => {});
    atualizarStatusUI();
    return estado.audioAtivo;
  }

  function abrirTeclado() {
    if (!estado.kbdWrap) return;
    const abriu = estado.kbdWrap.classList.toggle('visivel');
    if (abriu && estado.kbdInput) {
      estado.kbdInput.focus();
    } else if (!abriu && estado.kbdInput) {
      estado.kbdInput.blur();
    }
    return abriu;
  }

  function fecharTeclado() {
    if (estado.kbdWrap) estado.kbdWrap.classList.remove('visivel');
    if (estado.kbdInput) estado.kbdInput.blur();
  }

  function capturarFrameJpeg() {
    const v = estado.videoEl;
    if (!v || !v.videoWidth || !v.videoHeight) return null;
    try {
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/jpeg', 0.9);
      return dataUrl.split(',')[1] || null;
    } catch (e) {
      return null;
    }
  }

  window.TelaWebRTC = {
    conectar,
    desconectar,
    desmontarTudo,
    montarInteracaoVisor,
    definirMonitor,
    definirPerfil,
    obterPerfil,
    obterModoControle,
    definirModoControle,
    alternarModoControle,
    resetarZoom,
    alternarAjusteTela,
    zoomEmPonto,
    zoomMais,
    zoomMenos,
    cliqueDireitoCentro,
    obterViewport: () => Object.assign({}, vp),
    enviarAtalho,
    enviarTecla,
    alternarAudio,
    abrirTeclado,
    fecharTeclado,
    capturarFrameJpeg,
    obterTurnConfig,
    salvarTurnConfig,
    sincronizarTurnComPC,
    alternarBarraOculta,
    colarDoCelularNoPC,
    copiarDoPCParaCelular,
    ativo: () => !!(estado.conectado || estado.conectando),
    conectado: () => !!estado.conectado,
    audioAtivo
  };

  /* ---------------------------------------------------------------- Webcam WebRTC 30 FPS */
  const camRtc = {
    cx: null,
    pc: null,
    dc: null,
    stream: null,
    videoEl: null,
    conectado: false,
    conectando: false,
    fallbackAtivo: false,
    timeoutTimer: null,
    pingTimer: null,
    onFallback: null,
    onEstado: null,
  };

  function camDesconectar(avisarServidor) {
    clearTimeout(camRtc.timeoutTimer);
    clearInterval(camRtc.pingTimer);
    clearInterval(camRtc.saudeTimer);
    camRtc.timeoutTimer = null;
    camRtc.pingTimer = null;
    camRtc.saudeTimer = null;
    const tinhaSessao = !!(camRtc.pc || camRtc.conectado || camRtc.conectando);
    const cxRef = camRtc.cx;
    try { if (camRtc.dc) camRtc.dc.close(); } catch (_) {}
    try { if (camRtc.pc) camRtc.pc.close(); } catch (_) {}
    camRtc.dc = null;
    camRtc.pc = null;
    camRtc.stream = null;
    camRtc.conectado = false;
    camRtc.conectando = false;
    if (camRtc.videoEl) {
      try { camRtc.videoEl.srcObject = null; } catch (_) {}
      camRtc.videoEl.style.display = 'none';
      camRtc.videoEl = null;
    }
    if (avisarServidor && tinhaSessao && cxRef && cxRef.pedirWebrtc && !cxRef.demo) {
      cxRef.pedirWebrtc('webrtc_close', {}, { tempo: 1500 }).catch(() => {});
    }
  }

  async function camConectar(cx, videoEl, opts) {
    opts = opts || {};
    if (!cx || !videoEl || !window.RTCPeerConnection || !cx.pedirWebrtc || cx.demo) {
      if (opts.onFallback) opts.onFallback('MQTT');
      return false;
    }
    camDesconectar(false);
    camRtc.cx = cx;
    camRtc.videoEl = videoEl;
    camRtc.conectando = true;
    camRtc.conectado = false;
    camRtc.fallbackAtivo = false;
    camRtc.onFallback = opts.onFallback || null;
    camRtc.onEstado = opts.onEstado || null;

    const { iceServers, turnLocal: turn, ehLocal } = await montarIceServers(cx);
    if (!camRtc.conectando) return false;

    const pc = new RTCPeerConnection({ iceServers });
    camRtc.pc = pc;

    let frameWatchdog = null;
    let quadrosRecebidos = 0;
    let ultimoFrameCount = 0;
    let checksPretoSeguidos = 0;
    let checksTravadoSeguidos = 0;
    const canvasProbe = document.createElement('canvas');
    canvasProbe.width = 16;
    canvasProbe.height = 9;
    const ctxProbe = canvasProbe.getContext ? canvasProbe.getContext('2d', { willReadFrequently: true }) : null;

    const limparWatchdog = () => {
      if (frameWatchdog) { clearTimeout(frameWatchdog); frameWatchdog = null; }
      if (camRtc.saudeTimer) { clearInterval(camRtc.saudeTimer); camRtc.saudeTimer = null; }
    };

    let ultimoSampleLum = null;
    const amostrarQuadroUtil = v => {
      if (!v || !v.videoWidth || !v.videoHeight) return { ok: false, preto: true };
      if (!ctxProbe) return { ok: true, preto: false };
      try {
        ctxProbe.drawImage(v, 0, 0, 16, 9);
        const px = ctxProbe.getImageData(0, 0, 16, 9).data;
        const n = px.length / 4;
        const lums = new Float32Array(n);
        let soma = 0;
        for (let i = 0, j = 0; i < px.length; i += 4, j += 1) {
          const lum = (px[i] + px[i + 1] + px[i + 2]) / 3;
          lums[j] = lum;
          soma += lum;
        }
        const media = soma / n;
        let varSoma = 0;
        let deltaSoma = 0;
        for (let j = 0; j < n; j += 1) {
          const d = lums[j] - media;
          varSoma += d * d;
          if (ultimoSampleLum) deltaSoma += Math.abs(lums[j] - ultimoSampleLum[j]);
        }
        const variancia = varSoma / n;
        const delta = ultimoSampleLum ? (deltaSoma / n) : 0;
        ultimoSampleLum = lums;
        // Distingue câmera real em quarto escuro (ruído/variância/delta) de tela preta sintética congelada (tudo zero)
        const quadroSinteticoPreto = media <= 2.5 && variancia < 1.0 && delta < 0.6;
        return { ok: !quadroSinteticoPreto, preto: quadroSinteticoPreto };
      } catch (_) {
        return { ok: true, preto: false };
      }
    };

    const agendarMonitorContinuo = () => {
      if (camRtc.saudeTimer) clearInterval(camRtc.saudeTimer);
      camRtc.saudeTimer = setInterval(() => {
        if (pc !== camRtc.pc || !camRtc.conectado) { limparWatchdog(); return; }
        const v = camRtc.videoEl;
        if (!v || !v.videoWidth || !v.videoHeight) {
          checksTravadoSeguidos += 1;
        } else {
          const probe = amostrarQuadroUtil(v);
          checksPretoSeguidos = probe.preto ? (checksPretoSeguidos + 1) : 0;
          if (quadrosRecebidos > ultimoFrameCount) {
            ultimoFrameCount = quadrosRecebidos;
            checksTravadoSeguidos = 0;
          } else if (typeof v.requestVideoFrameCallback === 'function') {
            checksTravadoSeguidos += 1;
          }
        }
        if (checksPretoSeguidos >= 2 || checksTravadoSeguidos >= 3) {
          limparWatchdog();
          const cbEstado = camRtc.onEstado;
          camDesconectar(true);
          if (cbEstado) cbEstado('desconectado', null);
        }
      }, 2500);
    };

    const marcarConectado = () => {
      if (pc !== camRtc.pc || camRtc.conectado) return;
      const v = camRtc.videoEl;
      // Só declara "AO VIVO · WebRTC" quando há quadro útil real (nunca aceita quadro preto sintético)
      if (!v || !v.videoWidth || !v.videoHeight) return;
      const probe = amostrarQuadroUtil(v);
      if (probe.preto) return;
      clearTimeout(camRtc.timeoutTimer);
      if (frameWatchdog) { clearTimeout(frameWatchdog); frameWatchdog = null; }
      camRtc.conectando = false;
      camRtc.conectado = true;
      agendarMonitorContinuo();
      if (camRtc.onEstado) camRtc.onEstado('conectado', stream);
    };

    const acionarFallback = motivo => {
      limparWatchdog();
      if (camRtc.fallbackAtivo || camRtc.conectado) return;
      camRtc.fallbackAtivo = true;
      camDesconectar(true);
      if (camRtc.onFallback) camRtc.onFallback(motivo);
    };

    camRtc.timeoutTimer = setTimeout(() => {
      if (!camRtc.conectado) acionarFallback('Sem quadros da webcam via WebRTC — usando fallback');
    }, 6500);

    const stream = new MediaStream();
    camRtc.stream = stream;
    pc.ontrack = ev => {
      // Latência baixa e cadência suave (estilo Google Meet) quando suportado pelo navegador
      if (ev.receiver) {
        try { if ('playoutDelayHint' in ev.receiver) ev.receiver.playoutDelayHint = 0.05; } catch (_) {}
        try { if ('jitterBufferTarget' in ev.receiver) ev.receiver.jitterBufferTarget = 50; } catch (_) {}
      }
      if (ev.streams && ev.streams[0]) {
        ev.streams[0].getTracks().forEach(t => stream.addTrack(t));
      } else {
        stream.addTrack(ev.track);
      }
      if (ev.track) {
        ev.track.onended = () => {
          if (pc !== camRtc.pc) return;
          limparWatchdog();
          const estavaOn = camRtc.conectado;
          const cbEstado = camRtc.onEstado;
          if (!estavaOn) acionarFallback('Track da webcam encerrado no PC');
          else {
            camDesconectar(false);
            if (cbEstado) cbEstado('desconectado', null);
          }
        };
      }
      if (camRtc.videoEl) {
        const v = camRtc.videoEl;
        v.autoplay = true;
        v.playsInline = true;
        v.muted = true;
        v.srcObject = stream;
        v.style.display = 'block';
        if (typeof v.requestVideoFrameCallback === 'function') {
          const contarFrame = () => {
            if (pc !== camRtc.pc) return;
            quadrosRecebidos += 1;
            if (!camRtc.conectado) marcarConectado();
            try { v.requestVideoFrameCallback(contarFrame); } catch (_) {}
          };
          try { v.requestVideoFrameCallback(contarFrame); } catch (_) {}
        }
        v.onloadeddata = () => marcarConectado();
        v.onplaying = () => marcarConectado();
        v.play().catch(() => {});
        if (frameWatchdog) clearTimeout(frameWatchdog);
        frameWatchdog = setTimeout(() => {
          const vAtual = camRtc.videoEl;
          const semVideo = !vAtual || !vAtual.videoWidth || !vAtual.videoHeight || amostrarQuadroUtil(vAtual).preto;
          if (!camRtc.conectado || semVideo) {
            acionarFallback('Webcam sem quadros úteis no WebRTC — alternando modo');
          }
        }, 4200);
      }
    };

    pc.addTransceiver('video', { direction: 'recvonly' });
    const dc = pc.createDataChannel('webcam', { ordered: false, maxRetransmits: 0 });
    camRtc.dc = dc;
    dc.onopen = () => {
      clearInterval(camRtc.pingTimer);
      camRtc.pingTimer = setInterval(() => {
        try { if (camRtc.dc && camRtc.dc.readyState === 'open') camRtc.dc.send(JSON.stringify({ t: 'ping', ts: performance.now() })); } catch (_) {}
      }, 4000);
    };

    pc.onconnectionstatechange = () => {
      if (pc !== camRtc.pc) return;
      const st = pc.connectionState;
      if (st === 'connected') {
        marcarConectado();
      } else if (st === 'failed' || st === 'closed') {
        limparWatchdog();
        if (!camRtc.conectado) acionarFallback('Falha P2P — usando MQTT');
        else if (camRtc.onEstado) camRtc.onEstado('desconectado', null);
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (pc !== camRtc.pc) return;
      const st = pc.iceConnectionState;
      if (st === 'connected' || st === 'completed') marcarConectado();
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await new Promise(resolve => {
        if (pc.iceGatheringState === 'complete') return resolve();
        const t = setTimeout(resolve, ehLocal ? 250 : 900);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') { clearTimeout(t); resolve(); }
        };
      });
      if (pc !== camRtc.pc) return false;
      const resp = await cx.pedirWebrtc('webrtc_offer', {
        sdp: pc.localDescription.sdp,
        type: pc.localDescription.type,
        fonte: 'webcam',
        perfil: opts.perfil || 'hd',
        modoCor: opts.modoCor || 'auto',
        audio: false,
        local: ehLocal,
        iceServers: turn ? [turn] : []
      }, { tempo: 9000 });
      if (pc !== camRtc.pc) return false;
      if (!resp || !resp.sdp) throw new Error('Resposta WebRTC vazia');
      await pc.setRemoteDescription(new RTCSessionDescription({ sdp: resp.sdp, type: resp.type || 'answer' }));
      return true;
    } catch (e) {
      acionarFallback(e && e.message ? e.message : 'WebRTC indisponível');
      return false;
    }
  }

  function camDefinirPerfil(p) {
    try {
      if (camRtc.dc && camRtc.dc.readyState === 'open') {
        camRtc.dc.send(JSON.stringify({ t: 'perfil', p: String(p || 'hd') }));
      }
    } catch (_) {}
  }

  function camDefinirCor(m) {
    try {
      if (camRtc.dc && camRtc.dc.readyState === 'open') {
        camRtc.dc.send(JSON.stringify({ t: 'cor', m: String(m || 'auto') }));
      }
    } catch (_) {}
  }

  function camCapturarFrameJpeg() {
    const v = camRtc.videoEl;
    if (!v || !v.videoWidth || !v.videoHeight) return null;
    try {
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      return (c.toDataURL('image/jpeg', 0.9).split(',')[1]) || null;
    } catch (_) {
      return null;
    }
  }

  window.WebcamWebRTC = {
    conectar: camConectar,
    desconectar: camDesconectar,
    definirPerfil: camDefinirPerfil,
    definirCor: camDefinirCor,
    capturarFrameJpeg: camCapturarFrameJpeg,
    obterStream: () => camRtc.stream,
    ativo: () => !!(camRtc.conectado || camRtc.conectando),
    conectado: () => !!camRtc.conectado
  };
})();
