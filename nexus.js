/* Gerenciador PC — Módulo NEXUS (Assistente de Voz R$ 0 + Memória de Botões + Esfera de Plasma Apple HIG)
   Carregado sob demanda (lazy-load) para manter o boot ultraleve. */
(function () {
  'use strict';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const I = (k, e) => (window.icone ? window.icone(k, e) : '');

  const state = {
    status: null,
    botoes: null,
    historico: [],
    gravandoBio: false,
    ultimoSyncBotoes: 0,
    abaModal: 'voz', // voz | botoes | historico
  };

  /* ------------------------------------------------------------------ Motor Neural 3D + Esfera Fluida 60 FPS (ChatGPT Voice + J.A.R.V.I.S.) */
  const NEURAL = {
    estado: 'ocioso', // ocioso | ouvindo | pensando | falando
    nivelMic: 0,
    nivelVoz: 0,
    rafId: 0,
    ultimoT: 0,
    iniciado: false,
    nos: null,
    arestas: null,
    pulsos: [],
    sprites: {},
    spritesChave: '',
    micStream: null,
    micCtx: null,
    micAnalyser: null,
    micBuf: null,
    paletaCache: null,
    paletaTs: 0,
    sim: {
      rotY: 0,
      rotX: 0.25,
      faseFluido: 0,
      escala: 1,
      velRot: 0.28,
      velFluido: 0.35,
      taxaPulso: 0.12,
      brilhoNucleo: 0.45,
      anelAlpha: 0.28,
      amp: 0,
    },
  };

  function _lerCorTemaRGB() {
    const agora = performance.now();
    if (NEURAL.paletaCache && (agora - NEURAL.paletaTs) < 900) return NEURAL.paletaCache;
    let r = 37, g = 99, b = 235; // fallback WAVES Royal Blue
    try {
      const ds = getComputedStyle(document.documentElement).getPropertyValue('--ds').trim();
      const m = ds.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
      if (m) { r = +m[1]; g = +m[2]; b = +m[3]; }
    } catch (_) { }
    // Calcula tons harmônicos: núcleo profundo, primária, ciano/claro, branco luminoso
    const fundo = [Math.round(r * 0.22), Math.round(g * 0.26), Math.round(Math.min(255, b * 0.42 + 24))];
    const claro = [Math.min(255, Math.round(r * 0.55 + 115)), Math.min(255, Math.round(g * 0.65 + 95)), Math.min(255, Math.round(b * 0.5 + 130))];
    NEURAL.paletaCache = {
      chave: `${r},${g},${b}`,
      base: [r, g, b],
      fundo,
      claro,
      modoClaro: document.documentElement.getAttribute('data-modo') === 'claro',
    };
    NEURAL.paletaTs = agora;
    return NEURAL.paletaCache;
  }

  function _garantirGrafoNeural() {
    if (NEURAL.nos) return;
    const N = 96;
    const phi = Math.PI * (3 - Math.sqrt(5));
    const nos = new Float32Array(N * 4); // x, y, z, fase
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * i) / (N - 1);
      const rad = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = phi * i;
      // Camada mista (75% casca esférica + 25% núcleo interno tipo neurônio 3D)
      const prof = (i % 4 === 0) ? (0.42 + (i % 7) * 0.055) : (0.76 + ((i * 13) % 10) * 0.018);
      nos[i * 4] = Math.cos(theta) * rad * prof;
      nos[i * 4 + 1] = y * prof;
      nos[i * 4 + 2] = Math.sin(theta) * rad * prof;
      nos[i * 4 + 3] = (i * 1.6180339) % (Math.PI * 2);
    }
    const listaArestas = [];
    for (let i = 0; i < N; i++) {
      const xi = nos[i * 4], yi = nos[i * 4 + 1], zi = nos[i * 4 + 2];
      let conex = 0;
      for (let j = i + 1; j < N && conex < 4; j++) {
        const dx = xi - nos[j * 4], dy = yi - nos[j * 4 + 1], dz = zi - nos[j * 4 + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 0.04 && d2 < 0.34) {
          listaArestas.push(i, j);
          conex++;
        }
      }
    }
    NEURAL.nos = nos;
    NEURAL.arestas = new Uint16Array(listaArestas);
    NEURAL.pulsos = [];
    const totalArestas = NEURAL.arestas.length / 2;
    for (let k = 0; k < 40; k++) {
      NEURAL.pulsos.push({
        ativo: k < 10,
        aresta: Math.floor((k * 17) % Math.max(1, totalArestas)),
        t: (k * 0.13) % 1,
        vel: 0.45 + (k % 5) * 0.14,
        dir: (k % 2 === 0) ? 1 : -1,
      });
    }
  }

  function _garantirSprites(pal) {
    if (NEURAL.spritesChave === pal.chave && NEURAL.sprites.no) return NEURAL.sprites;
    const criar = (c0, c1, c2) => {
      const cv = document.createElement('canvas');
      cv.width = 64; cv.height = 64;
      const g = cv.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 1, 32, 32, 31);
      gr.addColorStop(0, c0);
      gr.addColorStop(0.32, c1);
      gr.addColorStop(1, c2);
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
      return cv;
    };
    const [r, g, b] = pal.base;
    const [cr, cg, cb] = pal.claro;
    NEURAL.sprites = {
      no: criar(`rgba(255,255,255,0.95)`, `rgba(${cr},${cg},${cb},0.55)`, `rgba(${r},${g},${b},0)`),
      pulso: criar(`rgba(255,255,255,1)`, `rgba(${cr},${cg},${cb},0.85)`, `rgba(${r},${g},${b},0)`),
    };
    NEURAL.spritesChave = pal.chave;
    return NEURAL.sprites;
  }

  function _atualizarNivelMic() {
    if (!NEURAL.micAnalyser || !NEURAL.micBuf) return 0;
    try {
      NEURAL.micAnalyser.getByteTimeDomainData(NEURAL.micBuf);
      let soma = 0;
      for (let i = 0; i < NEURAL.micBuf.length; i++) {
        const v = (NEURAL.micBuf[i] - 128) / 128;
        soma += v * v;
      }
      const rms = Math.sqrt(soma / NEURAL.micBuf.length);
      return Math.min(1, rms * 4.5);
    } catch (_) {
      return 0;
    }
  }

  async function iniciarMicVisual() {
    if (NEURAL.micStream || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const actx = new AC();
      const src = actx.createMediaStreamSource(stream);
      const an = actx.createAnalyser();
      an.fftSize = 256;
      an.smoothingTimeConstant = 0.75;
      src.connect(an);
      NEURAL.micStream = stream;
      NEURAL.micCtx = actx;
      NEURAL.micAnalyser = an;
      NEURAL.micBuf = new Uint8Array(an.fftSize);
      return true;
    } catch (_) {
      return false;
    }
  }

  function pararMicVisual() {
    try {
      if (NEURAL.micStream) NEURAL.micStream.getTracks().forEach(t => t.stop());
      if (NEURAL.micCtx) NEURAL.micCtx.close();
    } catch (_) { }
    NEURAL.micStream = null;
    NEURAL.micCtx = null;
    NEURAL.micAnalyser = null;
    NEURAL.micBuf = null;
    NEURAL.nivelMic = 0;
  }

  function definirNivelAudio(nivel, tipo) {
    const v = Math.max(0, Math.min(1, Number(nivel) || 0));
    if (tipo === 'mic') NEURAL.nivelMic = v;
    else NEURAL.nivelVoz = v;
  }

  function _desenharEsferaCanvas(cv, dt, agoraS, pal, sprites) {
    const wrap = cv.closest('[data-nx-orb="1"]');
    const rect = cv.getBoundingClientRect();
    const cssW = Math.max(36, Math.round(rect.width || (wrap && wrap.offsetWidth) || 136));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxW = Math.round(cssW * dpr);
    if (cv.width !== pxW || cv.height !== pxW) {
      cv.width = pxW;
      cv.height = pxW;
    }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssW);

    const cx = cssW * 0.5;
    const cy = cssW * 0.5;
    const sim = NEURAL.sim;
    const est = NEURAL.estado;
    const amp = sim.amp;
    const respira = Math.sin(agoraS * (est === 'falando' ? 6.2 : est === 'pensando' ? 3.8 : 1.35)) * (est === 'ocioso' ? 0.016 : 0.025);
    const R = cssW * 0.455 * (sim.escala + respira + amp * 0.065);

    const [r, g, b] = pal.base;
    const [fr, fg, fb] = pal.fundo;
    const [cr, cg, cb] = pal.claro;
    const pf = sim.faseFluido;

    // 1. Recorte esférico limpo (estilo ChatGPT Voice Orb)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.clip();

    // 1a. Fundo profundo azul/tema da esfera
    const bgGrad = ctx.createRadialGradient(cx - R * 0.2, cy - R * 0.28, R * 0.08, cx, cy, R * 1.08);
    bgGrad.addColorStop(0, `rgb(${r},${g},${b})`);
    bgGrad.addColorStop(0.58, `rgb(${Math.round((r + fr) * 0.5)},${Math.round((g + fg) * 0.5)},${Math.round((b + fb) * 0.52)})`);
    bgGrad.addColorStop(1, `rgb(${fr},${fg},${fb})`);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(cx - R - 2, cy - R - 2, R * 2 + 4, R * 2 + 4);

    // 1b. Nuvens fluidas orgânicas estilo ChatGPT Advanced Voice Mode (branco + azul luminoso)
    ctx.globalCompositeOperation = 'screen';
    const nuvens = [
      { ax: Math.cos(pf * 0.72) * 0.36, ay: Math.sin(pf * 0.58) * 0.34 + 0.24, rad: 0.88 + amp * 0.16, cor: `rgba(255,255,255,${(0.74 + amp * 0.22).toFixed(3)})`, mid: `rgba(${cr},${cg},${cb},0.34)` },
      { ax: Math.sin(pf * 0.91 + 1.4) * 0.42, ay: Math.cos(pf * 0.67 + 0.8) * 0.36 - 0.14, rad: 0.76 + amp * 0.12, cor: `rgba(${cr},${cg},${cb},${(0.62 + sim.brilhoNucleo * 0.25).toFixed(3)})`, mid: `rgba(${r},${g},${b},0.22)` },
      { ax: Math.cos(pf * 1.18 + 3.1) * 0.32, ay: Math.sin(pf * 1.05 + 2.2) * 0.32 + 0.12, rad: 0.62 + amp * 0.18, cor: `rgba(255,255,255,${(0.45 + amp * 0.35).toFixed(3)})`, mid: `rgba(${cr},${cg},${cb},0.16)` },
    ];
    for (let i = 0; i < nuvens.length; i++) {
      const nv = nuvens[i];
      const nx = cx + nv.ax * R;
      const ny = cy + nv.ay * R;
      const nr = nv.rad * R;
      const ng = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
      ng.addColorStop(0, nv.cor);
      ng.addColorStop(0.48, nv.mid);
      ng.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = ng;
      ctx.beginPath();
      ctx.arc(nx, ny, nr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 1c. Ondas receptivas sutis no estado "ouvindo" ou "falando"
    if (est === 'ouvindo' || est === 'falando') {
      const nOndas = est === 'falando' ? 2 : 3;
      for (let k = 0; k < nOndas; k++) {
        const p = ((agoraS * (est === 'falando' ? 1.1 : 0.75) + k / nOndas) % 1);
        const rr = R * (0.18 + p * 0.84);
        const al = Math.sin(p * Math.PI) * (0.22 + amp * 0.35);
        ctx.strokeStyle = `rgba(255,255,255,${al.toFixed(3)})`;
        ctx.lineWidth = est === 'falando' ? 1.8 : 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 2. Rede Neural 3D Viva (J.A.R.V.I.S. — Fibonacci Sphere + Axônios Curvos + Sinapses Elétricas)
    if (cssW >= 54) {
      const nos = NEURAL.nos;
      const arestas = NEURAL.arestas;
      const N = nos.length / 4;
      const cosY = Math.cos(sim.rotY), sinY = Math.sin(sim.rotY);
      const cosX = Math.cos(sim.rotX), sinX = Math.sin(sim.rotX);
      const fov = 2.65;
      const projX = new Float32Array(N);
      const projY = new Float32Array(N);
      const projZ = new Float32Array(N);

      const dispAmp = est === 'falando' ? (0.065 + amp * 0.11) : est === 'pensando' ? 0.055 : est === 'ouvindo' ? (0.03 + amp * 0.07) : 0.02;
      for (let i = 0; i < N; i++) {
        let x = nos[i * 4], y = nos[i * 4 + 1], z = nos[i * 4 + 2];
        const faseNo = nos[i * 4 + 3];
        const disp = 1 + Math.sin(agoraS * (est === 'pensando' ? 4.2 : 2.1) + faseNo) * dispAmp;
        x *= disp; y *= disp; z *= disp;
        // Rotação Y
        const x1 = x * cosY - z * sinY;
        const z1 = x * sinY + z * cosY;
        // Rotação X
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;
        const escProj = fov / (fov - z2);
        projX[i] = cx + x1 * R * 0.88 * escProj;
        projY[i] = cy + y2 * R * 0.88 * escProj;
        projZ[i] = z2;
      }

      // 2a. Axônios/dendritos em 2 batches (fundo e frente — zero beginPath por aresta!)
      ctx.globalCompositeOperation = 'lighter';
      const totalAr = arestas.length / 2;
      const passoAr = cssW < 92 ? 2 : 1;
      for (let camada = 0; camada < 2; camada++) {
        ctx.beginPath();
        ctx.strokeStyle = camada === 0
          ? `rgba(${cr},${cg},${cb},${(0.11 + sim.brilhoNucleo * 0.08).toFixed(3)})`
          : `rgba(255,255,255,${(0.22 + sim.brilhoNucleo * 0.16 + amp * 0.14).toFixed(3)})`;
        ctx.lineWidth = camada === 0 ? 0.75 : (cssW > 180 ? 1.15 : 0.95);
        for (let e = 0; e < totalAr; e += passoAr) {
          const a = arestas[e * 2], bIdx = arestas[e * 2 + 1];
          const zm = (projZ[a] + projZ[bIdx]) * 0.5;
          if ((camada === 0 && zm >= 0.05) || (camada === 1 && zm < 0.05)) continue;
          const ax = projX[a], ay = projY[a], bx = projX[bIdx], by = projY[bIdx];
          // Curva orgânica puxada suavemente ao centro (efeito dendrito neural esférico)
          const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
          const qx = mx + (mx - cx) * 0.08, qy = my + (my - cy) * 0.08;
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo(qx, qy, bx, by);
        }
        ctx.stroke();
      }

      // 2b. Neurônios (somas) com sprite radial pré-renderizado (zero shadowBlur!)
      const spNo = sprites.no;
      const tamBaseNo = cssW > 180 ? 9.5 : cssW > 110 ? 7.2 : 5.4;
      for (let i = 0; i < N; i++) {
        const z = projZ[i];
        if (z < -0.55) continue;
        const profAl = Math.max(0.18, Math.min(1, (z + 0.85) * 0.62));
        const sz = tamBaseNo * (0.65 + profAl * 0.55) * (i % 7 === 0 ? 1.4 : 1);
        ctx.globalAlpha = profAl * (0.62 + amp * 0.35);
        ctx.drawImage(spNo, projX[i] - sz * 0.5, projY[i] - sz * 0.5, sz, sz);
      }

      // 2c. Impulsos sinápticos elétricos viajando pelos axônios com cauda luminosa
      const spPulso = sprites.pulso;
      const tamPulso = cssW > 180 ? 14 : cssW > 110 ? 10.5 : 7.5;
      for (let k = 0; k < NEURAL.pulsos.length; k++) {
        const pu = NEURAL.pulsos[k];
        if (!pu.ativo) continue;
        const eIdx = pu.aresta * 2;
        if (eIdx + 1 >= arestas.length) continue;
        const ia = pu.dir > 0 ? arestas[eIdx] : arestas[eIdx + 1];
        const ib = pu.dir > 0 ? arestas[eIdx + 1] : arestas[eIdx];
        const zm = (projZ[ia] + projZ[ib]) * 0.5;
        if (zm < -0.35) continue;
        const ax = projX[ia], ay = projY[ia], bx = projX[ib], by = projY[ib];
        const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5;
        const qx = mx + (mx - cx) * 0.08, qy = my + (my - cy) * 0.08;
        const alBase = Math.sin(pu.t * Math.PI) * Math.max(0.35, (zm + 0.85) * 0.65);
        // Cabeça + 2 pontos de cauda sináptica
        for (let tr = 0; tr < 3; tr++) {
          const tt = Math.max(0, pu.t - tr * 0.065);
          const u = 1 - tt;
          const px = u * u * ax + 2 * u * tt * qx + tt * tt * bx;
          const py = u * u * ay + 2 * u * tt * qy + tt * tt * by;
          const sz = tamPulso * (1 - tr * 0.28) * (1 + amp * 0.25);
          ctx.globalAlpha = Math.min(1, alBase * (1 - tr * 0.34));
          ctx.drawImage(spPulso, px - sz * 0.5, py - sz * 0.5, sz, sz);
        }
      }
      ctx.globalAlpha = 1;

      // 2d. Núcleo central sináptico (soma principal estilo J.A.R.V.I.S.)
      const somaR = R * (0.28 + sim.brilhoNucleo * 0.14 + amp * 0.12);
      const sg = ctx.createRadialGradient(cx, cy, 0, cx, cy, somaR);
      sg.addColorStop(0, `rgba(255,255,255,${(0.68 + amp * 0.3).toFixed(3)})`);
      sg.addColorStop(0.45, `rgba(${cr},${cg},${cb},${(0.32 + sim.brilhoNucleo * 0.24).toFixed(3)})`);
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(cx, cy, somaR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Acabamento esférico de vidro + borda luminosa interna (profundidade 3D limpa)
    ctx.globalCompositeOperation = 'source-over';
    const rim = ctx.createRadialGradient(cx - R * 0.28, cy - R * 0.3, R * 0.12, cx, cy, R);
    rim.addColorStop(0, 'rgba(255,255,255,0.16)');
    rim.addColorStop(0.74, 'rgba(255,255,255,0)');
    rim.addColorStop(0.94, `rgba(${fr},${fg},${fb},0.22)`);
    rim.addColorStop(1, `rgba(${cr},${cg},${cb},0.52)`);
    ctx.fillStyle = rim;
    ctx.fillRect(cx - R - 2, cy - R - 2, R * 2 + 4, R * 2 + 4);
    ctx.restore();

    // 4. Anel orbital fino J.A.R.V.I.S. fora da esfera (discreto, responde ao estado)
    if (cssW >= 96) {
      ctx.save();
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${(sim.anelAlpha + amp * 0.25).toFixed(3)})`;
      ctx.lineWidth = 1;
      const rAnel = R + 4.5;
      ctx.beginPath();
      ctx.arc(cx, cy, rAnel, sim.rotY * 1.4, sim.rotY * 1.4 + Math.PI * 1.35);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,255,${(sim.anelAlpha * 0.7).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, rAnel + 2.5, -sim.rotY * 0.9, -sim.rotY * 0.9 + Math.PI * 0.62);
      ctx.stroke();
      ctx.restore();
    }
  }

  function _tickNeural(ts) {
    NEURAL.rafId = 0;
    const canvases = document.querySelectorAll('canvas.nx-orb-canvas');
    if (!canvases.length) return;
    if (document.hidden) {
      NEURAL.ultimoT = 0;
      NEURAL.rafId = requestAnimationFrame(_tickNeural);
      return;
    }

    // Economia de GPU/RAM: 30 FPS suaves quando em espera (ocioso); 60 FPS imediatos em ouvindo/pensando/falando
    if (NEURAL.estado === 'ocioso' && NEURAL.ultimoT && (ts - NEURAL.ultimoT) < 31) {
      NEURAL.rafId = requestAnimationFrame(_tickNeural);
      return;
    }

    const dt = NEURAL.ultimoT ? Math.min(0.05, (ts - NEURAL.ultimoT) / 1000) : 0.016;
    NEURAL.ultimoT = ts;
    const agoraS = ts / 1000;
    const est = NEURAL.estado;
    const sim = NEURAL.sim;

    // Alvos físicos por estado (interpolação suave sem pulos)
    const alvos = {
      ocioso:   { velRot: 0.24, velFluido: 0.34, escala: 1.00, brilho: 0.36, anel: 0.22, ativos: 8,  velPulso: 0.42 },
      ouvindo:  { velRot: 0.46, velFluido: 0.65, escala: 1.03, brilho: 0.56, anel: 0.42, ativos: 16, velPulso: 0.72 },
      pensando: { velRot: 1.08, velFluido: 1.25, escala: 0.97, brilho: 0.78, anel: 0.62, ativos: 34, velPulso: 1.25 },
      falando:  { velRot: 0.62, velFluido: 1.05, escala: 1.05, brilho: 0.85, anel: 0.54, ativos: 26, velPulso: 1.05 },
    }[est] || { velRot: 0.24, velFluido: 0.34, escala: 1.00, brilho: 0.36, anel: 0.22, ativos: 8, velPulso: 0.42 };

    const kLerp = Math.min(1, dt * 5.2);
    sim.velRot += (alvos.velRot - sim.velRot) * kLerp;
    sim.velFluido += (alvos.velFluido - sim.velFluido) * kLerp;
    sim.escala += (alvos.escala - sim.escala) * kLerp;
    sim.brilhoNucleo += (alvos.brilho - sim.brilhoNucleo) * kLerp;
    sim.anelAlpha += (alvos.anel - sim.anelAlpha) * kLerp;

    // Amplitude reativa de voz / microfone (real via AnalyserNode ou envelope orgânico natural)
    let ampAlvo = 0;
    if (est === 'ouvindo') {
      const micReal = Math.max(_atualizarNivelMic(), NEURAL.nivelMic || 0);
      ampAlvo = micReal > 0.02 ? micReal : (0.14 + Math.sin(agoraS * 4.2) * 0.08 + Math.sin(agoraS * 9.3) * 0.05);
    } else if (est === 'falando') {
      const envFala = 0.32 + Math.abs(Math.sin(agoraS * 7.4)) * 0.34 + Math.abs(Math.sin(agoraS * 13.1 + 1.2)) * 0.22;
      ampAlvo = Math.max(NEURAL.nivelVoz, envFala);
    } else if (est === 'pensando') {
      ampAlvo = 0.20 + Math.sin(agoraS * 5.5) * 0.12;
    }
    sim.amp += (ampAlvo - sim.amp) * Math.min(1, dt * 11);

    sim.rotY += dt * (sim.velRot + sim.amp * 0.55);
    sim.rotX = 0.24 + Math.sin(agoraS * 0.45) * 0.18;
    sim.faseFluido += dt * (sim.velFluido + sim.amp * 1.15);

    // Atualiza pool de impulsos sinápticos
    _garantirGrafoNeural();
    const totalArestas = Math.max(1, NEURAL.arestas.length / 2);
    let contAtivos = 0;
    for (let i = 0; i < NEURAL.pulsos.length; i++) {
      const pu = NEURAL.pulsos[i];
      if (pu.ativo) {
        pu.t += dt * pu.vel * alvos.velPulso * (1 + sim.amp * 0.65);
        if (pu.t >= 1) {
          pu.ativo = false;
          pu.t = 0;
        } else {
          contAtivos++;
        }
      }
    }
    if (contAtivos < alvos.ativos) {
      for (let i = 0; i < NEURAL.pulsos.length && contAtivos < alvos.ativos; i++) {
        const pu = NEURAL.pulsos[i];
        if (!pu.ativo) {
          pu.ativo = true;
          pu.t = 0;
          pu.aresta = Math.floor(Math.random() * totalArestas);
          pu.vel = 0.55 + Math.random() * 0.65;
          pu.dir = Math.random() < 0.5 ? 1 : -1;
          contAtivos++;
        }
      }
    }

    const pal = _lerCorTemaRGB();
    const sprites = _garantirSprites(pal);
    for (let i = 0; i < canvases.length; i++) {
      _desenharEsferaCanvas(canvases[i], dt, agoraS, pal, sprites);
    }
    _atualizarEqualizadoresDOM(sim.amp);

    const reduzMov = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduzMov) {
      NEURAL.rafId = requestAnimationFrame(_tickNeural);
    }
  }

  let _ultimoEqLv = -1;
  function _atualizarEqualizadoresDOM(amp) {
    const ativo = NEURAL.estado === 'ouvindo' || NEURAL.estado === 'falando';
    const lv = ativo ? Math.max(1, Math.min(5, Math.round(amp * 5))) : 0;
    if (lv === _ultimoEqLv) return;
    _ultimoEqLv = lv;
    document.querySelectorAll('.nx-eq').forEach(el => {
      if (lv > 0) el.setAttribute('data-lv', String(lv));
      else el.removeAttribute('data-lv');
    });
  }

  function montarEsferas() {
    _garantirGrafoNeural();
    const canvases = document.querySelectorAll('canvas.nx-orb-canvas');
    if (!canvases.length) return;
    if (!NEURAL.rafId) {
      NEURAL.ultimoT = 0;
      NEURAL.rafId = requestAnimationFrame(_tickNeural);
    }
  }

  function calcularFiltroEsfera() {
    return '';
  }

  function htmlEsfera(opcoes) {
    const o = opcoes || {};
    const tam = o.tamanho || 148;
    const est = o.estado || NEURAL.estado || 'ocioso'; // ocioso | ouvindo | pensando | falando
    const mudo = !!o.mudo;
    return `<div class="nx-orb-wrap nx-est-${esc(est)} ${mudo ? 'nx-mudo' : ''}" data-sz="${tam}" data-nx-orb="1">
      <div class="nx-orb-halo" aria-hidden="true"></div>
      <div class="nx-orb-core"><canvas class="nx-orb-canvas" aria-hidden="true"></canvas></div>
      ${mudo ? `<span class="nx-orb-mudo-badge" aria-label="Microfone do PC pausado">${I('microfone_off', 'p')}</span>` : ''}
    </div>`;
  }

  function atualizarEstadoEsferas(estado, mudo) {
    const est = estado || 'ocioso';
    NEURAL.estado = est;
    const rotulos = {
      ocioso: 'Em espera · Neurônio ativo',
      ouvindo: 'Ouvindo você…',
      pensando: 'Processando sinapses…',
      falando: 'NEXUS falando…',
    };
    document.querySelectorAll('[data-nx-orb="1"]').forEach(w => {
      w.classList.remove('nx-est-ocioso', 'nx-est-ouvindo', 'nx-est-pensando', 'nx-est-falando');
      w.classList.add('nx-est-' + est);
      if (mudo != null) w.classList.toggle('nx-mudo', !!mudo);
    });
    const stEl = document.getElementById('nx-hud-estado');
    if (stEl) {
      stEl.textContent = rotulos[est] || rotulos.ocioso;
      stEl.setAttribute('data-est', est);
    }
    const palco = document.querySelector('.nx-hud-palco');
    if (palco) palco.classList.toggle('nx-palco-ativo', est !== 'ocioso');
    const eqPalco = document.getElementById('nx-palco-eq');
    if (eqPalco) eqPalco.classList.toggle('ativo', est === 'ouvindo' || est === 'falando');
    montarEsferas();
  }

  /* ------------------------------------------------------------------ Ilha Global Dynamic Island (Web/PWA PC & iPhone) */
  const ILHA = {
    timerFechar: 0,
    timerHide: 0,
    timerGlow: 0,
    callbacks: {},
    tipoAtual: 'oculto',
  };

  function _htmlEq(azul, ativo) {
    return `<span class="nx-eq${azul ? ' azul' : ''}${ativo ? ' ativo' : ''}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`;
  }

  function _ligarCliquesIlha(el) {
    el.querySelectorAll('[data-nx-isl]').forEach(bt => {
      bt.addEventListener('click', ev => {
        ev.stopPropagation();
        const ac = bt.dataset.nxIsl;
        if (ac === 'fechar') {
          if (typeof ILHA.callbacks.aoCancelar === 'function') ILHA.callbacks.aoCancelar();
          fecharIlha();
        } else if (ac === 'abrir') {
          if (typeof ILHA.callbacks.aoAbrir === 'function') ILHA.callbacks.aoAbrir();
          fecharIlha();
        } else if (ac === 'sim') {
          const fn = ILHA.callbacks.aoConfirmar;
          fecharIlha();
          if (typeof fn === 'function') fn();
        } else if (ac === 'nao') {
          const fn = ILHA.callbacks.aoRecusar;
          fecharIlha();
          if (typeof fn === 'function') fn();
        }
      });
    });
  }

  function mostrarIlha(tipo, dados) {
    const el = document.getElementById('nx-island');
    if (!el) return;
    const d = dados || {};
    clearTimeout(ILHA.timerFechar);
    clearTimeout(ILHA.timerHide);
    clearTimeout(ILHA.timerGlow);
    ILHA.callbacks = {
      aoAbrir: d.aoAbrir || null,
      aoCancelar: d.aoCancelar || null,
      aoConfirmar: d.aoConfirmar || null,
      aoRecusar: d.aoRecusar || null,
    };
    ILHA.tipoAtual = tipo || 'escutando';
    el.hidden = false;
    el.dataset.tipo = ILHA.tipoAtual;

    let corpo = '';
    if (ILHA.tipoAtual === 'escutando') {
      const txt = String(d.texto || '').trim();
      corpo = `<div class="nx-isl-body"><div class="nx-isl-row">
        ${htmlEsfera({ tamanho: 24, estado: 'ouvindo' })}
        <span class="nx-isl-rec" aria-hidden="true"></span>
        <span class="nx-isl-txt${txt ? '' : ' vazio'}" id="nx-isl-live-txt">${esc(txt || 'Fale…')}</span>
        ${_htmlEq(false, true)}
        <button type="button" class="nx-isl-mini" data-nx-isl="abrir" aria-label="Abrir NEXUS IA">${I('abrir', 'p')}</button>
        <button type="button" class="nx-isl-mini" data-nx-isl="fechar" aria-label="Cancelar escuta">${I('cancelar', 'p')}</button>
      </div></div>`;
    } else if (ILHA.tipoAtual === 'processando') {
      corpo = `<div class="nx-isl-body"><div class="nx-isl-row">
        ${htmlEsfera({ tamanho: 24, estado: 'pensando' })}
        <span class="nx-isl-txt">${esc(d.etapa || d.texto || 'Processando sinapses…')}</span>
        <span class="nx-isl-orb-dot" aria-hidden="true"></span>
      </div><div class="nx-isl-sweep" aria-hidden="true"></div></div>`;
    } else if (ILHA.tipoAtual === 'confirmacao') {
      corpo = `<div class="nx-isl-body">
        <div class="nx-isl-head">
          ${htmlEsfera({ tamanho: 30, estado: 'ouvindo' })}
          <div class="nx-isl-head-info">
            <span class="nx-isl-kicker">NEXUS · confirmar ação?</span>
            <span class="nx-isl-tit">${esc(d.titulo || 'Ação no PC')}</span>
          </div>
          <button type="button" class="nx-isl-mini" data-nx-isl="fechar" aria-label="Fechar">${I('cancelar', 'p')}</button>
        </div>
        <div class="nx-isl-preview">${esc(d.descricao || d.texto || 'Deseja executar esta ação?')}</div>
        <div class="nx-isl-foot">
          <span class="nx-isl-hint">${_htmlEq(true, true)}<span>ouvindo… pode falar</span></span>
          <span class="nx-isl-acoes">
            <button type="button" class="nx-isl-bt" data-nx-isl="nao">Não</button>
            <button type="button" class="nx-isl-bt cheio" data-nx-isl="sim">Sim, executar</button>
          </span>
        </div>
      </div>`;
    } else if (ILHA.tipoAtual === 'midia') {
      const pct = Math.max(0, Math.min(100, Math.round(d.progresso != null ? d.progresso : 65)));
      corpo = `<div class="nx-isl-body"><div class="nx-isl-row">
        <div class="nx-isl-badge-sq">${htmlEsfera({ tamanho: 28, estado: d.tocando === false ? 'ocioso' : 'falando' })}</div>
        <div class="nx-isl-midia-col">
          <span class="nx-isl-tit">${esc(d.titulo || 'Controle de mídia')}</span>
          <span class="nx-isl-sub">${esc(d.subtitulo || 'NOPC')}</span>
          <progress class="nx-isl-prog" max="100" value="${pct}"></progress>
        </div>
        ${_htmlEq(true, d.tocando !== false)}
      </div></div>`;
    } else {
      const okSt = d.ok !== false;
      corpo = `<div class="nx-isl-body">
        <div class="nx-isl-head">
          ${htmlEsfera({ tamanho: 24, estado: d.falando ? 'falando' : 'ocioso' })}
          <span class="nx-isl-tit">NEXUS</span>
          <span class="nx-isl-ok${okSt ? '' : ' erro'}">${okSt ? 'Concluído ✓' : 'Atenção'}</span>
          <div class="u-f1"></div>
          ${d.falando ? _htmlEq(true, true) : ''}
          <button type="button" class="nx-isl-mini" data-nx-isl="abrir" aria-label="Abrir NEXUS IA">${I('abrir', 'p')}</button>
          <button type="button" class="nx-isl-mini" data-nx-isl="fechar" aria-label="Fechar">${I('cancelar', 'p')}</button>
        </div>
        <div class="nx-isl-resp">${esc(d.resposta || d.texto || 'Pronto.')}</div>
      </div>`;
    }

    el.innerHTML = corpo;
    _ligarCliquesIlha(el);
    montarEsferas();

    // Dispara mola elástica de abertura + flash glow #2563EB (380ms)
    requestAnimationFrame(() => {
      el.classList.add('on', 'glow');
      ILHA.timerGlow = setTimeout(() => el.classList.remove('glow'), 420);
    });

    if (d.autoFecharMs && d.autoFecharMs > 0) {
      ILHA.timerFechar = setTimeout(() => fecharIlha(), d.autoFecharMs);
    }
  }

  function atualizarTextoIlha(texto) {
    const el = document.getElementById('nx-isl-live-txt');
    if (!el) return;
    const t = String(texto || '').trim();
    el.textContent = t || 'Fale…';
    el.classList.toggle('vazio', !t);
  }

  function fecharIlha() {
    const el = document.getElementById('nx-island');
    if (!el) return;
    clearTimeout(ILHA.timerFechar);
    clearTimeout(ILHA.timerGlow);
    ILHA.tipoAtual = 'oculto';
    el.classList.remove('on', 'glow');
    clearTimeout(ILHA.timerHide);
    ILHA.timerHide = setTimeout(() => {
      if (!el.classList.contains('on')) {
        el.hidden = true;
        el.innerHTML = '';
      }
    }, 430);
  }

  /* ------------------------------------------------------------------ comunicação segura com Helper NEXUS */
  async function pedir(cx, acao, args, tempo) {
    if (!cx || cx.demo || !cx.online || !cx.pedirWebrtc) {
      throw new Error('Conecte ao PC para usar o Helper NEXUS.');
    }
    return cx.pedirWebrtc(acao, args || {}, { tempo: tempo || 18000 });
  }

  /* ------------------------------------------------------------------ auto-indexação dos botões do painel */
  function coletarBotoesDOM(paginaAtual) {
    const mapa = new Map();
    const add = (chave, tipo, valor, rotulo, aba) => {
      if (!chave || !rotulo || mapa.has(chave)) return;
      mapa.set(chave, { chave, tipo, valor, rotulo, aba: aba || '' });
    };
    // Navegação (abas)
    document.querySelectorAll('[data-ir]').forEach(el => {
      const v = el.getAttribute('data-ir');
      const r = el.getAttribute('data-dica') || el.getAttribute('aria-label') || v;
      if (v && v !== 'menu') add('ir:' + v, 'ir', v, 'Abrir ' + r, v);
    });
    // Ações do painel visíveis agora
    document.querySelectorAll('#pagina [data-a], #topo [data-a]').forEach(el => {
      const v = el.getAttribute('data-a');
      const r = el.getAttribute('data-dica') || el.getAttribute('aria-label') || el.innerText.trim();
      if (v && r) add('a:' + v, 'a', v, r, paginaAtual);
    });
    document.querySelectorAll('#pagina [data-fin-acao]').forEach(el => {
      const v = el.getAttribute('data-fin-acao');
      const r = el.getAttribute('data-dica') || el.getAttribute('aria-label') || el.innerText.trim();
      if (v && r) add('fin:' + v, 'fin', v, r, 'financas');
    });
    document.querySelectorAll('#pagina [data-energia]').forEach(el => {
      const v = el.getAttribute('data-energia');
      const r = el.getAttribute('data-dica') || el.getAttribute('aria-label') || v;
      if (v && r) add('en:' + v, 'energia', v, r, paginaAtual);
    });
    document.querySelectorAll('#pagina [data-midia]').forEach(el => {
      const v = el.getAttribute('data-midia');
      const r = el.getAttribute('data-dica') || el.getAttribute('aria-label') || v;
      if (v && r) add('mid:' + v, 'midia', v, r, paginaAtual);
    });
    return Array.from(mapa.values());
  }

  async function sincronizarBotoesPainel(cx, paginaAtual, forcar) {
    if (!cx || cx.demo || !cx.online) return;
    if (!forcar && Date.now() - state.ultimoSyncBotoes < 25000) return;
    state.ultimoSyncBotoes = Date.now();
    const lista = coletarBotoesDOM(paginaAtual || '');
    if (!lista.length) return;
    try { await pedir(cx, 'nexus_botoes_sync', { botoes: lista }, 8000); } catch (_) {}
  }

  function executarAcaoPainel(acao, api) {
    if (!acao || !acao.tipo) return;
    if (acao.tipo === 'ir' && api && api.irPara) {
      api.irPara(acao.valor);
      return;
    }
    if (acao.aba && api && api.irPara && api.paginaAtual && api.paginaAtual() !== acao.aba) {
      api.irPara(acao.aba);
      setTimeout(() => executarAcaoPainel(Object.assign({}, acao, { aba: '' }), api), 220);
      return;
    }
    if (acao.tipo === 'a') {
      const el = document.querySelector(`[data-a="${CSS.escape(acao.valor)}"]`);
      if (el) el.click();
    } else if (acao.tipo === 'fin') {
      const el = document.querySelector(`[data-fin-acao="${CSS.escape(acao.valor)}"]`);
      if (el) el.click();
    } else if (acao.tipo === 'energia' || acao.tipo === 'energia_confirmar') {
      if (api && api.energia) api.energia(acao.valor);
    } else if (acao.tipo === 'midia') {
      const el = document.querySelector(`[data-midia="${CSS.escape(acao.valor)}"]`);
      if (el) el.click();
    }
  }

  /* ------------------------------------------------------------------ gravação curta de áudio (Face ID vocal / STT) */
  async function gravarAudioCurto(ms) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      return null;
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    let formato = 'webm', mime = 'audio/webm;codecs=opus';
    if (!MediaRecorder.isTypeSupported(mime)) {
      if (MediaRecorder.isTypeSupported('audio/mp4')) { formato = 'mp4'; mime = 'audio/mp4'; }
      else { formato = 'webm'; mime = ''; }
    }
    return new Promise((resolve, reject) => {
      const chunks = [];
      let mr;
      try { mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); }
      catch (_) { mr = new MediaRecorder(stream); }
      mr.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      mr.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type: mime || 'audio/webm' });
        const fr = new FileReader();
        fr.onloadend = () => resolve({ audio: String(fr.result || '').split(',')[1] || '', formato });
        fr.onerror = () => reject(new Error('Falha ao ler áudio gravado'));
        fr.readAsDataURL(blob);
      };
      mr.start();
      setTimeout(() => { if (mr.state === 'recording') mr.stop(); }, ms || 2800);
    });
  }

  /* ------------------------------------------------------------------ executar comando no NEXUS */
  async function executarComando(cx, texto, opcoes, api) {
    const o = opcoes || {};
    atualizarEstadoEsferas('pensando');
    const res = await pedir(cx, 'nexus_comando', {
      texto: texto || '',
      audio: o.audio || '',
      formato: o.formato || 'webm',
      origem: o.origem || 'painel',
      confirmado: !!o.confirmado,
      falar_local: false,
      delegar_ia: o.delegarIa !== false,
    }, 28000);

    if (res && res.nao_local) {
      return res;
    }

    if (res && res.acao_painel && !res.requer_confirmacao) {
      executarAcaoPainel(res.acao_painel, api);
    }
    if (res && res.mp3 && window.Voz) {
      const chave = 'nx_' + Date.now();
      window.Voz.guardarAudio(chave, res.mp3);
      res._audioChave = chave;
      if (o.tocarAudio !== false) {
        atualizarEstadoEsferas('falando');
        window.Voz.falar(chave, () => atualizarEstadoEsferas('ocioso'));
      }
    } else if (res && res.fala && window.Voz && o.falarSempre !== false && o.tocarAudio !== false) {
      atualizarEstadoEsferas('falando');
      window.Voz.falarNavegador(res.fala, () => atualizarEstadoEsferas('ocioso'));
    } else if (o.tocarAudio !== false) {
      atualizarEstadoEsferas('ocioso');
    }

    if (res && res.requer_confirmacao && api && api.confirmar) {
      const okConf = await api.confirmar('seguranca', 'Confirmar ação sensível', res.fala || `Executar "${texto}" agora?`);
      if (okConf) {
        return executarComando(cx, texto, Object.assign({}, o, { confirmado: true }), api);
      }
    }
    return res;
  }

  /* ------------------------------------------------------------------ Central NEXUS Apple HIG (Modal) */
  async function abrirCentral(cx, api) {
    const carregarDados = async () => {
      try {
        const [st, bt, hist] = await Promise.all([
          pedir(cx, 'nexus_status', {}, 8000).catch(() => null),
          pedir(cx, 'nexus_botoes_listar', {}, 8000).catch(() => null),
          pedir(cx, 'nexus_historico', { limite: 20 }, 8000).catch(() => null),
        ]);
        if (st && st.ok) state.status = st;
        if (bt && bt.ok) state.botoes = bt;
        if (hist && hist.ok) state.historico = hist.itens || [];
      } catch (_) {}
    };
    await carregarDados();

    const desenharModal = () => {
      const st = state.status;
      const cfg = (st && st.config) || { mic_ativo: true, voz_motor: 'gemini', voz_gemini: 'Charon', voz_edge: 'pt-BR-AntonioNeural', hud_visivel: true, biometria_sensivel: true };
      const bio = (st && st.biometria) || { cadastrada: false, amostras: 0, recomendado: 3 };
      const online = !!(st && st.ativo);
      const segAba = [
        ['voz', 'Voz & Face ID'],
        ['botoes', 'Botões'],
        ['historico', 'Histórico'],
      ].map(([id, lbl]) => `<button type="button" class="bt p ${state.abaModal === id ? 'ativo' : ''}" data-nx-aba="${id}">${lbl}</button>`).join('');

      let corpo = '';
      if (!online) {
        corpo = `<div class="alerta">${I('info')}<div>O Helper Desktop NEXUS inicia automaticamente com o PC. Verifique se o PC está ligado.</div></div>`;
      } else if (state.abaModal === 'voz') {
        const vozGemAtual = String(cfg.voz_gemini || 'Charon');
        const motorSel = cfg.voz_motor === 'gemini'
          ? ('gemini_' + vozGemAtual.toLowerCase())
          : (cfg.voz_motor === 'piper' ? 'piper' : (cfg.voz_edge === 'pt-BR-FabioNeural' ? 'edge_fabio' : (cfg.voz_motor === 'navegador' ? 'navegador' : 'edge_antonio')));
        corpo = `
          <div class="col gpc-m-1e6890">
            <div class="nx-central-topo">
              ${htmlEsfera({ tamanho: 84, estado: 'ocioso', mudo: !cfg.mic_ativo })}
              <div class="col gpc-m-2192d6">
                <div class="linha gpc-m-076239">
                  <b class="gpc-m-adaa8d">NEXUS Ativo</b>
                  <span class="fin-tag ok">${cfg.voz_motor === 'gemini' ? 'Google AI Studio TTS' : 'Voz Local / Grátis'}</span>
                  ${st.vosk_pronto ? '<span class="fin-tag">Vosk PT-BR Offline</span>' : ''}
                </div>
                <span class="suave peq">Diga <b>"Nexus"</b> perto do PC, use <b>Ctrl+Shift+Espaço</b> ou toque na esfera no celular.</span>
              </div>
            </div>

            <div class="linha sep gpc-m-b3adbc"><span class="linha">${I('microfone', 'p')}Escuta contínua "Nexus" no PC</span><button type="button" class="chave ${cfg.mic_ativo ? 'on' : ''}" data-nx-cfg="mic_ativo" role="switch" aria-checked="${cfg.mic_ativo}" aria-label="Escuta contínua Nexus no PC"></button></div>
            <div class="linha sep gpc-m-b3adbc"><span class="linha">${I('tela', 'p')}Mini esfera flutuante no Windows</span><button type="button" class="chave ${cfg.hud_visivel ? 'on' : ''}" data-nx-cfg="hud_visivel" role="switch" aria-checked="${cfg.hud_visivel}" aria-label="Mini esfera flutuante no Windows"></button></div>
            <div class="linha sep gpc-m-b3adbc"><span class="linha">${I('seguranca', 'p')}Face ID vocal em ações sensíveis</span><button type="button" class="chave ${cfg.biometria_sensivel ? 'on' : ''}" data-nx-cfg="biometria_sensivel" role="switch" aria-checked="${cfg.biometria_sensivel}" aria-label="Face ID vocal em ações sensíveis"></button></div>
            <label class="faixa-linha"><span class="linha">${I('microfone', 'p')}Sensibilidade do microfone (ganho)<b data-nx-ganho-v>+${Math.round(Number(cfg.mic_ganho_db != null ? cfg.mic_ganho_db : 6))} dB</b></span>
              <input type="range" data-nx-ganho min="0" max="18" step="1" value="${Math.round(Number(cfg.mic_ganho_db != null ? cfg.mic_ganho_db : 6))}" aria-label="Sensibilidade do microfone em decibéis"></label>

            <h4 class="sub">${I('voz_premium', 'p')}Voz Google AI Studio (Streaming)</h4>
            <div class="segmentos gpc-m-05b38d">
              <button type="button" class="bt p ${motorSel === 'gemini_charon' ? 'ativo' : ''}" data-nx-voz="gemini_charon">Charon</button>
              <button type="button" class="bt p ${motorSel === 'gemini_orus' ? 'ativo' : ''}" data-nx-voz="gemini_orus">Orus</button>
              <button type="button" class="bt p ${motorSel === 'gemini_fenrir' ? 'ativo' : ''}" data-nx-voz="gemini_fenrir">Fenrir</button>
              <button type="button" class="bt p ${motorSel === 'gemini_puck' ? 'ativo' : ''}" data-nx-voz="gemini_puck">Puck</button>
              <button type="button" class="bt p ${motorSel === 'gemini_kore' ? 'ativo' : ''}" data-nx-voz="gemini_kore">Kore</button>
            </div>
            <div class="segmentos gpc-m-05b38d">
              <button type="button" class="bt p ${motorSel === 'edge_antonio' ? 'ativo' : ''}" data-nx-voz="edge_antonio">Antonio</button>
              <button type="button" class="bt p ${motorSel === 'edge_fabio' ? 'ativo' : ''}" data-nx-voz="edge_fabio">Fabio</button>
              <button type="button" class="bt p ${motorSel === 'piper' ? 'ativo' : ''}" data-nx-voz="piper">Offline</button>
              <button type="button" class="bt p ${motorSel === 'navegador' ? 'ativo' : ''}" data-nx-voz="navegador">Aparelho</button>
            </div>
            <div class="linha gpc-m-920aa3">
              <button type="button" class="bt fin-bt-txt" data-nx-acao="testar-voz">${I('play', 'p')}<span>Testar voz do NEXUS</span></button>
            </div>

            <h4 class="sub">${I('biometria', 'p')}Face ID da sua voz (${bio.amostras}/${bio.recomendado})</h4>
            <div class="suave peq">${bio.cadastrada ? 'Sua assinatura vocal está salva só no PC e protege desligar, finanças e desbloqueio.' : 'Grave 3 frases curtas de ~3s para o NEXUS reconhecer que é você falando nas ações sensíveis.'}</div>
            <div class="linha gpc-m-920aa3">
              <button type="button" class="bt fin-bt-txt cheio" data-nx-acao="gravar-bio" ${state.gravandoBio ? 'disabled' : ''}>${I('microfone', 'p')}<span>${state.gravandoBio ? 'Gravando (~3s)… fale agora!' : (bio.amostras >= bio.recomendado ? 'Reforçar voz' : `Gravar frase ${bio.amostras + 1}/3`)}</span></button>
              ${bio.cadastrada ? `<button type="button" class="bt fin-bt-txt perigo" data-nx-acao="apagar-bio">${I('lixeira', 'p')}<span>Apagar voz</span></button>` : ''}
            </div>
          </div>`;
      } else if (state.abaModal === 'botoes') {
        const winBtns = (state.botoes && state.botoes.windows) || [];
        const panBtns = (state.botoes && state.botoes.painel) || [];
        corpo = `
          <div class="col gpc-m-1e6890">
            <div class="suave peq">O NEXUS indexou <b>${panBtns.length} botões do painel</b> automaticamente e aprende botões de qualquer programa do Windows.</div>
            <div class="campo">
              <input id="nx-ensinar-apelido" placeholder="Apelido do botão onde está o mouse (ex.: Postar)" aria-label="Apelido do botão">
              <button type="button" class="bt p r cheio" data-nx-acao="ensinar-btn" data-dica="Memorizar botão no cursor" aria-label="Memorizar botão">${I('confirmar', 'p')}</button>
            </div>
            <div class="linha sep">
              <span class="suave peq"><b>Botões memorizados do Windows (${winBtns.length})</b></span>
              <button type="button" class="bt p" data-nx-acao="scan-uia">${I('buscar', 'p')}<span>Escanear janela</span></button>
            </div>
            <div class="lista" id="nx-lista-btns">
              ${winBtns.length ? winBtns.map(b => `<div class="item">
                <div class="meio"><b>${esc(b.apelido)}</b><span>${esc(b.processo)}${b.nome_uia ? ' · ' + esc(b.nome_uia) : ''} · ${b.usos}× usado</span></div>
                <button type="button" class="bt p r perigo" data-nx-del-btn="${b.id}" data-dica="Esquecer botão" aria-label="Esquecer botão">${I('lixeira', 'p')}</button>
              </div>`).join('') : `<div class="vazio gpc-m-66b06f"><span class="suave peq">Nenhum botão do Windows salvo ainda. Diga "Nexus, clica em [nome]" ou "Nexus, lembrar botão [apelido]".</span></div>`}
            </div>
          </div>`;
      } else {
        const itens = state.historico || [];
        corpo = `
          <div class="col gpc-m-f17001">
            <div class="suave peq">Registro auditável dos últimos ${itens.length} comandos de voz e verificações de segurança.</div>
            <div class="lista">
              ${itens.length ? itens.map(h => {
                const dt = new Date((h.ts || 0) * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                const tagCls = h.status === 'bloqueado_voz' ? 'critico' : (h.status === 'ok' ? 'ok' : 'aviso');
                const tagTxt = h.status === 'bloqueado_voz' ? 'Bloqueado (voz)' : (h.rota === 'ia' ? 'IA' : '0-token');
                return `<div class="item gpc-m-114a53">
                  <div class="meio">
                    <b>${esc(h.texto)}</b>
                    <span>${dt} · ${esc(h.resposta || h.intencao)}</span>
                  </div>
                  <span class="fin-tag ${tagCls}">${tagTxt}</span>
                </div>`;
              }).join('') : `<div class="vazio gpc-m-66b06f"><span class="suave peq">Nenhum comando registrado ainda.</span></div>`}
            </div>
          </div>`;
      }

      api.folha(`
        <div class="linha sep gpc-m-39ae4d">
          <span class="linha">${I('voz_premium', 'g')}<h3>NEXUS · Voz &amp; Memória</h3></span>
          <button type="button" class="bt p r" data-folha="ok" aria-label="Fechar">${I('cancelar', 'p')}</button>
        </div>
        <div class="segmentos gpc-m-5beb8f">${segAba}</div>
        ${corpo}
      `, raiz => {
        raiz.querySelectorAll('[data-nx-aba]').forEach(b => b.addEventListener('click', () => {
          state.abaModal = b.dataset.nxAba;
          desenharModal();
        }));
        raiz.querySelectorAll('[data-nx-cfg]').forEach(b => b.addEventListener('click', async () => {
          const k = b.dataset.nxCfg;
          const novo = !((state.status && state.status.config && state.status.config[k]));
          try {
            const r = await pedir(cx, 'nexus_config', { [k]: novo });
            if (r && r.config && state.status) state.status.config = r.config;
            atualizarEstadoEsferas('ocioso', !(r && r.config && r.config.mic_ativo));
            desenharModal();
          } catch (e) { api.erro(e); }
        }));
        const rngGanho = raiz.querySelector('input[data-nx-ganho]');
        if (rngGanho) {
          let tmrGanho = null;
          rngGanho.addEventListener('input', () => {
            const db = Math.max(0, Math.min(18, Math.round(Number(rngGanho.value) || 0)));
            const lbl = raiz.querySelector('[data-nx-ganho-v]');
            if (lbl) lbl.textContent = '+' + db + ' dB';
            if (state.status && state.status.config) state.status.config.mic_ganho_db = db;
            if (window.Voz && typeof window.Voz.definirGanhoDb === 'function') window.Voz.definirGanhoDb(db);
            if (api && typeof api.definirGanhoMicDb === 'function') api.definirGanhoMicDb(db);
            clearTimeout(tmrGanho);
            tmrGanho = setTimeout(() => {
              pedir(cx, 'nexus_config', { mic_ganho_db: db }).catch(() => { });
            }, 300);
          });
        }
        raiz.querySelectorAll('[data-nx-voz]').forEach(b => b.addEventListener('click', async () => {
          const v = b.dataset.nxVoz;
          const mapaGem = { gemini_charon: 'Charon', gemini_orus: 'Orus', gemini_fenrir: 'Fenrir', gemini_puck: 'Puck', gemini_kore: 'Kore' };
          const payload = mapaGem[v] ? { voz_motor: 'gemini', voz_gemini: mapaGem[v], modelo_gemini: 'gemini-3.8-flash-lite-tts' }
            : v === 'piper' ? { voz_motor: 'piper' }
            : v === 'navegador' ? { voz_motor: 'navegador' }
            : v === 'edge_fabio' ? { voz_motor: 'edge', voz_edge: 'pt-BR-FabioNeural' }
            : { voz_motor: 'edge', voz_edge: 'pt-BR-AntonioNeural' };
          const payloadAgente = mapaGem[v] ? { motor: 'gemini', voz_gemini: mapaGem[v], modelo_gemini: 'gemini-3.8-flash-lite-tts', nome: 'Google AI Studio · ' + mapaGem[v] }
            : v === 'piper' ? { motor: 'piper' }
            : v === 'edge_fabio' ? { motor: 'edge', voz_edge: 'pt-BR-FabioNeural' }
            : v === 'edge_antonio' ? { motor: 'edge', voz_edge: 'pt-BR-AntonioNeural' }
            : null;
          try {
            const r = await pedir(cx, 'nexus_config', payload);
            if (r && r.config && state.status) state.status.config = r.config;
            if (payloadAgente && cx && typeof cx.pedir === 'function') {
              await cx.pedir('voz_salvar', payloadAgente, { tempo: 8000 }).catch(() => { });
            }
            if (api && typeof api.definirVozPremium === 'function') {
              api.definirVozPremium(v !== 'navegador', mapaGem[v] ? ('Google AI Studio · ' + mapaGem[v]) : v);
            }
            api.aviso('ok', mapaGem[v] ? ('Voz Google AI Studio (' + mapaGem[v] + ') ativada') : 'Voz do NEXUS atualizada');
            desenharModal();
          } catch (e) { api.erro(e); }
        }));
        raiz.querySelectorAll('[data-nx-del-btn]').forEach(b => b.addEventListener('click', async () => {
          try {
            await pedir(cx, 'nexus_botao_apagar', { id: Number(b.dataset.nxDelBtn) });
            await carregarDados();
            desenharModal();
          } catch (e) { api.erro(e); }
        }));
        raiz.querySelectorAll('[data-nx-acao]').forEach(b => b.addEventListener('click', async () => {
          const a = b.dataset.nxAcao;
          try {
            if (a === 'testar-voz') {
              const fraseTeste = 'Olá! Eu sou o Nexus falando pela API de voz do Google AI Studio, pronto e muito mais rápido.';
              const motorAtivo = (state.status && state.status.config && state.status.config.voz_motor) || 'gemini';
              if (motorAtivo === 'navegador' && window.Voz) {
                window.Voz.falarNavegador(fraseTeste);
              } else {
                const r = motorAtivo === 'gemini' && cx && typeof cx.pedir === 'function'
                  ? await cx.pedir('voz_falar', { texto: fraseTeste }, { tempo: 18000 }).catch(() => null)
                  : await pedir(cx, 'nexus_falar', { texto: fraseTeste }, 20000);
                if (r && r.mp3 && window.Voz) {
                  window.Voz.guardarAudio('nx_teste', r.mp3);
                  window.Voz.falar('nx_teste');
                } else if (window.Voz) {
                  window.Voz.falarNavegador('Olá! Eu sou o Nexus.');
                }
              }
            } else if (a === 'gravar-bio') {
              state.gravandoBio = true;
              desenharModal();
              let r;
              try {
                const cap = await gravarAudioCurto(2800);
                r = cap && cap.audio
                  ? await pedir(cx, 'nexus_voz_cadastrar', { audio: cap.audio, formato: cap.formato })
                  : await pedir(cx, 'nexus_voz_cadastrar', { segundos: 2.8 });
              } catch (_) {
                r = await pedir(cx, 'nexus_voz_cadastrar', { segundos: 2.8 });
              }
              state.gravandoBio = false;
              if (r && r.ok) {
                api.aviso('ok', `Amostra ${r.amostras}/${r.recomendado} salva com sucesso!`);
                await carregarDados();
              } else {
                api.erro(new Error((r && r.erro) || 'Falha ao gravar voz'));
              }
              desenharModal();
            } else if (a === 'apagar-bio') {
              await pedir(cx, 'nexus_voz_cadastrar', { apagar: true });
              await carregarDados();
              api.aviso('ok', 'Assinatura vocal apagada.');
              desenharModal();
            } else if (a === 'ensinar-btn') {
              const inp = raiz.querySelector('#nx-ensinar-apelido');
              const ap = inp && inp.value.trim();
              if (!ap) return api.erro(new Error('Escreva um apelido para o botão primeiro.'));
              const r = await pedir(cx, 'nexus_botao_ensinar', { apelido: ap });
              if (r && r.ok) {
                api.aviso('ok', `Botão "${ap}" memorizado em ${r.processo}!`);
                await carregarDados();
                desenharModal();
              } else api.erro(new Error((r && r.erro) || 'Não foi possível memorizar.'));
            } else if (a === 'scan-uia') {
              const r = await pedir(cx, 'nexus_botoes_scan', { limite: 18 });
              const listEl = raiz.querySelector('#nx-lista-btns');
              if (r && r.ok && listEl) {
                const bs = r.botoes || [];
                api.aviso('ok', `${bs.length} botões detectados em ${(r.janela && r.janela.processo) || 'janela ativa'}`);
                if (bs.length) {
                  listEl.innerHTML = bs.map(x => `<div class="item"><div class="meio"><b>${esc(x.nome)}</b><span>${esc((r.janela && r.janela.processo) || '')} · detectado ao vivo</span></div></div>`).join('') + listEl.innerHTML;
                }
              }
            }
          } catch (e) {
            state.gravandoBio = false;
            api.erro(e);
            desenharModal();
          }
        }));
      });
    };
    desenharModal();
  }

  window.GPCNexus = {
    htmlEsfera,
    montarEsferas,
    atualizarEstadoEsferas,
    definirNivelAudio,
    iniciarMicVisual,
    pararMicVisual,
    calcularFiltroEsfera,
    sincronizarBotoesPainel,
    executarComando,
    executarAcaoPainel,
    abrirCentral,
    pedir,
    Ilha: { mostrar: mostrarIlha, atualizarTexto: atualizarTextoIlha, fechar: fecharIlha },
    status: () => state.status,
  };
})();
