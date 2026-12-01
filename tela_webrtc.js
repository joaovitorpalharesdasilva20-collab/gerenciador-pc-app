/**
 * TelaWebRTC - Cliente WebRTC 60 FPS + Áudio Opus + DataChannel de Controle Completo
 * Embutido diretamente no #visor da aba Tela do Gerenciador PC, com fallback automático em 4G/CGNAT.
 */
(function () {
  'use strict';

  const KEY_PERFIL = 'gpc_webrtc_perfil';
  const KEY_TURN = 'gpc_webrtc_turn';

  let estado = {
    pc: null,
    dc: null,
    cx: null,
    visor: null,
    videoEl: null,
    badgeEl: null,
    kbdInput: null,
    monitor: 1,
    perfil: 'equilibrado',
    audioAtivo: true,
    conectado: false,
    conectando: false,
    fallbackAtivo: false,
    statsTimer: null,
    timeoutTimer: null,
    pingTimer: null,
    ultimoRtt: null,
    ultimoFps: null,
    onFallback: null,
    onEstado: null,
    limparListeners: []
  };

  try {
    const salvo = localStorage.getItem(KEY_PERFIL);
    if (salvo && ['ultra', 'equilibrado', 'eco'].includes(salvo)) estado.perfil = salvo;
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

  function atualizarBadge(texto, classe) {
    if (!estado.badgeEl) return;
    estado.badgeEl.textContent = texto;
    estado.badgeEl.className = 'rtc-pill ' + (classe || '');
  }

  function enviarControle(payload) {
    if (!estado.dc || estado.dc.readyState !== 'open') return false;
    try {
      estado.dc.send(JSON.stringify(payload));
      return true;
    } catch (e) {
      return false;
    }
  }

  function montarOverlayNoVisor(visor) {
    // Limpa apenas elementos rtc anteriores sem destruir a estrutura esperada pelo app.js
    visor.querySelectorAll('.rtc-video, .rtc-hud, .rtc-kbd-input').forEach(el => el.remove());

    const video = document.createElement('video');
    video.className = 'rtc-video';
    video.id = 'rtc-video-tela';
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true; // inicia mudo p/ garantir autoplay imediato; libera áudio logo após
    video.tabIndex = 0;
    video.setAttribute('aria-label', 'Transmissão ao vivo WebRTC da tela do PC');

    const hud = document.createElement('div');
    hud.className = 'rtc-hud';
    hud.innerHTML = `
      <span class="rtc-pill conectando" id="rtc-stats-pill">⚡ Conectando WebRTC…</span>
      <div class="rtc-hud-acoes">
        <button type="button" class="rtc-mini-bt" data-rtc-btn="audio" title="Ativar ou silenciar áudio do PC">🔊</button>
        <button type="button" class="rtc-mini-bt" data-rtc-btn="teclado" title="Abrir teclado para digitar no PC">⌨️</button>
      </div>
    `;

    const kbd = document.createElement('input');
    kbd.type = 'text';
    kbd.className = 'rtc-kbd-input';
    kbd.id = 'rtc-kbd-input';
    kbd.autocomplete = 'off';
    kbd.autocapitalize = 'off';
    kbd.spellcheck = false;
    kbd.placeholder = 'Digite para enviar ao PC…';

    visor.prepend(video);
    visor.appendChild(hud);
    visor.appendChild(kbd);

    estado.videoEl = video;
    estado.badgeEl = hud.querySelector('#rtc-stats-pill');
    estado.kbdInput = kbd;

    const btnAudio = hud.querySelector('[data-rtc-btn="audio"]');
    const btnKbd = hud.querySelector('[data-rtc-btn="teclado"]');

    const atualizarBtnAudio = () => {
      if (!btnAudio) return;
      const mudo = !estado.audioAtivo || (estado.videoEl && estado.videoEl.muted);
      btnAudio.textContent = mudo ? '🔇' : '🔊';
      btnAudio.classList.toggle('ativo', !mudo);
    };

    if (btnAudio) {
      btnAudio.addEventListener('click', e => {
        e.stopPropagation();
        alternarAudio();
        atualizarBtnAudio();
      });
    }
    if (btnKbd) {
      btnKbd.addEventListener('click', e => {
        e.stopPropagation();
        abrirTeclado();
      });
    }

    // Interação completa de Mouse, Toque e Teclado sobre o <video>
    const coordsRel = (clientX, clientY) => {
      const rect = video.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      // Considera letterboxing caso aspect-ratio do vídeo difira do container
      const vw = video.videoWidth || rect.width;
      const vh = video.videoHeight || rect.height;
      const vr = vw / vh;
      const rr = rect.width / rect.height;
      let drawW = rect.width, drawH = rect.height, offX = 0, offY = 0;
      if (vr > rr) {
        drawH = rect.width / vr;
        offY = (rect.height - drawH) / 2;
      } else {
        drawW = rect.height * vr;
        offX = (rect.width - drawW) / 2;
      }
      const x = (clientX - rect.left - offX) / drawW;
      const y = (clientY - rect.top - offY) / drawH;
      if (x < 0 || x > 1 || y < 0 || y > 1) return null;
      return { x: Math.round(x * 10000) / 10000, y: Math.round(y * 10000) / 10000 };
    };

    let ultimoMove = 0;
    const onPointerDown = e => {
      if (e.pointerType === 'touch') return;
      e.stopPropagation();
      video.focus();
      // Libera áudio no primeiro clique do usuário caso autoplay tenha mantido mudo
      if (estado.audioAtivo && video.muted) {
        video.muted = false;
        video.play().catch(() => {});
        atualizarBtnAudio();
      }
      const c = coordsRel(e.clientX, e.clientY);
      if (!c) return;
      enviarControle({ t: 'down', b: e.button, x: c.x, y: c.y });
    };

    const onPointerMove = e => {
      if (e.pointerType === 'touch') return;
      const agora = performance.now();
      if (agora - ultimoMove < 16) return; // ~60 Hz
      ultimoMove = agora;
      const c = coordsRel(e.clientX, e.clientY);
      if (c) enviarControle({ t: 'move', x: c.x, y: c.y });
    };

    const onPointerUp = e => {
      if (e.pointerType === 'touch') return;
      e.stopPropagation();
      const c = coordsRel(e.clientX, e.clientY);
      if (c) enviarControle({ t: 'up', b: e.button, x: c.x, y: c.y });
    };

    const onContext = e => {
      e.preventDefault();
      e.stopPropagation();
    };

    const onWheel = e => {
      e.preventDefault();
      e.stopPropagation();
      const c = coordsRel(e.clientX, e.clientY);
      if (!c) return;
      const dy = Math.round(Math.max(-360, Math.min(360, e.deltaY * 1.4)));
      const dx = Math.round(Math.max(-360, Math.min(360, e.deltaX * 1.4)));
      enviarControle({ t: 'wheel', dx, dy, x: c.x, y: c.y });
    };

    const onKeyDown = e => {
      if (!estado.conectado) return;
      // Não captura atalho F12/F5 se não desejar, mas envia todas as demais teclas ao PC
      if (e.key === 'F12') return;
      e.preventDefault();
      e.stopPropagation();
      enviarControle({ t: 'key', k: e.key, ctrl: e.ctrlKey, alt: e.altKey, shift: e.shiftKey });
    };

    // Gestos Touch dedicados para celular (tap = clique, segurar = botão direito, 1 dedo = arrastar, 2 dedos = scroll)
    let tMode = null, tStartX = 0, tStartY = 0, tLastY = 0, tMoved = false, tLongTimer = null, tDownSent = false;

    const onTouchStart = e => {
      e.stopPropagation();
      if (estado.audioAtivo && video.muted) {
        video.muted = false;
        video.play().catch(() => {});
        atualizarBtnAudio();
      }
      if (e.touches.length === 1) {
        tMode = 'one';
        tStartX = e.touches[0].clientX;
        tStartY = e.touches[0].clientY;
        tMoved = false;
        tDownSent = false;
        clearTimeout(tLongTimer);
        tLongTimer = setTimeout(() => {
          if (!tMoved && tMode === 'one') {
            const c = coordsRel(tStartX, tStartY);
            if (c) {
              enviarControle({ t: 'rclick', x: c.x, y: c.y });
              if (navigator.vibrate) navigator.vibrate([25, 30, 25]);
              tMode = 'long_done';
            }
          }
        }, 460);
      } else if (e.touches.length === 2) {
        clearTimeout(tLongTimer);
        tMode = 'scroll';
        tLastY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      }
    };

    const onTouchMove = e => {
      if (tMode === 'one' && e.touches.length === 1) {
        e.preventDefault();
        const x = e.touches[0].clientX, y = e.touches[0].clientY;
        if (!tMoved && Math.hypot(x - tStartX, y - tStartY) > 10) {
          tMoved = true;
          clearTimeout(tLongTimer);
          const cs = coordsRel(tStartX, tStartY);
          if (cs) {
            enviarControle({ t: 'down', b: 0, x: cs.x, y: cs.y });
            tDownSent = true;
          }
        }
        if (tDownSent) {
          const agora = performance.now();
          if (agora - ultimoMove >= 18) {
            ultimoMove = agora;
            const c = coordsRel(x, y);
            if (c) enviarControle({ t: 'move', x: c.x, y: c.y });
          }
        }
      } else if (tMode === 'scroll' && e.touches.length === 2) {
        e.preventDefault();
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const dy = Math.round((tLastY - midY) * 4);
        tLastY = midY;
        const c = coordsRel(e.touches[0].clientX, e.touches[0].clientY);
        if (Math.abs(dy) > 4 && c) enviarControle({ t: 'wheel', dx: 0, dy, x: c.x, y: c.y });
      }
    };

    const onTouchEnd = e => {
      clearTimeout(tLongTimer);
      if (tMode === 'one' && e.touches.length === 0) {
        const c = coordsRel(tStartX, tStartY);
        if (tDownSent) {
          const ch = e.changedTouches[0];
          const ce = ch ? coordsRel(ch.clientX, ch.clientY) : c;
          if (ce) enviarControle({ t: 'up', b: 0, x: ce.x, y: ce.y });
        } else if (!tMoved && c) {
          enviarControle({ t: 'click', x: c.x, y: c.y });
          if (navigator.vibrate) navigator.vibrate(15);
        }
      }
      if (e.touches.length === 0) tMode = null;
    };

    // Teclado virtual móvel -> envia texto Unicode ou Backspace/Enter direto ao PC
    const onKbdInput = () => {
      const val = kbd.value;
      if (val) {
        enviarControle({ t: 'text', s: val });
        kbd.value = '';
      }
    };
    const onKbdKey = e => {
      if (['Enter', 'Backspace', 'Escape', 'Tab'].includes(e.key)) {
        e.preventDefault();
        enviarControle({ t: 'key', k: e.key });
      }
    };

    video.addEventListener('pointerdown', onPointerDown);
    video.addEventListener('pointermove', onPointerMove);
    video.addEventListener('pointerup', onPointerUp);
    video.addEventListener('contextmenu', onContext);
    video.addEventListener('wheel', onWheel, { passive: false });
    video.addEventListener('keydown', onKeyDown);
    video.addEventListener('touchstart', onTouchStart, { passive: true });
    video.addEventListener('touchmove', onTouchMove, { passive: false });
    video.addEventListener('touchend', onTouchEnd, { passive: true });
    kbd.addEventListener('input', onKbdInput);
    kbd.addEventListener('keydown', onKbdKey);

    estado.limparListeners.push(() => {
      video.removeEventListener('pointerdown', onPointerDown);
      video.removeEventListener('pointermove', onPointerMove);
      video.removeEventListener('pointerup', onPointerUp);
      video.removeEventListener('contextmenu', onContext);
      video.removeEventListener('wheel', onWheel);
      video.removeEventListener('keydown', onKeyDown);
      video.removeEventListener('touchstart', onTouchStart);
      video.removeEventListener('touchmove', onTouchMove);
      video.removeEventListener('touchend', onTouchEnd);
      kbd.removeEventListener('input', onKbdInput);
      kbd.removeEventListener('keydown', onKbdKey);
    });
  }

  async function conectar(cx, visor, opts) {
    opts = opts || {};
    if (!cx || !visor || !window.RTCPeerConnection || !cx.pedirWebrtc) {
      if (opts.onFallback) opts.onFallback('Navegador sem suporte a WebRTC');
      return false;
    }

    desconectar(false);

    estado.cx = cx;
    estado.visor = visor;
    estado.monitor = Number(opts.monitor || 1);
    estado.perfil = opts.perfil || estado.perfil || 'equilibrado';
    estado.audioAtivo = opts.audio !== false;
    estado.onFallback = opts.onFallback || null;
    estado.onEstado = opts.onEstado || null;
    estado.conectando = true;
    estado.conectado = false;
    estado.fallbackAtivo = false;

    montarOverlayNoVisor(visor);
    visor.classList.add('rtc-modo');

    const imgAntiga = visor.querySelector('#img-tela');
    if (imgAntiga) imgAntiga.style.display = 'none';

    const iceServers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
    const turn = obterTurnConfig();
    if (turn) iceServers.push(turn);

    const pc = new RTCPeerConnection({ iceServers });
    estado.pc = pc;

    const acionarFallback = motivo => {
      if (estado.fallbackAtivo || estado.conectado) return;
      estado.fallbackAtivo = true;
      estado.conectando = false;
      desconectar(true);
      if (estado.onFallback) estado.onFallback(motivo);
    };

    // Timeout inteligente de 5.5s para CGNAT/4G sem TURN ou serviço offline
    estado.timeoutTimer = setTimeout(() => {
      if (!estado.conectado) acionarFallback('Conexão P2P bloqueada (4G/CGNAT) — alternando p/ modo compatível');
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

    // Cria transceivers recvonly para receber vídeo 60 FPS + áudio do PC
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });

    // Canal de dados de baixíssima latência para controle de mouse/teclado/monitores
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
        atualizarBadge('⚡ WebRTC Ativo', 'online');
        if (estado.onEstado) estado.onEstado('conectado');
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

      // Aguarda coleta ICE rápida (máx 1.5s) para enviar candidatos na offer
      await new Promise(resolve => {
        if (pc.iceGatheringState === 'complete') return resolve();
        const t = setTimeout(resolve, 1500);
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
        iceServers: turn ? [turn] : []
      }, { tempo: 8000 });

      if (pc !== estado.pc) return false;
      if (!resp || !resp.sdp) throw new Error('Resposta WebRTC vazia');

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
        atualizarBadge(`⚡ WebRTC · ${pFps}${pRtt}`, 'online');
      } catch (e) {}
    }, 1200);
  }

  function desconectar(restaurarImg) {
    clearTimeout(estado.timeoutTimer);
    clearInterval(estado.statsTimer);
    clearInterval(estado.pingTimer);
    estado.timeoutTimer = null;
    estado.statsTimer = null;
    estado.pingTimer = null;

    estado.limparListeners.forEach(fn => { try { fn(); } catch (e) {} });
    estado.limparListeners = [];

    if (estado.dc) { try { estado.dc.close(); } catch (e) {} estado.dc = null; }
    if (estado.pc) { try { estado.pc.close(); } catch (e) {} estado.pc = null; }

    if (estado.visor) {
      estado.visor.classList.remove('rtc-modo');
      estado.visor.querySelectorAll('.rtc-video, .rtc-hud, .rtc-kbd-input').forEach(el => el.remove());
      if (restaurarImg !== false) {
        const imgAntiga = estado.visor.querySelector('#img-tela');
        if (imgAntiga) imgAntiga.style.display = '';
      }
    }

    estado.videoEl = null;
    estado.badgeEl = null;
    estado.kbdInput = null;
    estado.conectado = false;
    estado.conectando = false;
    estado.ultimoFps = null;
    estado.ultimoRtt = null;
  }

  function definirMonitor(m) {
    estado.monitor = Number(m || 1);
    return enviarControle({ t: 'monitor', m: estado.monitor });
  }

  function definirPerfil(p) {
    if (!['ultra', 'equilibrado', 'eco'].includes(p)) return false;
    estado.perfil = p;
    try { localStorage.setItem(KEY_PERFIL, p); } catch (e) {}
    return enviarControle({ t: 'perfil', p });
  }

  function alternarAudio() {
    if (!estado.videoEl) {
      estado.audioAtivo = !estado.audioAtivo;
      return estado.audioAtivo;
    }
    const novoMudo = !estado.videoEl.muted;
    estado.videoEl.muted = novoMudo;
    estado.audioAtivo = !novoMudo;
    if (!novoMudo) estado.videoEl.play().catch(() => {});
    const bt = estado.visor && estado.visor.querySelector('[data-rtc-btn="audio"]');
    if (bt) {
      bt.textContent = novoMudo ? '🔇' : '🔊';
      bt.classList.toggle('ativo', !novoMudo);
    }
    return estado.audioAtivo;
  }

  function abrirTeclado() {
    if (!estado.kbdInput) return;
    estado.kbdInput.classList.toggle('visivel');
    if (estado.kbdInput.classList.contains('visivel')) {
      estado.kbdInput.focus();
    }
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
    definirMonitor,
    definirPerfil,
    obterPerfil,
    alternarAudio,
    abrirTeclado,
    capturarFrameJpeg,
    obterTurnConfig,
    salvarTurnConfig,
    ativo: () => !!(estado.conectado || estado.conectando),
    conectado: () => !!estado.conectado,
    audioAtivo: () => !!(estado.audioAtivo && estado.videoEl && !estado.videoEl.muted)
  };

  /* ---------------------------------------------------------------- Webcam WebRTC 30 FPS */
  const camRtc = {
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

  function camDesconectar() {
    clearTimeout(camRtc.timeoutTimer);
    clearInterval(camRtc.pingTimer);
    camRtc.timeoutTimer = null;
    camRtc.pingTimer = null;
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
  }

  async function camConectar(cx, videoEl, opts) {
    opts = opts || {};
    if (!cx || !videoEl || !window.RTCPeerConnection || !cx.pedirWebrtc || cx.demo) {
      if (opts.onFallback) opts.onFallback('MQTT');
      return false;
    }
    camDesconectar();
    camRtc.videoEl = videoEl;
    camRtc.conectando = true;
    camRtc.conectado = false;
    camRtc.fallbackAtivo = false;
    camRtc.onFallback = opts.onFallback || null;
    camRtc.onEstado = opts.onEstado || null;

    const iceServers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
    const turn = obterTurnConfig();
    if (turn) iceServers.push(turn);

    const pc = new RTCPeerConnection({ iceServers });
    camRtc.pc = pc;

    const acionarFallback = motivo => {
      if (camRtc.fallbackAtivo || camRtc.conectado) return;
      camRtc.fallbackAtivo = true;
      camDesconectar();
      if (camRtc.onFallback) camRtc.onFallback(motivo);
    };

    camRtc.timeoutTimer = setTimeout(() => {
      if (!camRtc.conectado) acionarFallback('Timeout WebRTC — usando MQTT');
    }, 4800);

    const stream = new MediaStream();
    camRtc.stream = stream;
    pc.ontrack = ev => {
      if (ev.streams && ev.streams[0]) {
        ev.streams[0].getTracks().forEach(t => stream.addTrack(t));
      } else {
        stream.addTrack(ev.track);
      }
      if (camRtc.videoEl) {
        camRtc.videoEl.srcObject = stream;
        camRtc.videoEl.style.display = 'block';
        camRtc.videoEl.play().catch(() => {});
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
        clearTimeout(camRtc.timeoutTimer);
        camRtc.conectando = false;
        camRtc.conectado = true;
        if (camRtc.onEstado) camRtc.onEstado('conectado', stream);
      } else if (st === 'failed' || st === 'closed') {
        if (!camRtc.conectado) acionarFallback('Falha P2P — usando MQTT');
        else if (camRtc.onEstado) camRtc.onEstado('desconectado', null);
      }
    };

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await new Promise(resolve => {
        if (pc.iceGatheringState === 'complete') return resolve();
        const t = setTimeout(resolve, 1200);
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
        audio: false,
        iceServers: turn ? [turn] : []
      }, { tempo: 4500 });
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
    capturarFrameJpeg: camCapturarFrameJpeg,
    obterStream: () => camRtc.stream,
    ativo: () => !!(camRtc.conectado || camRtc.conectando),
    conectado: () => !!camRtc.conectado
  };
})();
