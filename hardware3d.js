/**
 * Hardware3D v2 - Gêmeo Digital 3D do Setup Completo da Mesa & Gabinete Aquário Preto
 * WebGL (Three.js r147 offline) com:
 * - Mesa com 3 monitores (Esquerdo pôr-do-sol vermelho, Central dashboard ao vivo, Direito IDE/código + WebCam)
 * - Teclado Mecânico RGB, Mouse sem fio, Deskpad ilustrado, Smartphone e Caixa de Som
 * - Gabinete Aquário Preto panorâmico 270° (vidro removível, topo mesh, botão Power azul)
 * - Water Cooler AIO 240mm (radiador topo + 2 fans brancas + mangueiras 3D + bloco CPU com Telinha LCD interativa)
 * - 4x Fans ARGB Infinity-Mirror (2 base + 2 lateral) + 1x Fan traseira preta + seletor de efeitos RGB
 * - Placa-Mãe Gigabyte H510M K V2 vertical + GPU AMD RX 550 fiel (PCB exposto + carenagem clara)
 * - Painel Traseiro real com espelho I/O, LEDs RJ-45 ao vivo, fonte ATX e cabos 3D curvados
 */
(function () {
  'use strict';

  const instancias = new Map();
  let webglChecado = null;

  const MODOS_RGB = [
    { id: 'rainbow', label: '🌈 Rainbow' },
    { id: 'termico', label: '🌡️ Térmico' },
    { id: 'painel',  label: '🌊 Painel'  },
    { id: 'off',     label: '🌙 RGB Off' }
  ];

  function suportado() {
    if (!window.THREE) return false;
    if (webglChecado !== null) return webglChecado;
    try {
      const c = document.createElement('canvas');
      webglChecado = !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) {
      webglChecado = false;
    }
    return webglChecado;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function formatarBytes(b) {
    if (b == null || isNaN(b)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0, v = Number(b);
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return (v >= 100 ? Math.round(v) : v.toFixed(1).replace('.', ',')) + ' ' + u[i];
  }

  function formatarVel(bps) {
    if (bps == null || isNaN(bps)) return '—';
    return formatarBytes(bps) + '/s';
  }

  function lerLS(k, padrao) {
    try { return localStorage.getItem(k) || padrao; } catch (e) { return padrao; }
  }
  function salvarLS(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }

  function corTermica(temp, padraoHex) {
    if (temp == null || isNaN(temp)) return new THREE.Color(padraoHex);
    const t = Math.max(25, Math.min(90, Number(temp)));
    const c = new THREE.Color();
    if (t <= 48) {
      c.setHex(0x10b981).lerp(new THREE.Color(0x38bdf8), Math.max(0, (42 - t) / 17));
    } else if (t <= 68) {
      c.setHex(0x10b981).lerp(new THREE.Color(0xf59e0b), (t - 48) / 20);
    } else {
      c.setHex(0xf59e0b).lerp(new THREE.Color(0xf43f5e), Math.min(1, (t - 68) / 18));
    }
    return c;
  }

  // Mapa de ambiente procedural de estúdio noturno (preto profundo verdadeiro + reflexos especulares cirúrgicos no metal/vidro)
  function criarAmbienteEstudio(renderer) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x010204);

      const p = (w, h, cor, x, y, z, rx, ry) => {
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: cor, side: THREE.DoubleSide })
        );
        m.position.set(x, y, z);
        m.rotation.set(rx, ry, 0);
        envScene.add(m);
      };
      // Filetes finos de estúdio noturno (garantem brilho limpo nos parafusos, alumínio e vidro sem acinzentar peças pretas)
      p(10, 1.4, 0x3b485e, 0, 17, 4, Math.PI / 2, 0);
      p(7, 1.2, 0x2a364a, -5, 16, -6, Math.PI / 2, 0);
      p(7, 2.4, 0x0d435a, -17, 7, 3, 0, Math.PI / 2);
      p(7, 2.4, 0x0e4438, 17, 6, 3, 0, -Math.PI / 2);
      p(6, 1.8, 0x2d163c, 2, 5, 17, 0, Math.PI);
      p(16, 16, 0x010103, 0, -10, 0, -Math.PI / 2, 0);

      const rt = pmrem.fromScene(envScene, 0.03);
      pmrem.dispose();
      return rt.texture;
    } catch (e) {
      return null;
    }
  }

  // --- TEXTURAS PROCEDURAIS HD & GEOMETRIAS ESCULPIDAS DO SETUP REAL ---

  // Textura de mesa preta profunda acetinada / MDF preto com veios sutis (zero cinza lavado!)
  function criarTexMesaEscura() {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 512;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 1024, 512);
    g.addColorStop(0, '#050608');
    g.addColorStop(0.5, '#080a0e');
    g.addColorStop(1, '#040507');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 512);

    // Veios discretos de madeira preta fosca
    for (let y = 0; y < 512; y += 3) {
      const a = 0.012 + (Math.sin(y * 0.14) * 0.5 + 0.5) * 0.016;
      ctx.fillStyle = (y % 6 === 0) ? `rgba(255,255,255,${a.toFixed(3)})` : `rgba(0,0,0,${(a * 1.8).toFixed(3)})`;
      ctx.fillRect(0, y, 1024, 1.8);
    }
    for (let i = 0; i < 36; i++) {
      const py = (i * 29) % 512;
      ctx.strokeStyle = 'rgba(255,255,255,0.015)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.bezierCurveTo(320, py + Math.sin(i) * 14, 700, py - Math.cos(i) * 12, 1024, py + 4);
      ctx.stroke();
    }
    // Borda chanfrada discreta na frente do tampo
    ctx.fillStyle = 'rgba(255,255,255,0.028)';
    ctx.fillRect(0, 505, 1024, 7);

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    return tex;
  }

  // Deskpad ilustrado monocromático de tecido microtexturizado com costura perimetral
  function criarTexDeskpad() {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 512;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#0c0e14';
    ctx.fillRect(0, 0, 1024, 512);

    // Micro-trama de tecido speed/control
    ctx.strokeStyle = 'rgba(255,255,255,0.022)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 1024; x += 6) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke();
    }
    for (let y = 0; y < 512; y += 6) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke();
    }

    // Costura overlock perimetral realista
    ctx.save();
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.24)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.strokeRect(10, 10, 1004, 492);
    ctx.setLineDash([]);

    // Moldura artística interna
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, 976, 464);
    ctx.lineWidth = 1;
    ctx.strokeRect(34, 34, 956, 444);

    // Grafismo geométrico / astrolábio minimalista
    const cx = 420, cy = 240;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.07)';
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58);
      ctx.lineTo(cx + Math.cos(a) * 265, cy + Math.sin(a) * 215);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(cx, cy, 114, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(cx, cy, 88, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 146, -0.7, 1.9); ctx.stroke();

    // Assinatura estilizada no canto inferior direito
    ctx.fillStyle = 'rgba(226, 232, 240, 0.24)';
    ctx.font = 'italic 700 44px Georgia, serif';
    ctx.fillText('ONE HUNDRED', 610, 448);
    ctx.font = '700 20px monospace';
    ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.fillText('KB 5146 · SERIES EDITION', 658, 108);
    ctx.restore();

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    return tex;
  }

  // Textura de aletas micro-aluminizadas pretas do Radiador 240mm Kalkan Aura
  function criarTexRadiador() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, 512, 256);
    // Canais longitudinais + micro-aletas zigue-zague
    for (let y = 10; y < 246; y += 16) {
      ctx.fillStyle = '#11151e';
      ctx.fillRect(14, y, 484, 5);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      for (let x = 16; x < 496; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, y + 5);
        ctx.lineTo(x + 3, y + 15);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  // Layout real TKL 87 Teclas ABNT2 (G Plus Gamer RGB com apoio de pulso) -> Atlas HD Rainbow + malha esculpida de 87 keycaps + faixas laterais RGB + logo G Plus azul
  function criarTecladoHermesE2Dados() {
    // Coordenadas em unidades de tecla (1u = 1.0); largura total TKL = 18.25u (15u alfas + 0.25u gap + 3u nav)
    const linhas = [
      // Row 0 (F-row)
      { y: 0.0, teclas: [
        ['Esc', 0, 1], ['F1', 2, 1], ['F2', 3, 1], ['F3', 4, 1], ['F4', 5, 1],
        ['F5', 6.5, 1], ['F6', 7.5, 1], ['F7', 8.5, 1], ['F8', 9.5, 1],
        ['F9', 11, 1], ['F10', 12, 1], ['F11', 13, 1], ['F12', 14, 1],
        ['PRT', 15.25, 1], ['SCR', 16.25, 1], ['PAU', 17.25, 1]
      ]},
      // Row 1 (Números)
      { y: 1.22, teclas: [
        ["'", 0, 1], ['1', 1, 1], ['2', 2, 1], ['3', 3, 1], ['4', 4, 1], ['5', 5, 1],
        ['6', 6, 1], ['7', 7, 1], ['8', 8, 1], ['9', 9, 1], ['0', 10, 1], ['-', 11, 1], ['=', 12, 1], ['←', 13, 2],
        ['INS', 15.25, 1], ['HOM', 16.25, 1], ['PGU', 17.25, 1]
      ]},
      // Row 2 (QWERTY)
      { y: 2.22, teclas: [
        ['Tab', 0, 1.5], ['Q', 1.5, 1], ['W', 2.5, 1], ['E', 3.5, 1], ['R', 4.5, 1], ['T', 5.5, 1],
        ['Y', 6.5, 1], ['U', 7.5, 1], ['I', 8.5, 1], ['O', 9.5, 1], ['P', 10.5, 1], ['´', 11.5, 1], ['[', 12.5, 1], ['↵', 13.5, 1.5],
        ['DEL', 15.25, 1], ['END', 16.25, 1], ['PGD', 17.25, 1]
      ]},
      // Row 3 (ASDF + Ç ABNT2)
      { y: 3.22, teclas: [
        ['Caps', 0, 1.75], ['A', 1.75, 1], ['S', 2.75, 1], ['D', 3.75, 1], ['F', 4.75, 1], ['G', 5.75, 1],
        ['H', 6.75, 1], ['J', 7.75, 1], ['K', 8.75, 1], ['L', 9.75, 1], ['Ç', 10.75, 1], ['~', 11.75, 1], [']', 12.75, 1], ['', 13.75, 1.25]
      ]},
      // Row 4 (ZXCV + barra invertida ABNT2 + seta cima)
      { y: 4.22, teclas: [
        ['Shift', 0, 1.25], ['\\', 1.25, 1], ['Z', 2.25, 1], ['X', 3.25, 1], ['C', 4.25, 1], ['V', 5.25, 1],
        ['B', 6.25, 1], ['N', 7.25, 1], ['M', 8.25, 1], ['<', 9.25, 1], ['>', 10.25, 1], [';', 11.25, 1], ['/', 12.25, 1], ['Shift', 13.25, 1.75],
        ['▲', 16.25, 1]
      ]},
      // Row 5 (Barra de espaço com traço dourado + modificadores + setinhas)
      { y: 5.22, teclas: [
        ['Ctrl', 0, 1.25], ['Win', 1.25, 1.25], ['Alt', 2.5, 1.25], ['━━', 3.75, 6.25],
        ['AltGr', 10.0, 1.25], ['Fn', 11.25, 1.25], ['≣', 12.5, 1.25], ['Ctrl', 13.75, 1.25],
        ['◄', 15.25, 1], ['▼', 16.25, 1], ['►', 17.25, 1]
      ]}
    ];

    // Mapeamento exato das zonas Rainbow horizontais da foto real do teclado (Vermelho -> Amarelo -> Verde -> Azul -> Azul-gelo)
    function corZonaTeclado(nx) {
      if (nx < 0.205) return '#ff2424';      // Esc, 1-2, Tab, Q-W, Caps, A-S, Shift, \, Z-X, Ctrl, Win, Alt
      if (nx < 0.425) return '#ffc21a';      // F1-F4, 3-6, E-T, D-G, C-B e traço da barra de espaço
      if (nx < 0.615) return '#18eb6e';      // F5-F8, 7-9, Y-I, H-K, N-M, <, >, AltGr, Fn
      if (nx < 0.835) return '#4287ff';      // F9-F12, 0-=, Backspace, O-P, L-Ç, Enter, Shift, Ctrl
      return '#5bb4ff';                      // Bloco de navegação e setinhas (azul suave)
    }

    // Atlas 1024x512 do Teclado Real G Plus PRETO com Backlight Rainbow por Zonas (diffuse preto fosco + emissiveMap colorido por zona!)
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 512;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#06070b';
    ctx.fillRect(0, 0, 1024, 512);
    // Faixa lateral preta sólida sem texto
    ctx.fillStyle = '#030407';
    ctx.fillRect(0, 452, 1024, 60);

    const cvGlow = document.createElement('canvas');
    cvGlow.width = 1024; cvGlow.height = 512;
    const ctxGlow = cvGlow.getContext('2d');
    ctxGlow.fillStyle = '#000000';
    ctxGlow.fillRect(0, 0, 1024, 512);

    const totalU = 18.25;
    const totalR = 6.22;
    const padX = 16, padY = 14;
    const areaW = 1024 - padX * 2;
    const areaH = 424;

    const unitX = 3.52 / totalU;
    const unitZ = 1.20 / totalR;
    const originX = -3.52 / 2;
    const originZ = -1.20 / 2;

    const pos = [];
    const uvs = [];
    const swPos = [];

    function pushQuad(arrPos, arrUv, p0, p1, p2, p3, u0, v0, u1, v1) {
      // Tri 1: p0, p1, p2 | Tri 2: p0, p2, p3 (CCW olhando de fora)
      arrPos.push(
        p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2],
        p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]
      );
      if (arrUv) {
        arrUv.push(
          u0, v0, u1, v0, u1, v1,
          u0, v0, u1, v1, u0, v1
        );
      }
    }

    function pushBox(arrPos, cx, cy, cz, sx, sy, sz) {
      const hx = sx / 2, hy = sy / 2, hz = sz / 2;
      const a = [cx - hx, cy + hy, cz + hz], b = [cx + hx, cy + hy, cz + hz];
      const c = [cx + hx, cy + hy, cz - hz], d = [cx - hx, cy + hy, cz - hz];
      const e = [cx - hx, cy - hy, cz + hz], f = [cx + hx, cy - hy, cz + hz];
      const g = [cx + hx, cy - hy, cz - hz], h = [cx - hx, cy - hy, cz - hz];
      pushQuad(arrPos, null, a, b, c, d); // top
      pushQuad(arrPos, null, e, f, b, a); // front (+z)
      pushQuad(arrPos, null, g, h, d, c); // back (-z)
      pushQuad(arrPos, null, f, g, c, b); // right (+x)
      pushQuad(arrPos, null, h, e, a, d); // left (-x)
    }

    linhas.forEach((ln, rIdx) => {
      ln.teclas.forEach(([rotulo, ux, uw]) => {
        // Desenha o topo preto fosco desta tecla + legenda iluminada na cor exata da sua zona Rainbow!
        const px = padX + (ux / totalU) * areaW;
        const py = padY + (ln.y / totalR) * areaH;
        const pw = (uw / totalU) * areaW;
        const ph = (1 / totalR) * areaH;
        const nx = (ux + uw * 0.5) / totalU;
        const corLed = rotulo === '━━' ? '#ffc828' : corZonaTeclado(nx);

        const gCap = ctx.createLinearGradient(px, py, px, py + ph);
        gCap.addColorStop(0, '#0c0e14');
        gCap.addColorStop(0.55, '#06080c');
        gCap.addColorStop(1, '#030407');
        ctx.fillStyle = gCap;
        ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(px + 3, py + 3, pw - 6, ph - 6);

        if (rotulo === '━━') {
          // Traço horizontal central iluminado em amarelo-dourado na barra de espaço (fiel à foto!)
          const barW = pw * 0.24;
          const barH = 5;
          const bx = px + (pw - barW) * 0.5;
          const by = py + (ph - barH) * 0.5;
          ctx.fillStyle = corLed;
          ctx.fillRect(bx, by, barW, barH);
          ctxGlow.save();
          ctxGlow.shadowColor = corLed;
          ctxGlow.shadowBlur = 7;
          ctxGlow.fillStyle = corLed;
          ctxGlow.fillRect(bx, by, barW, barH);
          ctxGlow.restore();
        } else if (rotulo) {
          const fs = rotulo.length > 2 ? Math.min(14, pw * 0.25) : Math.min(20, ph * 0.36);
          const fontStr = `800 ${Math.max(10, Math.round(fs))}px sans-serif`;
          ctx.fillStyle = corLed;
          ctx.font = fontStr;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(rotulo, px + pw / 2, py + ph / 2);

          // Emissive colorido por zona (acende com halo nítido igual ao LED real sob as teclas pretas!)
          ctxGlow.save();
          ctxGlow.shadowColor = corLed;
          ctxGlow.shadowBlur = 5;
          ctxGlow.fillStyle = corLed;
          ctxGlow.font = fontStr;
          ctxGlow.textAlign = 'center';
          ctxGlow.textBaseline = 'middle';
          ctxGlow.fillText(rotulo, px + pw / 2, py + ph / 2);
          ctxGlow.restore();
        }

        // Geometria 3D chanfrada (frustum OEM profile real: base maior, topo afunilado!)
        const gap = 0.024;
        const bw = uw * unitX - gap;
        const bd = unitZ - gap;
        const tw = Math.max(0.06, bw - 0.036);
        const td = Math.max(0.06, bd - 0.036);
        const hCap = 0.090 + (rIdx === 0 ? 0.012 : (rIdx === 5 ? -0.004 : 0));
        const cx = originX + (ux + uw / 2) * unitX;
        const cz = originZ + (ln.y + 0.5) * unitZ;
        const y0 = 0.034; // base flutuante elevada (deixa o LED Rainbow vazar forte entre as teclas!)
        const y1 = y0 + hCap;

        const bFL = [cx - bw / 2, y0, cz + bd / 2];
        const bFR = [cx + bw / 2, y0, cz + bd / 2];
        const bBR = [cx + bw / 2, y0, cz - bd / 2];
        const bBL = [cx - bw / 2, y0, cz - bd / 2];

        const tFL = [cx - tw / 2, y1, cz + td / 2];
        const tFR = [cx + tw / 2, y1, cz + td / 2];
        const tBR = [cx + tw / 2, y1, cz - td / 2];
        const tBL = [cx - tw / 2, y1, cz - td / 2];

        // UVs exatos do topo (Canvas Y=0 -> UV V=1)
        const u0 = (px + 4) / 1024;
        const u1 = (px + pw - 4) / 1024;
        const vTop = 1 - (py + 4) / 512;
        const vBot = 1 - (py + ph - 4) / 512;
        // UV preto sólido nas laterais (faixa inferior do atlas)
        const su0 = 0.05, su1 = 0.12, sv0 = 0.02, sv1 = 0.08;

        // Face superior (legendas ABNT2 coloridas por zona!)
        pushQuad(pos, uvs, tFL, tFR, tBR, tBL, u0, vBot, u1, vTop);
        // 4 faces laterais chanfradas pretas
        pushQuad(pos, uvs, bFL, bFR, tFR, tFL, su0, sv0, su1, sv1); // frente
        pushQuad(pos, uvs, bBR, bBL, tBL, tBR, su0, sv0, su1, sv1); // trás
        pushQuad(pos, uvs, bFR, bBR, tBR, tFR, su0, sv0, su1, sv1); // direita
        pushQuad(pos, uvs, bBL, bFL, tFL, tBL, su0, sv0, su1, sv1); // esquerda

        // Haste translúcida/preta sob a keycap flutuante
        pushBox(swPos, cx, 0.017, cz, 0.064, 0.034, 0.064);
      });
    });

    const keycapGeo = new THREE.BufferGeometry();
    keycapGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    keycapGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    keycapGeo.computeVertexNormals();

    const switchGeo = new THREE.BufferGeometry();
    switchGeo.setAttribute('position', new THREE.Float32BufferAttribute(swPos, 3));
    switchGeo.computeVertexNormals();

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;

    const texGlow = new THREE.CanvasTexture(cvGlow);
    texGlow.encoding = THREE.sRGBEncoding;
    texGlow.anisotropy = 8;

    // Textura da placa difusora Rainbow sob as teclas flutuantes (Vermelho -> Amarelo -> Verde -> Azul -> Azul-suave)
    const cvPlate = document.createElement('canvas');
    cvPlate.width = 512; cvPlate.height = 128;
    const ctxP = cvPlate.getContext('2d');
    const gPlate = ctxP.createLinearGradient(0, 0, 512, 0);
    gPlate.addColorStop(0.00, '#ff1818');
    gPlate.addColorStop(0.18, '#ff2614');
    gPlate.addColorStop(0.28, '#ffa800');
    gPlate.addColorStop(0.41, '#ffd418');
    gPlate.addColorStop(0.54, '#14ea5e');
    gPlate.addColorStop(0.64, '#08d6c4');
    gPlate.addColorStop(0.76, '#266eff');
    gPlate.addColorStop(0.88, '#3b82f6');
    gPlate.addColorStop(1.00, '#1e4ea8');
    ctxP.fillStyle = gPlate;
    ctxP.fillRect(0, 0, 512, 128);
    // Suave vinheta escura nas bordas para o brilho concentrar sob as teclas
    const gVig = ctxP.createLinearGradient(0, 0, 0, 128);
    gVig.addColorStop(0, 'rgba(0,0,0,0.45)');
    gVig.addColorStop(0.15, 'rgba(0,0,0,0)');
    gVig.addColorStop(0.85, 'rgba(0,0,0,0)');
    gVig.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctxP.fillStyle = gVig;
    ctxP.fillRect(0, 0, 512, 128);
    // Máscara preta fosca nas áreas vazias do deck (entre Esc/F1 e acima das setas, igual à foto real!)
    ctxP.fillStyle = '#030406';
    ctxP.fillRect(28, 0, 27, 24);      // vão entre Esc e F1
    ctxP.fillRect(167, 0, 14, 24);     // vão entre F4 e F5
    ctxP.fillRect(293, 0, 14, 24);     // vão entre F8 e F9
    ctxP.fillRect(422, 64, 90, 23);    // área preta fosca acima das setas
    ctxP.fillRect(422, 85, 32, 22);    // lado esquerdo da seta cima
    ctxP.fillRect(484, 85, 28, 22);    // lado direito da seta cima
    const texPlate = new THREE.CanvasTexture(cvPlate);
    texPlate.encoding = THREE.sRGBEncoding;

    // Textura das 2 faixas laterais chanfradas luminosas (frente azul -> quina verde -> lateral amarelo -> trás laranja, saturadas para não estourar no Bloom!)
    const cvSide = document.createElement('canvas');
    cvSide.width = 256; cvSide.height = 32;
    const ctxS = cvSide.getContext('2d');
    const gSide = ctxS.createLinearGradient(0, 0, 256, 0);
    gSide.addColorStop(0.00, '#005eff');
    gSide.addColorStop(0.22, '#00b4ff');
    gSide.addColorStop(0.42, '#00e64d');
    gSide.addColorStop(0.65, '#ffe000');
    gSide.addColorStop(0.84, '#ff8800');
    gSide.addColorStop(1.00, '#ff2a00');
    ctxS.fillStyle = gSide;
    ctxS.fillRect(0, 0, 256, 32);
    const texSideRgb = new THREE.CanvasTexture(cvSide);
    texSideRgb.encoding = THREE.sRGBEncoding;

    // Textura do emblema central azul neon "G Plus" no apoio de pulso integrado (alto contraste, legível mesmo com Bloom!)
    const cvLogo = document.createElement('canvas');
    cvLogo.width = 512; cvLogo.height = 160;
    const ctxL = cvLogo.getContext('2d');
    const gLogoBg = ctxL.createRadialGradient(256, 84, 14, 256, 84, 245);
    gLogoBg.addColorStop(0.0, '#0ea5ff');
    gLogoBg.addColorStop(0.50, '#005ce6');
    gLogoBg.addColorStop(0.88, '#00309e');
    gLogoBg.addColorStop(1.0, '#001a66');
    ctxL.fillStyle = gLogoBg;
    ctxL.fillRect(0, 0, 512, 160);
    // Borda acrílica luminosa azul-ciano
    ctxL.strokeStyle = '#38bdf8';
    ctxL.lineWidth = 7;
    ctxL.strokeRect(8, 8, 496, 144);
    // Logotipo "G Plus" em alto contraste (sombra azul escura + frente branca-gelo super nítida!)
    ctxL.save();
    ctxL.font = 'italic 900 84px sans-serif';
    ctxL.textAlign = 'center';
    ctxL.textBaseline = 'middle';
    ctxL.lineWidth = 10;
    ctxL.strokeStyle = '#001f6b';
    ctxL.strokeText('G Plus', 256, 84);
    ctxL.fillStyle = '#d8f3ff';
    ctxL.fillText('G Plus', 256, 84);
    // Cortes estilizados no "G"
    ctxL.fillStyle = '#002c8f';
    ctxL.fillRect(102, 72, 46, 7);
    ctxL.fillRect(108, 86, 40, 7);
    ctxL.restore();
    const texLogoGPlus = new THREE.CanvasTexture(cvLogo);
    texLogoGPlus.encoding = THREE.sRGBEncoding;
    texLogoGPlus.anisotropy = 8;

    return { keycapGeo, switchGeo, tex, texGlow, texPlate, texSideRgb, texLogoGPlus };
  }

  // Malha paramétrica esculpida do Mouse Sem Fio Ergonômico Preto (com divisão real L/R e arco anatômico!)
  function criarGeoMouseShell() {
    const segU = 22; // esquerda -> direita
    const segV = 28; // frente (-Z) -> traseira (+Z)
    const positions = [];
    const indices = [];

    function perfil(u, v) {
      // u in [-1, 1] (esquerda para direita), v in [-1, 1] (frente para palma)
      const z = v * 0.62;
      // Largura assimétrica ergonômica (mais fino na ponta frontal, encaixe de polegar na esquerda, palma cheia atrás)
      const wEnv = 0.25 + 0.14 * Math.sin((v + 1) * 0.5 * Math.PI) + 0.045 * Math.exp(-Math.pow((v - 0.35) / 0.45, 2));
      const thumbScoop = (u < 0) ? -0.025 * Math.exp(-Math.pow((v + 0.05) / 0.35, 2)) * Math.abs(u) : 0;
      const x = u * wEnv + thumbScoop;

      // Altura longitudinal: baixa nas pontas dos cliques (-1), pico anatômico no dorso (+0.18), curva suave atrás (+1)
      const t = (v + 1) * 0.5; // 0 frente -> 1 trás
      const spine = Math.pow(Math.sin(t * Math.PI), 0.72) * (0.29 + 0.095 * Math.exp(-Math.pow((t - 0.58) / 0.28, 2)));
      // Arredondamento transversal + sulco central nítido separando botões Esquerdo e Direito na frente (t < 0.46)
      const arch = Math.pow(Math.max(0, 1 - u * u), 0.58);
      const clickConcave = (t < 0.44) ? (-0.016 * Math.exp(-Math.pow((Math.abs(u) - 0.46) / 0.24, 2)) * (1 - t / 0.44)) : 0;
      const splitGroove = (t < 0.46) ? (-0.036 * Math.exp(-Math.pow(u / 0.075, 2)) * (1 - t / 0.46)) : 0;
      const y = 0.035 + Math.max(0, spine * arch + clickConcave + splitGroove);
      return [x, y, z];
    }

    for (let iv = 0; iv <= segV; iv++) {
      const v = -1 + (2 * iv) / segV;
      for (let iu = 0; iu <= segU; iu++) {
        const u = -1 + (2 * iu) / segU;
        const p = perfil(u, v);
        positions.push(p[0], p[1], p[2]);
      }
    }
    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        // CCW olhando de cima (+Y): (a, c, b) e (b, c, d)
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // Monitor Esquerdo: Wallpaper pôr-do-sol vermelho estilo Red Dead (fiel ao vídeo 00:11)
  function criarTexMonitorEsquerdo() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 288;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 288);
    g.addColorStop(0, '#991b1b');
    g.addColorStop(0.45, '#dc2626');
    g.addColorStop(0.72, '#ea580c');
    g.addColorStop(1, '#1c0a0a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 288);

    // Sol baixo alaranjado
    const sol = ctx.createRadialGradient(295, 155, 8, 295, 155, 92);
    sol.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
    sol.addColorStop(0.45, 'rgba(251, 146, 60, 0.5)');
    sol.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = sol;
    ctx.fillRect(160, 40, 260, 210);

    // Silhueta montanhas + horizonte + personagem central
    ctx.fillStyle = '#0c0505';
    ctx.beginPath();
    ctx.moveTo(0, 288); ctx.lineTo(0, 195); ctx.lineTo(95, 178); ctx.lineTo(185, 202);
    ctx.lineTo(295, 188); ctx.lineTo(410, 175); ctx.lineTo(512, 194); ctx.lineTo(512, 288);
    ctx.closePath(); ctx.fill();

    // Silhueta central (chapéu + ombros)
    ctx.fillStyle = '#090303';
    ctx.beginPath(); ctx.arc(285, 144, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(263, 134, 44, 5); // aba do chapéu
    ctx.fillRect(266, 156, 38, 54);

    // Ícones de desktop à esquerda (fiel ao vídeo)
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 3; c++) {
        if (r === 4 && c > 0) continue;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.fillRect(18 + c * 28, 16 + r * 30, 14, 14);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.fillRect(16 + c * 28, 33 + r * 30, 18, 3);
      }
    }

    // Barra de tarefas Windows escura
    ctx.fillStyle = 'rgba(9, 13, 24, 0.9)';
    ctx.fillRect(0, 266, 512, 22);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(210, 272, 10, 10);
    ctx.fillStyle = '#f8fafc';
    for (let i = 0; i < 6; i++) ctx.fillRect(228 + i * 16, 273, 9, 9);

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Monitor Direito: Editor de código / IDE escuro (fiel ao vídeo 00:10)
  function criarTexMonitorDireito() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 288;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, 512, 288);

    // Topbar + sidebar IDE
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, 512, 22);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 22, 92, 244);

    // Arquivos na sidebar
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = i === 2 ? 'rgba(56,189,248,0.22)' : 'transparent';
      ctx.fillRect(4, 30 + i * 20, 84, 16);
      ctx.fillStyle = i === 2 ? '#38bdf8' : '#64748b';
      ctx.fillRect(14, 36 + i * 20, 42 + ((i * 19) % 28), 5);
    }

    // Linhas de código com syntax highlight
    const cores = ['#38bdf8', '#34d399', '#a78bfa', '#fbbf24', '#f472b6', '#cbd5e1'];
    for (let l = 0; l < 13; l++) {
      const y = 38 + l * 13;
      const indent = (l % 4) * 14;
      let x = 112 + indent;
      for (let t = 0; t < 4; t++) {
        const w = 22 + ((l * 17 + t * 29) % 58);
        if (x + w > 490) break;
        ctx.fillStyle = cores[(l + t) % cores.length];
        ctx.fillRect(x, y, w, 5);
        x += w + 8;
      }
    }

    // Terminal inferior
    ctx.fillStyle = '#060911';
    ctx.fillRect(92, 212, 420, 54);
    ctx.strokeStyle = '#1e293b';
    ctx.beginPath(); ctx.moveTo(92, 212); ctx.lineTo(512, 212); ctx.stroke();
    ctx.fillStyle = '#10b981';
    ctx.font = '700 11px monospace';
    ctx.fillText('> GerenciadorPC 3D Online [OK]', 104, 232);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('> Watchdog ADB · Telegram · MQTT Conectados', 104, 250);

    // Barra Windows
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 266, 512, 22);

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Textura do Monitor Central (Dashboard Gerenciador PC atualizado ao vivo!)
  function criarMonitorCentralLive() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 288;
    const ctx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;

    function redesenhar(saude) {
      const cpu = saude && saude.cpu && saude.cpu.uso != null ? Math.round(saude.cpu.uso) : 26;
      const temp = saude && saude.cpu && saude.cpu.temp != null ? Math.round(saude.cpu.temp) : 45;
      const ram = saude && saude.ram && saude.ram.pct != null ? Math.round(saude.ram.pct) : 62;
      const gpu = saude && saude.gpu && saude.gpu[0] && saude.gpu[0].uso != null ? Math.round(saude.gpu[0].uso) : 22;
      const down = saude && saude.rede ? formatarVel(saude.rede.down) : '120 KB/s';
      const up = saude && saude.rede ? formatarVel(saude.rede.up) : '42 KB/s';

      const bg = ctx.createLinearGradient(0, 0, 512, 288);
      bg.addColorStop(0, '#071024');
      bg.addColorStop(1, '#0c1836');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 512, 288);

      // Cabeçalho
      ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
      ctx.fillRect(14, 12, 484, 32);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(14, 12, 484, 32);
      ctx.fillStyle = '#34d399';
      ctx.beginPath(); ctx.arc(30, 28, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 15px sans-serif';
      ctx.fillText('GERENCIADOR PC · DESKTOP-E2DCCJ0', 44, 33);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 13px monospace';
      ctx.textAlign = 'right';
      ctx.fillText('3D AO VIVO · ' + temp + '°C', 486, 33);
      ctx.textAlign = 'left';

      // 3 cards de métricas (CPU, RAM, GPU)
      const card = (x, titulo, val, cor, pct) => {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(x, 58, 152, 92);
        ctx.strokeStyle = cor;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x, 58, 152, 92);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 12px sans-serif';
        ctx.fillText(titulo, x + 12, 78);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '800 30px sans-serif';
        ctx.fillText(val, x + 12, 116);
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fillRect(x + 12, 130, 128, 8);
        ctx.fillStyle = cor;
        ctx.fillRect(x + 12, 130, Math.max(6, Math.min(128, (pct / 100) * 128)), 8);
      };
      card(14, 'CPU i5-10400', cpu + '%', '#38bdf8', cpu);
      card(180, 'RAM 16GB DDR4', ram + '%', '#10b981', ram);
      card(346, 'GPU RX 550', gpu + '%', '#f43f5e', gpu);

      // Área inferior: mini preview 3D + telemetria de rede
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
      ctx.fillRect(14, 164, 484, 92);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.strokeRect(14, 164, 484, 92);

      // Mini gráfico onda
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 20; i++) {
        const px = 28 + i * 14;
        const py = 232 - Math.sin(i * 0.6 + cpu * 0.1) * 14 - (cpu * 0.35);
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 12px monospace';
      ctx.fillText('REDE GIGABIT GbE', 330, 188);
      ctx.fillStyle = '#34d399';
      ctx.font = '700 14px monospace';
      ctx.fillText('↓ ' + down, 330, 214);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText('↑ ' + up, 330, 238);

      // Barra inferior Windows
      ctx.fillStyle = '#050914';
      ctx.fillRect(0, 266, 512, 22);
      tex.needsUpdate = true;
    }

    redesenhar(null);
    return { tex, redesenhar };
  }

  // Textura da Telinha LCD do Water Cooler AIO (3 modos: live | sabre | foto)
  function criarTelaLcdAio() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;

    let imgCustom = null;
    const salvoImg = lerLS('gpc_hw3d_lcd_img', '');
    if (salvoImg && salvoImg.startsWith('data:image/')) {
      const im = new Image();
      im.onload = () => { imgCustom = im; };
      im.src = salvoImg;
    }

    function setImagemCustom(dataUrl) {
      return new Promise(resolve => {
        const im = new Image();
        im.onload = () => {
          imgCustom = im;
          salvarLS('gpc_hw3d_lcd_img', dataUrl);
          resolve(true);
        };
        im.onerror = () => resolve(false);
        im.src = dataUrl;
      });
    }

    function desenhar(modo, saude, tSec) {
      ctx.fillStyle = '#050811';
      ctx.fillRect(0, 0, 256, 256);

      if (modo === 'foto' && imgCustom) {
        // Desenha foto enviada centralizada (cover)
        const ir = imgCustom.width / Math.max(1, imgCustom.height);
        let dw = 256, dh = 256, dx = 0, dy = 0;
        if (ir > 1) { dw = 256 * ir; dx = -(dw - 256) / 2; }
        else { dh = 256 / ir; dy = -(dh - 256) / 2; }
        ctx.drawImage(imgCustom, dx, dy, dw, dh);
        // Overlay discreto de temperatura no rodapé
        const temp = saude && saude.cpu && saude.cpu.temp != null ? Math.round(saude.cpu.temp) + '°C' : '';
        if (temp) {
          ctx.fillStyle = 'rgba(0,0,0,0.58)';
          ctx.fillRect(0, 212, 256, 44);
          ctx.fillStyle = '#38bdf8';
          ctx.font = '800 24px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('CPU ' + temp, 128, 242);
        }
      } else if (modo === 'sabre') {
        // Homenagem ao vídeo do usuário: cena escura dramática com sabre de luz vermelho pulsante!
        const bg = ctx.createRadialGradient(105, 130, 12, 128, 128, 160);
        bg.addColorStop(0, 'rgba(220, 38, 38, 0.55)');
        bg.addColorStop(0.55, 'rgba(69, 10, 10, 0.65)');
        bg.addColorStop(1, '#070407');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 256, 256);

        // Silhueta escura encapuzada à direita
        ctx.fillStyle = '#0b070c';
        ctx.beginPath(); ctx.arc(154, 100, 34, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(96, 256); ctx.lineTo(120, 130); ctx.lineTo(192, 130); ctx.lineTo(222, 256); ctx.closePath(); ctx.fill();
        // Detalhe iluminado de reflexo vermelho no rosto/capa
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.65)';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(146, 100, 30, 2.2, 4.1); ctx.stroke();

        // Sabre de luz vermelho (feixe + cruz lateral pulsante)
        const pulso = 0.85 + Math.sin(tSec * 7) * 0.15;
        ctx.save();
        ctx.translate(92, 155);
        ctx.rotate(-0.14);
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = 24 * pulso;
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(-7, -140, 14, 195);
        ctx.fillRect(-30, 38, 60, 8);
        ctx.fillStyle = '#fee2e2';
        ctx.fillRect(-3, -138, 6, 190);
        ctx.fillRect(-24, 40, 48, 4);
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(-7, 46, 14, 48);
        ctx.restore();

        // Temperatura discreta no topo
        const temp = saude && saude.cpu && saude.cpu.temp != null ? Math.round(saude.cpu.temp) + '°C' : 'AIO LCD';
        ctx.fillStyle = 'rgba(254, 202, 202, 0.88)';
        ctx.font = '800 18px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(temp, 242, 28);
      } else {
        // Modo Telemetria Ao Vivo (AIO premium)
        const cpu = saude && saude.cpu && saude.cpu.uso != null ? Math.round(saude.cpu.uso) : 28;
        const temp = saude && saude.cpu && saude.cpu.temp != null ? Math.round(saude.cpu.temp) : 44;
        const cor = temp >= 72 ? '#f43f5e' : (temp >= 58 ? '#f59e0b' : '#38bdf8');

        // Anel externo de fundo
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
        ctx.lineWidth = 14;
        ctx.beginPath(); ctx.arc(128, 128, 96, 0, Math.PI * 2); ctx.stroke();

        // Arco animado proporcional à temperatura/uso
        const startA = -Math.PI / 2;
        const prog = Math.max(0.15, Math.min(1, temp / 95));
        ctx.strokeStyle = cor;
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(128, 128, 96, startA, startA + Math.PI * 2 * prog); ctx.stroke();

        // Ponto orbital sutil
        const orbA = tSec * 1.4;
        ctx.fillStyle = '#10b981';
        ctx.beginPath(); ctx.arc(128 + Math.cos(orbA) * 112, 128 + Math.sin(orbA) * 112, 4.5, 0, Math.PI * 2); ctx.fill();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#94a3b8';
        ctx.font = '800 19px sans-serif';
        ctx.fillText('CPU TEMP', 128, 76);

        ctx.fillStyle = '#f8fafc';
        ctx.font = '900 62px sans-serif';
        ctx.fillText(temp + '°', 132, 144);

        ctx.fillStyle = '#34d399';
        ctx.font = '800 22px monospace';
        ctx.fillText('USO ' + cpu + '%', 128, 182);

        ctx.fillStyle = '#64748b';
        ctx.font = '700 14px monospace';
        ctx.fillText('i5-10400 · AIO', 128, 206);
      }

      // Moldura fina da telinha LCD
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 252, 252);
      tex.needsUpdate = true;
    }

    desenhar('live', null, 0);
    return { tex, desenhar, setImagemCustom, temFoto: () => !!imgCustom };
  }

  // Textura de Anel ARGB Rainbow Infinity-Mirror (idêntico às 4 fans do vídeo!)
  function criarTexFanInfinity() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    const cx = 128, cy = 128;
    const segs = 90;
    const aneis = [
      { rIn: 96, rOut: 122, alpha: 0.95 },
      { rIn: 78, rOut: 90,  alpha: 0.72 },
      { rIn: 62, rOut: 72,  alpha: 0.48 }
    ];
    aneis.forEach((an, idx) => {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1.2) / segs) * Math.PI * 2;
        const hue = ((i / segs) * 360 + idx * 25) % 360;
        ctx.beginPath();
        ctx.arc(cx, cy, an.rOut, a0, a1);
        ctx.arc(cx, cy, an.rIn, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = `hsla(${hue}, 95%, 56%, ${an.alpha})`;
        ctx.fill();
      }
    });

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Textura HD do PCB exposto superior da GPU AMD Radeon RX 550 (preto carbono real + SMDs + X-bracket + código de barras)
  function criarTexGpuBackPcb() {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 512;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#090c11';
    ctx.fillRect(0, 0, 1024, 512);

    // Trilhas PCB finas em cobre escuro
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 36; i++) {
      const y = 24 + i * 13;
      ctx.beginPath();
      ctx.moveTo(30, y);
      ctx.lineTo(260 + (i % 7) * 55, y);
      ctx.lineTo(310 + (i % 7) * 55, y + (i % 2 === 0 ? 18 : -18));
      ctx.stroke();
    }
    // Pontos SMD, resistores e vias douradas/prata
    for (let i = 0; i < 320; i++) {
      ctx.fillStyle = (i % 5 === 0) ? 'rgba(234, 179, 8, 0.45)' : 'rgba(203, 213, 225, 0.34)';
      ctx.fillRect(34 + ((i * 89) % 950), 26 + ((i * 53) % 460), (i % 3 === 0) ? 7 : 4, 3);
    }
    // Região de capacitores MLCC atrás do núcleo Polaris 12 (RX 550) + X-bracket metálico centralizado
    ctx.fillStyle = '#0f131b';
    ctx.fillRect(412, 156, 200, 200);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 5;
    ctx.strokeRect(412, 156, 200, 200);
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 6; c++) {
        ctx.fillStyle = '#ca8a04';
        ctx.fillRect(446 + c * 22, 194 + r * 22, 10, 6);
      }
    }
    [[420, 164], [604, 164], [420, 348], [604, 348]].forEach(([sx, sy]) => {
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath(); ctx.arc(sx, sy, 12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(sx - 6, sy); ctx.lineTo(sx + 6, sy); ctx.moveTo(sx, sy - 6); ctx.lineTo(sx, sy + 6); ctx.stroke();
    });
    // Etiqueta branca de código de barras de fábrica
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(108, 336, 224, 88);
    ctx.fillStyle = '#0f172a';
    for (let b = 0; b < 30; b++) {
      ctx.fillRect(122 + b * 6.4, 348, (b % 3 === 0) ? 4 : 2, 46);
    }
    ctx.font = '800 16px monospace';
    ctx.fillText('RX550-4G-GDDR5-128B', 122, 414);

    // Serigrafia discreta AMD Radeon na borda da PCB
    ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.font = '800 18px sans-serif';
    ctx.fillText('RADEON™ RX 550 · 4GB GDDR5', 650, 74);

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    return tex;
  }

  // Textura lateral da carenagem da GPU (voltada para o vidro do aquário)
  function criarTexGpuLateral() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#0a0d13';
    ctx.fillRect(0, 0, 512, 128);
    // Friso vermelho Radeon esportivo
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(18, 96, 476, 8);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 34px sans-serif';
    ctx.fillText('RADEON', 28, 66);
    ctx.fillStyle = '#ef4444';
    ctx.font = '900 34px sans-serif';
    ctx.fillText('RX 550', 194, 66);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 18px monospace';
    ctx.fillText('4GB GDDR5', 368, 64);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    return tex;
  }

  // Textura HD da Memória HyperX Predator DDR4 Preto (orientação vertical fiel para o dissipador montado em pé!)
  function criarTexPredatorRam() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 512;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 256, 512);
    g.addColorStop(0, '#0a0d12');
    g.addColorStop(0.5, '#141923');
    g.addColorStop(1, '#080a0f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 512);
    // Ranhuras angulares usinadas em alumínio preto fosco
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(42, 24); ctx.lineTo(42, 140); ctx.lineTo(86, 178);
    ctx.lineTo(86, 334); ctx.lineTo(42, 372); ctx.lineTo(42, 488);
    ctx.stroke();
    // Texto vertical nítido HYPERX PREDATOR no corpo lateral
    ctx.save();
    ctx.translate(152, 256);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'italic 900 40px sans-serif';
    ctx.fillText('HYPERX', -95, 6);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '800 32px sans-serif';
    ctx.fillText('PREDATOR', 92, 6);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 15px monospace';
    ctx.fillText('DDR4 · 2400MHz · CL12', 0, 34);
    ctx.restore();
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    return tex;
  }

  // Textura HD do SSD M.2 NVMe Patriot P300 256GB (P300P256GM28)
  function criarTexPatriotP300() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 140;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#101319';
    ctx.fillRect(0, 0, 512, 140);
    // Faixa diagonal vermelha característica da Patriot P300
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(148, 0); ctx.lineTo(112, 140); ctx.lineTo(0, 140); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 26px sans-serif';
    ctx.fillText('PATRIOT', 12, 66);
    ctx.font = '800 18px monospace';
    ctx.fillText('P300', 22, 98);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 30px sans-serif';
    ctx.fillText('256GB NVMe', 162, 64);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px monospace';
    ctx.fillText('M.2 2280 · PCIe Gen3 x4', 162, 96);
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 136);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    return tex;
  }

  // Textura HD PCB da Placa-Mãe Gigabyte H510M K V2 vertical
  function criarTexPlacaMaeVertical(hw) {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 1024;
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 1024, 1024);
    g.addColorStop(0, '#090d16');
    g.addColorStop(0.5, '#0d1320');
    g.addColorStop(1, '#070a11');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 1024);

    // Barramentos e trilhas PCB finas
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 28; i++) {
      ctx.beginPath();
      ctx.moveTo(64 + i * 34, 48);
      ctx.lineTo(64 + i * 34, 976);
      ctx.stroke();
    }
    // Malha diagonal de serigrafia técnica Ultra Durable
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.10)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo(540 + i * 32, 740);
      ctx.lineTo(680 + i * 32, 960);
      ctx.stroke();
    }
    // Linha dourada de isolamento de áudio Gigabyte
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.65)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(64, 520); ctx.lineTo(116, 574); ctx.lineTo(116, 976); ctx.stroke();

    // Furos de montagem metálicos (standoffs)
    [[48, 48], [512, 48], [976, 48], [48, 512], [976, 512], [48, 976], [512, 976], [976, 976]].forEach(([mx, my]) => {
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath(); ctx.arc(mx, my, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1e293b';
      ctx.beginPath(); ctx.arc(mx, my, 7, 0, Math.PI * 2); ctx.fill();
    });

    const modelo = (hw && hw.placa_mae && hw.placa_mae.modelo) || 'H510M K V2';
    ctx.fillStyle = 'rgba(241, 245, 249, 0.90)';
    ctx.font = '900 38px sans-serif';
    ctx.fillText('GIGABYTE  ' + modelo, 230, 92);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.font = '700 22px monospace';
    ctx.fillText('ULTRA DURABLE · LGA1200 · PCIe 3.0 · NVMe M.2', 230, 128);

    ctx.strokeStyle = 'rgba(71, 85, 105, 0.45)';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 1012, 1012);

    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    return tex;
  }

  // Textura de malha hexagonal preta para topo e traseira do gabinete
  function criarTexMalhaHex() {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#0e1118';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#020409';
    const step = 16;
    for (let y = 0; y < 256; y += step) {
      for (let x = 0; x < 256; x += step) {
        const ox = ((y / step) % 2) * (step / 2);
        ctx.beginPath();
        ctx.arc(x + ox, y, 5.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function criarLabelTex(titulo, subtitulo, bg, corT, corS, borda) {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 128);
    if (borda) {
      ctx.strokeStyle = borda;
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 248, 120);
    }
    ctx.fillStyle = corT;
    ctx.font = '800 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(titulo, 128, subtitulo ? 48 : 64);
    if (subtitulo) {
      ctx.fillStyle = corS || '#cbd5e1';
      ctx.font = '700 17px sans-serif';
      ctx.fillText(subtitulo, 128, 86);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // Cria cabo preto 3D curvado saindo de uma porta traseira (TubeGeometry)
  function criarCaboCurvado(pontos, raio, mat) {
    const curve = new THREE.CatmullRomCurve3(pontos.map(p => new THREE.Vector3(p[0], p[1], p[2])));
    return new THREE.Mesh(new THREE.TubeGeometry(curve, 20, raio, 8, false), mat);
  }

  // =========================================================================
  // CRIAÇÃO DA INSTÂNCIA 3D COMPLETA
  // =========================================================================
  function criarInstancia(containerId, hwInicial, saudeInicial, abaInicial) {
    const hw = hwInicial || (window.Hardware2D && window.Hardware2D.DADOS_PADRAO) || {};
    let saude = saudeInicial || null;
    let aba = ['setup', 'gabinete', 'placa_mae', 'painel_traseiro'].includes(abaInicial) ? abaInicial : 'setup';
    let modoRgb = lerLS('gpc_hw3d_rgb', 'rainbow');
    if (!MODOS_RGB.some(m => m.id === modoRgb)) modoRgb = 'rainbow';
    let modoLcd = lerLS('gpc_hw3d_lcd_modo', 'live');
    if (!['live', 'sabre', 'foto'].includes(modoLcd)) modoLcd = 'live';
    let vidroVisivel = aba !== 'placa_mae';
    let telasReaisAtivo = lerLS('gpc_hw3d_telas_reais', '1') !== '0';
    let bloomAtivo = lerLS('gpc_hw3d_bloom', '1') !== '0';
    const ORDENS_MONITORES = [
      { id: 0, rotulo: '3·1·2', mapa: { esq: 3, centro: 1, dir: 2 } },
      { id: 1, rotulo: '3·2·1', mapa: { esq: 3, centro: 2, dir: 1 } },
      { id: 2, rotulo: '1·2·3', mapa: { esq: 1, centro: 2, dir: 3 } },
      { id: 3, rotulo: '2·1·3', mapa: { esq: 2, centro: 1, dir: 3 } }
    ];
    let ordemMonIdx = parseInt(lerLS('gpc_hw3d_mon_ordem', '0'), 10);
    if (isNaN(ordemMonIdx) || ordemMonIdx < 0 || ordemMonIdx >= ORDENS_MONITORES.length) ordemMonIdx = 0;
    const ehMobile = (window.innerWidth || 1024) < 900 || /iPhone|iPad|Android/i.test(navigator.userAgent || '');

    // Container raiz preservado entre re-renders do app.js (Zero Flicker)
    const el = document.createElement('div');
    el.className = 'hw3d-stage';
    el.dataset.hw3dId = containerId;
    el.innerHTML = `
      <canvas class="hw3d-canvas" aria-label="Gêmeo Digital 3D do Setup e Gabinete Aquário"></canvas>
      <div class="hw3d-topbar">
        <span class="hw3d-badge-live"><i class="hw3d-dot"></i> GÊMEO 3D AO VIVO</span>
        <div class="hw3d-topbar-acoes">
          <button type="button" class="hw3d-chip-btn hw3d-btn-telas ${telasReaisAtivo ? 'ativo' : ''}" title="Espelhar imagem atual dos 3 monitores no 3D">📺 Telas: ${telasReaisAtivo ? 'ON' : 'OFF'}</button>
          <button type="button" class="hw3d-chip-btn hw3d-btn-ordem" title="Alternar qual monitor aparece na Esquerda, Centro e Direita">⇄ ${ORDENS_MONITORES[ordemMonIdx].rotulo}</button>
          <button type="button" class="hw3d-chip-btn hw3d-btn-bloom ${bloomAtivo ? 'ativo' : ''}" title="Ativar ou desativar efeito de brilho cinematográfico (UnrealBloom)">✨ Glow: ${bloomAtivo ? 'ON' : 'OFF'}</button>
          <button type="button" class="hw3d-chip-btn hw3d-btn-vidro" title="Tirar ou colocar as tampas de vidro temperado">🪟 Vidro: ON</button>
          <button type="button" class="hw3d-chip-btn hw3d-btn-rgb" title="Alternar efeito ARGB das ventoinhas e mouse">🌈 Rainbow</button>
          ${ehMobile ? `<button type="button" class="hw3d-chip-btn hw3d-btn-scroll" title="Liberar giro 3D vertical ou manter rolagem da página fácil no celular">↕️ Rolar Livre</button>` : ''}
          <button type="button" class="hw3d-btn-reset" hidden title="Voltar à câmera padrão desta vista">↺ Resetar Câmera</button>
        </div>
      </div>
      <div class="hw3d-dica-gesto">Arraste para girar 360° · Scroll/Pinça para zoom · Clique em qualquer peça ou monitor</div>
      <input type="file" class="hw3d-lcd-file" accept="image/*" hidden>
      <div class="hw3d-hud-inspetor" hidden>
        <div class="hw3d-hud-cab">
          <div>
            <span class="hw3d-hud-cat"></span>
            <h4 class="hw3d-hud-titulo"></h4>
          </div>
          <button type="button" class="hw3d-hud-fechar" aria-label="Fechar inspeção">✕</button>
        </div>
        <div class="hw3d-hud-status"></div>
        <p class="hw3d-hud-desc"></p>
        <div class="hw3d-hud-live"></div>
        <div class="hw3d-hud-extra"></div>
        <div class="hw3d-hud-specs"></div>
      </div>
    `;

    const canvas = el.querySelector('.hw3d-canvas');
    const btnTelas = el.querySelector('.hw3d-btn-telas');
    const btnOrdem = el.querySelector('.hw3d-btn-ordem');
    const btnBloom = el.querySelector('.hw3d-btn-bloom');
    const btnVidro = el.querySelector('.hw3d-btn-vidro');
    const btnRgb = el.querySelector('.hw3d-btn-rgb');
    const btnScroll = el.querySelector('.hw3d-btn-scroll');
    const btnReset = el.querySelector('.hw3d-btn-reset');
    let trava3dMobile = false;
    if (ehMobile) canvas.style.touchAction = 'pan-y';
    if (btnScroll) {
      btnScroll.addEventListener('click', () => {
        trava3dMobile = !trava3dMobile;
        canvas.style.touchAction = trava3dMobile ? 'none' : 'pan-y';
        btnScroll.classList.toggle('ativo', trava3dMobile);
        btnScroll.textContent = trava3dMobile ? '🖐️ 3D Livre' : '↕️ Rolar Livre';
      });
    }
    const dicaGesto = el.querySelector('.hw3d-dica-gesto');
    const inputLcdFile = el.querySelector('.hw3d-lcd-file');
    const hud = el.querySelector('.hw3d-hud-inspetor');
    const hudCat = el.querySelector('.hw3d-hud-cat');
    const hudTitulo = el.querySelector('.hw3d-hud-titulo');
    const hudStatus = el.querySelector('.hw3d-hud-status');
    const hudDesc = el.querySelector('.hw3d-hud-desc');
    const hudLive = el.querySelector('.hw3d-hud-live');
    const hudExtra = el.querySelector('.hw3d-hud-extra');
    const hudSpecs = el.querySelector('.hw3d-hud-specs');
    const btnFecharHud = el.querySelector('.hw3d-hud-fechar');

    // Renderer Three.js (perfil auto-adaptativo: Ultra no PC / 60 FPS leve no iPhone)
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ehMobile ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050810).convertSRGBToLinear();
    const envMap = criarAmbienteEstudio(renderer);
    if (envMap) scene.environment = envMap;

    const camera = new THREE.PerspectiveCamera(38, 16 / 10, 0.1, 140);

    // Pós-processamento Cinematográfico UnrealBloomPass com MSAA WebGL2 (bordas lisas + brilho real nos ARGB/LEDs!)
    let composer = null;
    let bloomPass = null;
    try {
      if (typeof THREE.EffectComposer === 'function' && typeof THREE.RenderPass === 'function' && typeof THREE.UnrealBloomPass === 'function') {
        const pr = renderer.getPixelRatio();
        const rtOpts = {
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          format: THREE.RGBAFormat,
          encoding: THREE.sRGBEncoding
        };
        if (renderer.capabilities && renderer.capabilities.isWebGL2) {
          rtOpts.samples = ehMobile ? 2 : 4;
        }
        const rtBloom = new THREE.WebGLRenderTarget(
          Math.max(2, Math.floor((el.clientWidth || 720) * pr)),
          Math.max(2, Math.floor((el.clientHeight || 500) * pr)),
          rtOpts
        );
        composer = new THREE.EffectComposer(renderer, rtBloom);
        composer.setPixelRatio(pr);
        composer.addPass(new THREE.RenderPass(scene, camera));
        bloomPass = new THREE.UnrealBloomPass(
          new THREE.Vector2(el.clientWidth || 720, el.clientHeight || 500),
          ehMobile ? 0.38 : 0.50,
          0.52,
          0.72
        );
        composer.addPass(bloomPass);
      }
    } catch (_) {
      composer = null;
      bloomPass = null;
    }

    // Iluminação Gamer Noturna Cinematográfica (Preto Profundo Real — ZERO cinza lavado!)
    const hemi = new THREE.HemisphereLight(0x28364d, 0x010204, 0.22);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfef7ed, 1.04);
    keyLight.position.set(5, 13, 17);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(ehMobile ? 1024 : 2048, ehMobile ? 1024 : 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.00045;
    keyLight.shadow.radius = 2.4;
    scene.add(keyLight);

    const rimLeft = new THREE.DirectionalLight(0x38bdf8, 0.36);
    rimLeft.position.set(-16, 8, -7);
    scene.add(rimLeft);

    const backLight = new THREE.DirectionalLight(0x6366f1, 0.30);
    backLight.position.set(10, 8, -15);
    scene.add(backLight);

    // Reflexo suave das 3 telas iluminando o deskpad $100 dourado, o teclado Hermes E2 preto e o mouse
    const deskScreenGlow = new THREE.PointLight(0xdbeafe, 0.62, 12.5);
    deskScreenGlow.position.set(-2.0, 2.45, 1.65);
    scene.add(deskScreenGlow);

    const root = new THREE.Group();
    scene.add(root);

    // Materiais compartilhados PBR (Preto Profundo real com envMapIntensity reduzido para NUNCA parecer cinza!)
    const matChassiPreto = new THREE.MeshStandardMaterial({ color: 0x040507, metalness: 0.14, roughness: 0.62, envMapIntensity: 0.18 });
    const matMetalEscuro = new THREE.MeshStandardMaterial({ color: 0x0a0d12, metalness: 0.52, roughness: 0.42, envMapIntensity: 0.42 });
    const matPrataEscovado = new THREE.MeshStandardMaterial({ color: 0xbac7d8, metalness: 0.88, roughness: 0.24, envMapIntensity: 1.0 });
    const matPlasticoPreto = new THREE.MeshStandardMaterial({ color: 0x030406, metalness: 0.08, roughness: 0.68, envMapIntensity: 0.14 });
    const matBorracha = new THREE.MeshStandardMaterial({ color: 0x050608, metalness: 0.02, roughness: 0.90, envMapIntensity: 0.10 });
    const matCaboPreto = new THREE.MeshStandardMaterial({ color: 0x07090d, metalness: 0.06, roughness: 0.80, envMapIntensity: 0.14 });
    const matOuro = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.90, roughness: 0.22 });
    const matLedVerde = new THREE.MeshStandardMaterial({ color: 0x059669, emissive: 0x10b981, emissiveIntensity: 1.35, roughness: 0.20 });
    const matLedCiano = new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0ea5e9, emissiveIntensity: 1.25, roughness: 0.20 });
    const matLedAzulPower = new THREE.MeshStandardMaterial({ color: 0x2563eb, emissive: 0x3b82f6, emissiveIntensity: 1.85, roughness: 0.18 });
    const matMalha = new THREE.MeshStandardMaterial({ map: criarTexMalhaHex(), metalness: 0.30, roughness: 0.64, envMapIntensity: 0.22 });

    // Registro de peças interativas & alvos animados
    const interativos = [];
    const pecasPorId = new Map();
    const anim = {
      argbFans: [],     // { rotor, ringMesh, ringMat, bladeMat, hubMat }
      whiteFans: [],    // 2 fans brancas do radiador superior
      rearFan: null,    // 1 fan preta traseira
      gpuFan: null,     // 1 fan da RX 550
      keyboardRgbMat: null,
      keyboardKeyMat: null,
      keyboardSideMat: null,
      keyboardLogoMat: null,
      mouseRgbMat: null,
      caseGlowLight: null,
      ramLeds: [],
      freePulseMats: [],
      rj45ActMat: null,
      ssdLedMat: null,
      lcd: criarTelaLcdAio(),
      monitorCentro: criarMonitorCentralLive()
    };

    function registrarPeca(obj, meta) {
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      const centro = new THREE.Vector3();
      const tam = new THREE.Vector3();
      box.getCenter(centro);
      box.getSize(tam);

      const outlineGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(tam.x + 0.08, tam.y + 0.08, tam.z + 0.08));
      const corOut = meta.corDestaque || (meta.status === 'livre' ? 0x38bdf8 : 0x10b981);
      const outlineMat = new THREE.LineBasicMaterial({ color: corOut, transparent: true, opacity: 0 });
      const outline = new THREE.LineSegments(outlineGeo, outlineMat);
      outline.position.copy(centro);
      root.add(outline);

      const reg = Object.assign({
        objeto: obj,
        centro,
        tamanho: tam,
        outline,
        outlineMat,
        focoRaio: meta.focoRaio || Math.max(3.2, tam.length() * 2.15)
      }, meta);
      pecasPorId.set(meta.id, reg);
      obj.traverse(ch => {
        if (ch.isMesh) {
          ch.userData.pecaId = meta.id;
          interativos.push(ch);
        }
      });
      return reg;
    }

    // =========================================================================
    // 1. MESA PRETA PROFUNDA, DESKPAD $100 BENJAMIN FRANKLIN REAL, 3 MONITORES & PERIFÉRICOS PRETOS
    // =========================================================================
    const texMesa = criarTexMesaEscura();
    const matMesaTopo = new THREE.MeshStandardMaterial({ map: texMesa, metalness: 0.06, roughness: 0.70, envMapIntensity: 0.15 });
    const matMesaLado = new THREE.MeshStandardMaterial({ color: 0x040507, metalness: 0.08, roughness: 0.72, envMapIntensity: 0.14 });
    const mesa = new THREE.Mesh(
      new THREE.BoxGeometry(26.5, 0.52, 11.4),
      [matMesaLado, matMesaLado, matMesaTopo, matMesaLado, matMesaLado, matMesaLado]
    );
    mesa.position.set(0.6, -0.26, -0.3);
    mesa.receiveShadow = true;
    root.add(mesa);

    // Filete discreto frontal no tampo da mesa preta
    const mesaTrim = new THREE.Mesh(new THREE.BoxGeometry(26.52, 0.055, 0.04), matPlasticoPreto);
    mesaTrim.position.set(0.6, -0.02, 5.41);
    root.add(mesaTrim);

    // Pés metálicos pretos minimalistas da mesa
    [[-11.2, -4.4], [-11.2, 3.8], [12.4, -4.4], [12.4, 3.8]].forEach(([lx, lz]) => {
      const pe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.6, 0.32), matChassiPreto);
      pe.position.set(lx, -2.3, lz);
      root.add(pe);
    });

    // Deskpad Real $100 Benjamin Franklin (Preto & Dourado com faixa dourada nos olhos — imagem plana HD!)
    const matDeskpadTopo = new THREE.MeshStandardMaterial({
      map: criarTexDeskpad(),
      roughness: 0.90,
      metalness: 0.05,
      envMapIntensity: 0.14
    });
    const deskpadLoader = new THREE.TextureLoader();
    deskpadLoader.load('img/deskpad_100.jpg', texReal => {
      texReal.encoding = THREE.sRGBEncoding;
      texReal.anisotropy = 8;
      matDeskpadTopo.map = texReal;
      matDeskpadTopo.needsUpdate = true;
    });
    const deskpad = new THREE.Mesh(
      new THREE.BoxGeometry(16.8, 0.045, 7.9),
      [matPlasticoPreto, matPlasticoPreto, matDeskpadTopo, matPlasticoPreto, matPlasticoPreto, matPlasticoPreto]
    );
    deskpad.position.set(-1.95, 0.022, 1.05);
    deskpad.receiveShadow = true;
    root.add(deskpad);

    // Helper para montar cada um dos 3 Monitores (moldura fina chanfrada + carcaça traseira + NB F80 real)
    const monitores3D = {};
    const slotsGlb = {};

    function criarMonitor(slotChave, x, y, z, ry, w, h, telaTex, meta, opcoes) {
      opcoes = opcoes || {};
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = ry;

      // Painel estrutural ultrafino + moldura frontal chanfrada com recuo real para o vidro da tela
      const backPlate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, h + 0.18, 0.09), matChassiPreto);
      backPlate.position.z = -0.02;
      backPlate.castShadow = true;
      g.add(backPlate);

      // Bojo traseiro escalonado com fendas de ventilação (estilo real Brazil PC / Full HD)
      const backHousing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.62, 0.13), matPlasticoPreto);
      backHousing.position.set(0, -0.10, -0.09);
      backHousing.castShadow = true;
      g.add(backHousing);

      // 4 bordas finas envolvendo a tela (cria profundidade real ao redor do display!)
      const bEsp = 0.075;
      const bTop = new THREE.Mesh(new THREE.BoxGeometry(w + bEsp * 2, bEsp, 0.06), matChassiPreto);
      bTop.position.set(0, h / 2 + bEsp / 2, 0.055);
      g.add(bTop);
      const bLeft = new THREE.Mesh(new THREE.BoxGeometry(bEsp, h, 0.06), matChassiPreto);
      bLeft.position.set(-(w / 2 + bEsp / 2), 0, 0.055);
      g.add(bLeft);
      const bRight = new THREE.Mesh(new THREE.BoxGeometry(bEsp, h, 0.06), matChassiPreto);
      bRight.position.set(w / 2 + bEsp / 2, 0, 0.055);
      g.add(bRight);

      // Queixo inferior chanfrado com emblema metálico sutil e micro-LED verde
      const chin = new THREE.Mesh(new THREE.BoxGeometry(w + bEsp * 2, 0.15, 0.075), matPlasticoPreto);
      chin.position.set(0, -(h / 2) - 0.075, 0.055);
      g.add(chin);

      const logoBar = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.028, 0.012), matPrataEscovado);
      logoBar.position.set(0, -(h / 2) - 0.075, 0.095);
      g.add(logoBar);

      const ledMon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.022, 0.015), matLedVerde);
      ledMon.position.set(w / 2 - 0.24, -(h / 2) - 0.075, 0.095);
      g.add(ledMon);

      // Tela emissiva (leve ajuste de branco para manter textos 100% nítidos mesmo com UnrealBloom ativo!)
      const screenMat = new THREE.MeshBasicMaterial({ map: telaTex, color: 0xdbe0ea });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), screenMat);
      screen.position.z = 0.048;
      g.add(screen);

      // Chapa VESA 100x100 metálica atrás da tela com 4 parafusos
      const vesa = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.74, 0.06), matChassiPreto);
      vesa.position.set(0, -0.05, -0.17);
      g.add(vesa);

      if (opcoes.usarBracoF80) {
        // Suporte Articulado Pistão a Gás North Bayou NB F80 (Preto Profundo) — silhueta articulada fiel com pistão, cotovelo e morsa C-Clamp!
        const f80 = new THREE.Group();
        const matF80 = new THREE.MeshStandardMaterial({ color: 0x050609, metalness: 0.36, roughness: 0.48, envMapIntensity: 0.24 });
        const matF80Gloss = new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.52, roughness: 0.30, envMapIntensity: 0.38 });

        // Cabeçote tilt VESA articulado
        const cab = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.38, 0.26), matF80);
        cab.position.set(0, -0.05, -0.30);
        f80.add(cab);
        const tiltPin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.40, 14), matPrataEscovado);
        tiltPin.rotation.z = Math.PI / 2;
        tiltPin.position.set(0, -0.05, -0.34);
        f80.add(tiltPin);

        // Braço superior com pistão a gás (perfil chanfrado inclinado visível abaixo e atrás do monitor)
        const armShape = new THREE.Shape();
        armShape.moveTo(-0.14, -0.11);
        armShape.lineTo(0.14, -0.11);
        armShape.lineTo(0.11, 0.14);
        armShape.lineTo(-0.11, 0.14);
        armShape.closePath();
        const bracoSupGeo = new THREE.ExtrudeGeometry(armShape, { depth: 1.92, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 2 });
        bracoSupGeo.translate(0, 0, -1.92);
        const bracoSup = new THREE.Mesh(bracoSupGeo, matF80);
        bracoSup.position.set(0.02, -0.14, -0.36);
        bracoSup.rotation.x = 0.62;
        bracoSup.rotation.y = -0.24;
        bracoSup.castShadow = true;
        f80.add(bracoSup);

        // Plaqueta lateral cromada "NB F80" no pistão superior
        const nbBadge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.56), matPrataEscovado);
        nbBadge.position.set(0.24, -0.68, -1.12);
        nbBadge.rotation.x = 0.62;
        nbBadge.rotation.y = -0.24;
        f80.add(nbBadge);

        // Cotovelo articulado central com anel prata escovado e pino central
        const cotovelo = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.44, 20), matF80Gloss);
        cotovelo.position.set(0.46, -1.32, -1.94);
        f80.add(cotovelo);
        const cotoveloRing = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.09, 20), matPrataEscovado);
        cotoveloRing.position.set(0.46, -1.32, -1.94);
        f80.add(cotoveloRing);

        // Braço inferior articulado com calha passa-cabos até a coluna da mesa (visível sob o monitor central!)
        const bracoInf = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 1.55), matF80);
        bracoInf.position.set(0.14, -2.06, -1.52);
        bracoInf.rotation.x = 0.58;
        bracoInf.rotation.y = -0.40;
        bracoInf.castShadow = true;
        f80.add(bracoInf);

        // Coluna base + Morsa C-Clamp fixada firme na mesa + calha de cabos
        const coluna = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.30, 0.92, 22), matF80Gloss);
        coluna.position.set(-0.22, -y + 0.48, -0.96);
        coluna.castShadow = true;
        f80.add(coluna);
        const colAnel = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.08, 22), matPrataEscovado);
        colAnel.position.set(-0.22, -y + 0.14, -0.96);
        f80.add(colAnel);
        const clampBase = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.88), matMetalEscuro);
        clampBase.position.set(-0.22, -y + 0.06, -1.04);
        clampBase.receiveShadow = true;
        f80.add(clampBase);

        // Cabo HDMI + Energia roteados pela calha do NB F80
        f80.add(criarCaboCurvado([[0.05, -0.35, -0.25], [0.35, -1.18, -1.65], [0.05, -2.25, -1.25], [-0.22, -y + 0.08, -1.45]], 0.036, matCaboPreto));
        g.add(f80);
      } else {
        // Suporte / Base elegante Brazil PC 19" (pescoço inclinado + base trapezoidal fina chanfrada)
        const pescoco = new THREE.Mesh(new THREE.BoxGeometry(0.24, y - 0.38, 0.12), matMetalEscuro);
        pescoco.position.set(0, -(y / 2) - 0.12, -0.24);
        pescoco.rotation.x = -0.06;
        pescoco.castShadow = true;
        g.add(pescoco);

        const baseShape = new THREE.Shape();
        baseShape.moveTo(-0.88, -0.48);
        baseShape.lineTo(0.88, -0.48);
        baseShape.lineTo(0.68, 0.46);
        baseShape.lineTo(-0.68, 0.46);
        baseShape.closePath();
        const baseGeo = new THREE.ExtrudeGeometry(baseShape, { depth: 0.055, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.02, bevelSegments: 2 });
        const base = new THREE.Mesh(baseGeo, matChassiPreto);
        base.rotation.x = Math.PI / 2;
        base.position.set(0, -y + 0.08, -0.14);
        base.receiveShadow = true;
        base.castShadow = true;
        g.add(base);
      }

      root.add(g);
      monitores3D[slotChave] = { group: g, screenMat, texPadrao: telaTex, texLive: null, meta };
      if (meta) registrarPeca(g, meta);
      return g;
    }

    // Monitor Esquerdo: Brazil PC 19" BPC-19WE02-B (1440x900 16:10)
    criarMonitor('esq', -7.65, 3.02, -1.62, 0.28, 4.65, 2.90, criarTexMonitorEsquerdo(), {
      id: 'mon_esq',
      slotMonitor: 'esq',
      categoria: 'Monitor Esquerdo · Brazil PC 19"',
      titulo: 'Brazil PC BPC-19WE02-B (1440×900)',
      status: 'ocupado',
      descricao: 'Monitor LED 19" 16:10 (60Hz, 5ms, furação VESA, HDMI/VGA) posicionado à esquerda da mesa exibindo sua tela real ao vivo.',
      specs: [['Modelo', 'Brazil PC BPC-19WE02-B (19")'], ['Resolução', '1440 × 900 @ 60Hz (16:10)'], ['Entradas', 'HDMI · VGA · VESA']],
      corDestaque: 0xf43f5e,
      focoRaio: 7.4,
      focoTheta: -0.18,
      focoPhi: 1.38
    }, { usarBracoF80: false });

    // Monitor Central Principal (1920x1080 16:9) no Suporte Pistão a Gás North Bayou NB F80
    criarMonitor('centro', -2.25, 3.22, -2.55, 0, 5.55, 3.12, anim.monitorCentro.tex, {
      id: 'mon_centro',
      slotMonitor: 'centro',
      categoria: 'Monitor Principal · Suporte NB F80',
      titulo: 'Monitor Principal (1920×1080) + NB F80',
      status: 'ocupado',
      descricao: 'Monitor principal Full HD montado no suporte articulado com pistão a gás North Bayou NB F80 (17" a 30"), conectado à AMD RX 550.',
      specs: [['Resolução', '1920 × 1080 @ 60Hz (16:9)'], ['Suporte', 'North Bayou NB F80 (Pistão a Gás)'], ['Saída', 'HDMI Principal (AMD RX 550)']],
      corDestaque: 0x10b981,
      focoRaio: 7.6,
      focoTheta: 0,
      focoPhi: 1.40
    }, { usarBracoF80: true });

    // Monitor Direito: Brazil PC 19" BPC-19WE02-B (1440x900 16:10) + WebCam HD no topo
    const monDir = criarMonitor('dir', 3.05, 3.02, -1.62, -0.28, 4.65, 2.90, criarTexMonitorDireito(), {
      id: 'mon_dir',
      slotMonitor: 'dir',
      categoria: 'Monitor Direito · Brazil PC 19"',
      titulo: 'Brazil PC BPC-19WE02-B + WebCam HD',
      status: 'ocupado',
      descricao: 'Segundo monitor LED 19" Brazil PC (1440×900 16:10) à direita da mesa com a WebCam HD USB acoplada no topo.',
      specs: [['Modelo', 'Brazil PC BPC-19WE02-B (19")'], ['Resolução', '1440 × 900 @ 60Hz (16:10)'], ['WebCam', 'WebCam HD c/ Microfone (USB 2.0 #3)']],
      corDestaque: 0x38bdf8,
      focoRaio: 7.4,
      focoTheta: 0.22,
      focoPhi: 1.38
    }, { usarBracoF80: false });

    // WebCam HD esculpida no topo do monitor direito (corpo cilíndrico + lente vidro azulado + micro-LED ativo + clipe)
    const webcamGroup = new THREE.Group();
    webcamGroup.position.set(0, 1.66, 0.04);
    const camBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.68, 20), matChassiPreto);
    camBody.rotation.z = Math.PI / 2;
    camBody.castShadow = true;
    webcamGroup.add(camBody);
    const camClip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.34), matPlasticoPreto);
    camClip.position.set(0, -0.14, -0.05);
    webcamGroup.add(camClip);
    const camRing = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.08, 20), matMetalEscuro);
    camRing.rotation.x = Math.PI / 2;
    camRing.position.set(0, 0, 0.13);
    webcamGroup.add(camRing);
    const camGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.072, 0.02, 20),
      new THREE.MeshStandardMaterial({ color: 0x0c4a6e, metalness: 0.92, roughness: 0.08 })
    );
    camGlass.rotation.x = Math.PI / 2;
    camGlass.position.set(0, 0, 0.168);
    webcamGroup.add(camGlass);
    const camLed = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), matLedVerde);
    camLed.position.set(0.20, 0.03, 0.13);
    webcamGroup.add(camLed);
    monDir.add(webcamGroup);
    slotsGlb.webcam = webcamGroup;

    // Teclado Gamer Real G Plus TKL 87 Teclas ABNT2 PRETO (Rainbow 5 Zonas + Apoio de Pulso Integrado + Logo G Plus Azul + Faixas Laterais RGB)
    const kbGroup = new THREE.Group();
    kbGroup.position.set(-2.25, 0.095, 1.84);
    const matKbPreto = new THREE.MeshStandardMaterial({ color: 0x030406, metalness: 0.08, roughness: 0.70, envMapIntensity: 0.09 });
    const matKbWrist = new THREE.MeshStandardMaterial({ color: 0x030406, metalness: 0.06, roughness: 0.74, envMapIntensity: 0.08 });
    const matKbTrim = new THREE.MeshStandardMaterial({ color: 0x080a0f, metalness: 0.28, roughness: 0.52, envMapIntensity: 0.16 });

    // Chassi gamer preto fosco em cunha ergonômica inclinada (~4°) estilo floating-key (fiel à foto real!)
    const kbTilt = new THREE.Group();
    kbTilt.rotation.x = 0.068;
    kbTilt.position.y = 0.088;
    kbGroup.add(kbTilt);

    // 1. Deck principal das teclas (traseira reta + cantos frontais chanfrados)
    const kbShape = new THREE.Shape();
    kbShape.moveTo(-1.88, -0.72);
    kbShape.lineTo(1.88, -0.72);
    kbShape.lineTo(1.88, 0.58);
    kbShape.lineTo(1.78, 0.66);
    kbShape.lineTo(-1.78, 0.66);
    kbShape.lineTo(-1.88, 0.58);
    kbShape.closePath();
    const kbCaseGeo = new THREE.ExtrudeGeometry(kbShape, { depth: 0.11, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.018, bevelSegments: 2 });
    const kbBase = new THREE.Mesh(kbCaseGeo, matKbPreto);
    kbBase.rotation.x = Math.PI / 2;
    kbBase.position.y = 0.018;
    kbBase.castShadow = true;
    kbBase.receiveShadow = true;
    kbTilt.add(kbBase);

    // 2. Apoio de pulso integrado em rampa chanfrada com recorte frontal central para o emblema G Plus azul
    const kbWristGroup = new THREE.Group();
    kbWristGroup.position.set(0, 0.022, 0.56);
    kbWristGroup.rotation.x = 0.125;
    kbTilt.add(kbWristGroup);

    const wristShape = new THREE.Shape();
    wristShape.moveTo(-1.88, -0.04);
    wristShape.lineTo(1.88, -0.04);
    wristShape.lineTo(1.88, 0.08);
    wristShape.lineTo(1.56, 0.58);
    wristShape.lineTo(0.39, 0.58);
    wristShape.lineTo(0.31, 0.43);
    wristShape.lineTo(-0.31, 0.43);
    wristShape.lineTo(-0.39, 0.58);
    wristShape.lineTo(-1.56, 0.58);
    wristShape.lineTo(-1.88, 0.08);
    wristShape.closePath();
    const wristGeo = new THREE.ExtrudeGeometry(wristShape, { depth: 0.092, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.016, bevelSegments: 2 });
    const kbWristMesh = new THREE.Mesh(wristGeo, matKbWrist);
    kbWristMesh.rotation.x = Math.PI / 2;
    kbWristMesh.castShadow = true;
    kbWristMesh.receiveShadow = true;
    kbWristGroup.add(kbWristMesh);

    // 3. Dados HD do teclado (87 keycaps + placa Rainbow + faixas laterais RGB + emblema azul G Plus)
    const kbDados = criarTecladoHermesE2Dados();

    // Emblema luminoso azul neon "G Plus" encaixado no recorte frontal central do apoio de pulso!
    const kbLogoBase = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.068, 0.185), matKbTrim);
    kbLogoBase.position.set(0, -0.036, 0.515);
    kbWristGroup.add(kbLogoBase);

    const kbLogoMat = new THREE.MeshStandardMaterial({
      map: kbDados.texLogoGPlus,
      emissiveMap: kbDados.texLogoGPlus,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.25,
      roughness: 0.26,
      metalness: 0.08
    });
    anim.keyboardLogoMat = kbLogoMat;
    const kbLogoTop = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.18), kbLogoMat);
    kbLogoTop.rotation.x = -Math.PI / 2;
    kbLogoTop.position.set(0, 0.012, 0.518);
    kbWristGroup.add(kbLogoTop);
    const kbLogoFront = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.072), new THREE.MeshStandardMaterial({
      color: 0x0284c7, emissive: 0x006cff, emissiveIntensity: 1.25, roughness: 0.24
    }));
    kbLogoFront.position.set(0, -0.025, 0.609);
    kbWristGroup.add(kbLogoFront);

    // 4. Duas faixas laterais RGB chanfradas luminosas (azul frente -> verde quina -> amarelo/laranja lateral, fiel à foto!)
    const kbSideMat = new THREE.MeshStandardMaterial({
      map: kbDados.texSideRgb,
      emissiveMap: kbDados.texSideRgb,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.06
    });
    anim.keyboardSideMat = kbSideMat;
    [-1, 1].forEach(lado => {
      const ptsSide = [
        new THREE.Vector3(lado * 1.57, -0.052, 1.135),
        new THREE.Vector3(lado * 1.895, 0.008, 0.645),
        new THREE.Vector3(lado * 1.902, 0.018, 0.08),
        new THREE.Vector3(lado * 1.902, 0.020, -0.48)
      ];
      const curvaSide = new THREE.CatmullRomCurve3(ptsSide, false, 'centripetal', 0.15);
      const sideMesh = new THREE.Mesh(new THREE.TubeGeometry(curvaSide, 28, 0.024, 8, false), kbSideMat);
      kbTilt.add(sideMesh);
    });

    // 5. Placa difusora Rainbow 5 Zonas sob as teclas flutuantes (Vermelho -> Amarelo -> Verde -> Azul -> Azul-suave)
    const kbRgbMat = new THREE.MeshStandardMaterial({
      map: kbDados.texPlate,
      emissiveMap: kbDados.texPlate,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.45,
      roughness: 0.26
    });
    anim.keyboardRgbMat = kbRgbMat;
    const kbLedPlate = new THREE.Mesh(new THREE.BoxGeometry(3.56, 0.012, 1.22), kbRgbMat);
    kbLedPlate.position.set(0, 0.041, -0.04);
    kbTilt.add(kbLedPlate);

    // 6. 87 Keycaps 3D individuais PRETAS chanfradas com legendas ABNT2 Rainbow iluminadas por zona!
    const matKeycaps = new THREE.MeshStandardMaterial({
      map: kbDados.tex,
      emissiveMap: kbDados.texGlow,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.55,
      metalness: 0.06,
      roughness: 0.62,
      envMapIntensity: 0.10
    });
    anim.keyboardKeyMat = matKeycaps;
    const kbKeysMesh = new THREE.Mesh(kbDados.keycapGeo, matKeycaps);
    kbKeysMesh.position.set(0, 0.032, -0.04);
    kbKeysMesh.castShadow = true;
    kbKeysMesh.receiveShadow = true;
    kbTilt.add(kbKeysMesh);

    const matSwitchBase = new THREE.MeshStandardMaterial({ color: 0x161b26, emissive: 0x1e293b, emissiveIntensity: 0.24, roughness: 0.44 });
    const kbSwitchMesh = new THREE.Mesh(kbDados.switchGeo, matSwitchBase);
    kbSwitchMesh.position.set(0, 0.032, -0.04);
    kbTilt.add(kbSwitchMesh);

    // 7. Cabo USB preto saindo da traseira central (entre F6 e F7, fora do bounding box do foco p/ centralizar o teclado!)
    const kbRelief = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.14, 10), matPlasticoPreto);
    kbRelief.rotation.x = Math.PI / 2;
    kbRelief.position.set(0.06, 0.055, -0.78);
    kbGroup.add(kbRelief);
    const kbCabo = criarCaboCurvado([[-2.19, 0.143, 1.02], [-2.15, 0.105, 0.19], [-1.77, 0.075, -0.71]], 0.028, matCaboPreto);
    root.add(kbCabo);
    root.add(kbGroup);
    slotsGlb.teclado = kbGroup;
    registrarPeca(kbGroup, {
      id: 'teclado_rgb',
      categoria: 'Teclado Gamer TKL RGB · USB 2.0 #1',
      titulo: 'G Plus Gamer TKL RGB Preto (ABNT2 · Apoio de Pulso)',
      status: 'ocupado',
      descricao: 'Teclado gamer compacto TKL preto fosco padrão ABNT2 (com Ç e traço dourado na barra de espaço), apoio de pulso integrado chanfrado com logo G Plus azul neon, duas faixas laterais RGB e retroiluminação Rainbow por zonas.',
      specs: [['Modelo', 'G Plus Gamer TKL (Preto Fosco)'], ['Layout', '87 Teclas TKL · ABNT2 (com Ç)'], ['Iluminação', 'Rainbow 5 Zonas + Faixas Laterais + Logo G Plus Azul']],
      corDestaque: 0x38bdf8,
      focoRaio: 4.9,
      focoTheta: -0.06,
      focoPhi: 0.80
    });

    // Mouse Sem Fio Recarregável Wireless/Bluetooth Preto Profundo LED RGB Ergonômico
    const mouseGroup = new THREE.Group();
    mouseGroup.position.set(1.28, 0.05, 2.06);

    const matMouseSoft = new THREE.MeshStandardMaterial({ color: 0x040507, metalness: 0.12, roughness: 0.50, envMapIntensity: 0.20 });
    const matMouseGloss = new THREE.MeshStandardMaterial({ color: 0x0a0d13, metalness: 0.42, roughness: 0.22, envMapIntensity: 0.36 });

    // Base anatômica chanfrada + faixa LED RGB seguindo o contorno ergonômico
    const mBaseShape = new THREE.Shape();
    mBaseShape.moveTo(0, -0.60);
    mBaseShape.bezierCurveTo(0.28, -0.58, 0.36, -0.22, 0.37, 0.12);
    mBaseShape.bezierCurveTo(0.37, 0.46, 0.24, 0.62, 0, 0.62);
    mBaseShape.bezierCurveTo(-0.26, 0.62, -0.39, 0.45, -0.39, 0.10);
    mBaseShape.bezierCurveTo(-0.39, -0.24, -0.28, -0.58, 0, -0.60);

    const mouseBaseGeo = new THREE.ExtrudeGeometry(mBaseShape, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
    const mouseBase = new THREE.Mesh(mouseBaseGeo, matPlasticoPreto);
    mouseBase.rotation.x = Math.PI / 2;
    mouseBase.position.y = 0.052;
    mouseBase.castShadow = true;
    mouseGroup.add(mouseBase);

    const mouseRgbMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 1.05, roughness: 0.22 });
    anim.mouseRgbMat = mouseRgbMat;

    // Filete luminoso RGB contornando toda a saia ergonômica inferior
    const mRgbGeo = new THREE.ExtrudeGeometry(mBaseShape, { depth: 0.018, bevelEnabled: false });
    const mouseRgbSkirt = new THREE.Mesh(mRgbGeo, mouseRgbMat);
    mouseRgbSkirt.rotation.x = Math.PI / 2;
    mouseRgbSkirt.scale.set(1.02, 1.015, 1);
    mouseRgbSkirt.position.y = 0.054;
    mouseGroup.add(mouseRgbSkirt);

    // Casco superior ergonômico esculpido (divisão central L/R real, frente baixa afiada e dorso anatômico!)
    const mouseShell = new THREE.Mesh(criarGeoMouseShell(), matMouseSoft);
    mouseShell.position.y = 0.01;
    mouseShell.castShadow = true;
    mouseShell.receiveShadow = true;
    mouseGroup.add(mouseShell);

    // Canaleta central escura + Roda Scroll emborrachada dentada com anéis laterais RGB
    const scrollWell = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.34), matMouseGloss);
    scrollWell.position.set(0, 0.245, -0.26);
    scrollWell.rotation.x = 0.22;
    mouseGroup.add(scrollWell);

    const scrollGroup = new THREE.Group();
    scrollGroup.position.set(0, 0.275, -0.30);
    const scrollCore = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.062, 18), matBorracha);
    scrollCore.rotation.z = Math.PI / 2;
    scrollGroup.add(scrollCore);
    // Anéis RGB finos nas duas bordas da rodinha + ranhuras táteis
    [-0.034, 0.034].forEach(sx => {
      const sr = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.008, 6, 18), mouseRgbMat);
      sr.rotation.y = Math.PI / 2;
      sr.position.x = sx;
      scrollGroup.add(sr);
    });
    mouseGroup.add(scrollGroup);

    // Botão DPI em preto brilhante atrás do scroll + pequeno emblema RGB no dorso
    const dpiBtn = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.025, 0.095), matMouseGloss);
    dpiBtn.position.set(0, 0.308, -0.11);
    dpiBtn.rotation.x = 0.12;
    mouseGroup.add(dpiBtn);

    const palmLed = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.035), mouseRgbMat);
    palmLed.position.set(0, 0.335, 0.24);
    palmLed.rotation.x = -0.32;
    mouseGroup.add(palmLed);

    // 2 botões laterais esculpidos de polegar (Avançar / Voltar)
    [-0.14, 0.06].forEach(bz => {
      const sb = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.052, 0.145), matMouseGloss);
      sb.position.set(-0.355, 0.165, bz);
      sb.rotation.z = 0.22;
      mouseGroup.add(sb);
    });
    root.add(mouseGroup);
    slotsGlb.mouse = mouseGroup;
    registrarPeca(mouseGroup, {
      id: 'mouse_gamer',
      categoria: 'Mouse Wireless / BT · Recarregável',
      titulo: 'Mouse Sem Fio Ergonômico LED RGB Preto',
      status: 'ocupado',
      descricao: 'Mouse óptico ergonômico sem fio recarregável (Wireless 2.4GHz / Bluetooth) com faixa de iluminação LED RGB sincronizada.',
      specs: [['Conexão', 'Wireless 2.4GHz + Bluetooth'], ['Alimentação', 'Bateria Interna Recarregável'], ['Iluminação', 'LED RGB Lateral / Scroll']],
      corDestaque: 0x10b981,
      focoRaio: 3.8
    });

    // Smartphone chanfrado descansando à esquerda na mesa com tela de vidro escuro + relógio discreto
    const phoneGroup = new THREE.Group();
    phoneGroup.position.set(-5.85, 0.075, 1.95);
    phoneGroup.rotation.y = 0.14;
    const phoneBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.075, 1.58), matMetalEscuro);
    phoneBody.castShadow = true;
    phoneGroup.add(phoneBody);
    const phoneGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 1.48),
      new THREE.MeshStandardMaterial({ color: 0x050811, metalness: 0.85, roughness: 0.08 })
    );
    phoneGlass.rotation.x = -Math.PI / 2;
    phoneGlass.position.y = 0.04;
    phoneGroup.add(phoneGlass);
    const phoneIsland = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.005, 0.04), matPlasticoPreto);
    phoneIsland.position.set(0, 0.043, -0.62);
    phoneGroup.add(phoneIsland);
    root.add(phoneGroup);

    // Caixa de som acústica preta com woofer circular + tweeter atrás do monitor direito
    const spkGroup = new THREE.Group();
    spkGroup.position.set(5.35, 0.84, -3.25);
    spkGroup.rotation.y = -0.22;
    const speaker = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.66, 1.08), matChassiPreto);
    speaker.castShadow = true;
    spkGroup.add(speaker);
    const spkWooferRing = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.032, 10, 24), matMetalEscuro);
    spkWooferRing.position.set(0, -0.22, 0.545);
    spkGroup.add(spkWooferRing);
    const spkCone = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.14, 0.12, 22), matBorracha);
    spkCone.rotation.x = Math.PI / 2;
    spkCone.position.set(0, -0.22, 0.49);
    spkGroup.add(spkCone);
    const spkTweeter = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.06, 18), matMetalEscuro);
    spkTweeter.rotation.x = Math.PI / 2;
    spkTweeter.position.set(0, 0.42, 0.54);
    spkGroup.add(spkTweeter);
    const spkLed = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), matLedCiano);
    spkLed.position.set(0.36, -0.68, 0.55);
    spkGroup.add(spkLed);
    root.add(spkGroup);

    // =========================================================================
    // 2. GABINETE AQUÁRIO PRETO PANORÂMICO 270° (À DIREITA DA MESA)
    // =========================================================================
    const caseGroup = new THREE.Group();
    caseGroup.position.set(8.2, 0.02, 0.35);
    root.add(caseGroup);

    const cW = 3.9, cH = 5.8, cD = 5.6;

    // 4 Pés emborrachados do gabinete com anel metálico usinado
    [[-1.55, -2.35], [1.55, -2.35], [-1.55, 2.35], [1.55, 2.35]].forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.16, 18), matBorracha);
      foot.position.set(fx, 0.08, fz);
      caseGroup.add(foot);
      const footRing = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.035, 18), matPrataEscovado);
      footRing.position.set(fx, 0.145, fz);
      caseGroup.add(footRing);
    });

    // Base do gabinete + Teto preto fosco verdadeiro (sem reflexo cinza/roxo) + Parede Direita + Traseira
    const matChassiTopoFosco = new THREE.MeshStandardMaterial({ color: 0x020305, metalness: 0.08, roughness: 0.82, envMapIntensity: 0.08 });
    const caseFloor = new THREE.Mesh(new THREE.BoxGeometry(cW, 0.16, cD), matChassiTopoFosco);
    caseFloor.position.set(0, 0.24, 0);
    caseFloor.castShadow = true;
    caseFloor.receiveShadow = true;
    caseGroup.add(caseFloor);

    const caseTop = new THREE.Mesh(new THREE.BoxGeometry(cW, 0.16, cD), matChassiTopoFosco);
    caseTop.position.set(0, cH + 0.1, 0);
    caseTop.castShadow = true;
    caseGroup.add(caseTop);

    // Moldura do filtro magnético superior + malha perfurada preta (sobre o radiador Kalkan 240mm)
    const topFilterFrame = new THREE.Mesh(new THREE.BoxGeometry(2.50, 0.032, 4.48), matPlasticoPreto);
    topFilterFrame.position.set(-0.42, cH + 0.184, -0.15);
    caseGroup.add(topFilterFrame);
    const topMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.34, 4.32), matMalha);
    topMesh.rotation.x = -Math.PI / 2;
    topMesh.position.set(-0.42, cH + 0.203, -0.15);
    caseGroup.add(topMesh);

    // Painel Superior I/O do Gabinete Rhino Gamers Aquário Vidro GB1796 (bezel recuado + Power anel LED azul + USB 3.0 + 2x USB 2.0 + P2)
    const topIoGroup = new THREE.Group();
    topIoGroup.position.set(1.52, cH + 0.19, 1.55);
    const ioBezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 1.72), matPlasticoPreto);
    ioBezel.position.set(0, -0.005, -0.08);
    topIoGroup.add(ioBezel);
    const pwrBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 16), matChassiPreto);
    pwrBtn.position.set(0, 0.015, 0.56);
    topIoGroup.add(pwrBtn);
    const pwrRing = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.018, 8, 20), matLedAzulPower);
    pwrRing.rotation.x = Math.PI / 2;
    pwrRing.position.set(0, 0.038, 0.56);
    topIoGroup.add(pwrRing);
    const usb3Top = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.26), new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.45, roughness: 0.28 }));
    usb3Top.position.set(0, 0.008, 0.12);
    topIoGroup.add(usb3Top);
    [-0.24, -0.58].forEach(uz => {
      const u = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.24), matMetalEscuro);
      u.position.set(0, 0.008, uz);
      topIoGroup.add(u);
    });
    // Micro-jacks Áudio HD (fone + mic)
    [[-0.82, 0x10b981], [-0.96, 0xf43f5e]].forEach(([jz, jcor]) => {
      const jk = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 12), new THREE.MeshStandardMaterial({ color: jcor, roughness: 0.35 }));
      jk.position.set(0, 0.01, jz);
      topIoGroup.add(jk);
    });
    caseGroup.add(topIoGroup);
    slotsGlb.gabinete = caseGroup;
    registrarPeca(topIoGroup, {
      id: 'painel_topo',
      categoria: 'Gabinete Rhino Gamers GB1796 · Painel I/O',
      titulo: 'Rhino Gamers Aquário Vidro GB1796 (4 Fans ARGB)',
      status: 'ocupado',
      descricao: 'Gabinete Aquário Mini Tower Preto em vidro temperado 4mm (345×270×340mm) com 4 fans 120mm ARGB, botão Power LED azul, 1× USB 3.0, 2× USB 2.0 e Áudio HD.',
      specs: [
        ['Modelo', 'Rhino Gamers Aquário GB1796 Preto'],
        ['Vidro', 'Temperado 4mm Panorâmico 270°'],
        ['Painel I/O', '1× USB 3.0 · 2× USB 2.0 · Áudio HD']
      ],
      corDestaque: 0x3b82f6,
      focoRaio: 4.6,
      focoTheta: -0.65,
      focoPhi: 0.72
    });

    // Parede direita fechada (câmara da fonte) + Bandeja interna da placa-mãe com passadores emborrachados
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, cH, cD), matChassiPreto);
    rightWall.position.set(cW / 2 - 0.07, cH / 2 + 0.16, 0);
    rightWall.castShadow = true;
    caseGroup.add(rightWall);

    const mbTray = new THREE.Mesh(new THREE.BoxGeometry(0.1, cH - 0.3, cD - 0.25), matChassiPreto);
    mbTray.position.set(0.62, cH / 2 + 0.16, 0);
    mbTray.receiveShadow = true;
    caseGroup.add(mbTray);

    // Passa-cabos emborrachados na bandeja da placa-mãe (detalhe real de gabinete dual-chamber)
    [3.65, 2.30].forEach(gy => {
      const grommet = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.85, 0.28), matBorracha);
      grommet.position.set(0.56, gy, 0.96);
      caseGroup.add(grommet);
    });

    // Parede traseira metálica (z = -cD/2) com grade hexagonal real
    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(cW, cH, 0.14), matChassiPreto);
    rearWall.position.set(0, cH / 2 + 0.16, -cD / 2 + 0.07);
    rearWall.castShadow = true;
    caseGroup.add(rearWall);

    const rearGrill = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 1.52), matMalha);
    rearGrill.rotation.y = Math.PI;
    rearGrill.position.set(-0.85, 4.18, -cD / 2 - 0.008);
    caseGroup.add(rearGrill);

    // Pilar fino apenas no canto frontal-direito (canto frontal-esquerdo 100% SEM COLUNA = Aquário 270°!)
    const pillarFrontRight = new THREE.Mesh(new THREE.BoxGeometry(0.15, cH, 0.15), matChassiPreto);
    pillarFrontRight.position.set(cW / 2 - 0.075, cH / 2 + 0.16, cD / 2 - 0.075);
    caseGroup.add(pillarFrontRight);

    // Luzes interiores do Gabinete Aquário (ARGB dinâmico + luz de recorte sutil para destacar as peças internas)
    const caseGlow = new THREE.PointLight(0x38bdf8, 1.55, 8.8);
    caseGlow.position.set(-0.45, 2.9, 0.45);
    caseGroup.add(caseGlow);
    anim.caseGlowLight = caseGlow;

    const caseInnerKey = new THREE.PointLight(0xe2e8f0, 0.34, 6.2);
    caseInnerKey.position.set(-1.1, 4.4, 1.2);
    caseGroup.add(caseInnerKey);

    // -------------------------------------------------------------------------
    // 2.1. TAMPAS DE VIDRO TEMPERADO 4mm CRISTALINO PANORÂMICO 270° (REMOVÍVEIS!)
    // -------------------------------------------------------------------------
    const vidroGroup = new THREE.Group();
    const matVidro = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      metalness: 0.08,
      roughness: 0.04,
      transparent: true,
      opacity: 0.052,
      envMapIntensity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const matBordaVidro = new THREE.MeshBasicMaterial({ color: 0x04060a, transparent: true, opacity: 0.90 });

    // Vidro Lateral Esquerdo (x = -cW/2)
    const vidroEsq = new THREE.Mesh(new THREE.PlaneGeometry(cD - 0.14, cH - 0.22), matVidro);
    vidroEsq.rotation.y = -Math.PI / 2;
    vidroEsq.position.set(-cW / 2 + 0.02, cH / 2 + 0.16, 0);
    vidroGroup.add(vidroEsq);

    // Vidro Frontal (z = +cD/2)
    const vidroFrente = new THREE.Mesh(new THREE.PlaneGeometry(cW - 0.14, cH - 0.22), matVidro);
    vidroFrente.position.set(0, cH / 2 + 0.16, cD / 2 - 0.02);
    vidroGroup.add(vidroFrente);

    // Brilho especular fino da junção 45° do vidro 4mm no canto frontal-esquerdo (efeito real de vidro temperado!)
    const glassEdgeGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-cW / 2 + 0.02, 0.34, cD / 2 - 0.02),
      new THREE.Vector3(-cW / 2 + 0.02, cH - 0.02, cD / 2 - 0.02),
      new THREE.Vector3(-cW / 2 + 0.02, cH - 0.02, -cD / 2 + 0.08),
      new THREE.Vector3(-cW / 2 + 0.02, cH - 0.02, cD / 2 - 0.02),
      new THREE.Vector3(cW / 2 - 0.12, cH - 0.02, cD / 2 - 0.02),
      new THREE.Vector3(-cW / 2 + 0.02, cH - 0.02, cD / 2 - 0.02)
    ]);
    const glassEdgeLines = new THREE.LineSegments(
      glassEdgeGeo,
      new THREE.LineBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.28 })
    );
    vidroGroup.add(glassEdgeLines);

    // Molduras serigrafadas finas em cima/baixo dos vidros + 2 parafusos traseiros cromados
    [0.32, cH - 0.01].forEach(by => {
      const bE = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.13, cD), matBordaVidro);
      bE.position.set(-cW / 2 + 0.02, by, 0);
      vidroGroup.add(bE);
      const bF = new THREE.Mesh(new THREE.BoxGeometry(cW, 0.13, 0.035), matBordaVidro);
      bF.position.set(0, by, cD / 2 - 0.02);
      vidroGroup.add(bF);
    });
    [0.65, cH - 0.35].forEach(sy => {
      const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.06, 12), matPrataEscovado);
      thumb.rotation.z = Math.PI / 2;
      thumb.position.set(-cW / 2 - 0.01, sy, -cD / 2 + 0.22);
      vidroGroup.add(thumb);
    });
    vidroGroup.visible = vidroVisivel;
    caseGroup.add(vidroGroup);

    // =========================================================================
    // 2.2. 6x VENTOINHAS 120mm ARGB ESCULPIDAS (4 GABINETE RHINO + 2 RADIADOR KALKAN) + 1 TRASEIRA
    // =========================================================================
    const texInfinity = criarTexFanInfinity();

    // Moldura 120mm vazada real com furação circular verdadeira (ExtrudeGeometry + Path.absarc!)
    const fanFrameShape = new THREE.Shape();
    const fh = 0.78, fc = 0.10;
    fanFrameShape.moveTo(-fh + fc, -fh);
    fanFrameShape.lineTo(fh - fc, -fh);
    fanFrameShape.lineTo(fh, -fh + fc);
    fanFrameShape.lineTo(fh, fh - fc);
    fanFrameShape.lineTo(fh - fc, fh);
    fanFrameShape.lineTo(-fh + fc, fh);
    fanFrameShape.lineTo(-fh, fh - fc);
    fanFrameShape.lineTo(-fh, -fh + fc);
    fanFrameShape.closePath();
    const fanHolePath = new THREE.Path();
    fanHolePath.absarc(0, 0, 0.66, 0, Math.PI * 2, true);
    fanFrameShape.holes.push(fanHolePath);
    const fanFrameGeo = new THREE.ExtrudeGeometry(fanFrameShape, { depth: 0.20, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2 });
    fanFrameGeo.translate(0, 0, -0.10);

    function criarFanArgb(x, y, z, rx, ry, rz, parentGrp) {
      const fg = new THREE.Group();
      fg.position.set(x, y, z);
      fg.rotation.set(rx, ry, rz);

      // Moldura quadrada vazada preta com 4 almofadas anti-vibração e 4 parafusos cromados
      const frame = new THREE.Mesh(fanFrameGeo, matChassiPreto);
      fg.add(frame);

      [[-0.64, -0.64], [0.64, -0.64], [-0.64, 0.64], [0.64, 0.64]].forEach(([sx, sy]) => {
        const scr = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.23, 10), matPrataEscovado);
        scr.rotation.x = Math.PI / 2;
        scr.position.set(sx, sy, 0);
        fg.add(scr);
      });

      // Anel Infinity-Mirror ARGB vibrante na frente (+Z local)
      const ringMat = new THREE.MeshBasicMaterial({
        map: texInfinity,
        color: 0xffffff,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide
      });
      const ringMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 1.48), ringMat);
      ringMesh.position.z = 0.118;
      fg.add(ringMesh);

      // Rotor com 9 pás translúcidas inclinadas e cubo infinity iluminado pelo ARGB
      const rotor = new THREE.Group();
      rotor.position.z = 0.02;
      const hubMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0x38bdf8, emissiveIntensity: 0.85, roughness: 0.22 });
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 0.15, 22), hubMat);
      hub.rotation.x = Math.PI / 2;
      rotor.add(hub);
      const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.165, 18), matMetalEscuro);
      hubCap.rotation.x = Math.PI / 2;
      rotor.add(hubCap);

      const bladeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0x60a5fa, emissiveIntensity: 0.48, roughness: 0.30, transparent: true, opacity: 0.90 });
      for (let b = 0; b < 9; b++) {
        const ang = (b / 9) * Math.PI * 2;
        const bw = new THREE.Group();
        bw.rotation.z = ang;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.135, 0.022), bladeMat);
        blade.position.set(0.41, 0.02, 0);
        blade.rotation.x = 0.50;
        blade.rotation.z = 0.14;
        bw.add(blade);
        rotor.add(bw);
      }
      fg.add(rotor);

      (parentGrp || caseGroup).add(fg);
      anim.argbFans.push({ rotor, ringMesh, ringMat, bladeMat, hubMat });
      return fg;
    }

    // 2 Ventoinhas ARGB na Base Inferior (horizontais, voltadas para cima +Y)
    const fansBaseGroup = new THREE.Group();
    caseGroup.add(fansBaseGroup);
    const fBase1 = criarFanArgb(-0.68, 0.44, -0.78, -Math.PI / 2, 0, 0, fansBaseGroup);
    const fBase2 = criarFanArgb(-0.68, 0.44,  1.05, -Math.PI / 2, 0, 0, fansBaseGroup);
    registrarPeca(fansBaseGroup, {
      id: 'fans_base_argb',
      categoria: 'Refrigeração · Entrada Inferior',
      titulo: '2x Ventoinhas ARGB Infinity-Mirror (Base)',
      status: 'ocupado',
      descricao: 'Par de ventoinhas ARGB inferiores puxando ar frio direto para a placa de vídeo RX 550. Velocidade reage à carga da CPU.',
      specs: [['Fluxo', 'Intake (Entrada de Ar Frio)'], ['Iluminação', 'ARGB Espelho Infinito (Sincronizada)']],
      corDestaque: 0xa855f7,
      focoRaio: 5.4,
      focoTheta: -0.95,
      focoPhi: 1.05
    });

    // 2 Ventoinhas ARGB na Lateral Interna (verticais, voltadas para -X, ao lado da placa-mãe!)
    const fansLatGroup = new THREE.Group();
    caseGroup.add(fansLatGroup);
    const fLat1 = criarFanArgb(0.46, 2.02, 1.78, 0, -Math.PI / 2, 0, fansLatGroup);
    const fLat2 = criarFanArgb(0.46, 3.74, 1.78, 0, -Math.PI / 2, 0, fansLatGroup);
    registrarPeca(fansLatGroup, {
      id: 'fans_lat_argb',
      categoria: 'Refrigeração · Entrada Lateral',
      titulo: '2x Ventoinhas ARGB Infinity-Mirror (Lateral)',
      status: 'ocupado',
      descricao: 'Par vertical de ventoinhas ARGB espelho infinito iluminando o interior panorâmico do gabinete Aquário.',
      specs: [['Posição', 'Coluna Lateral Interna (2x 120mm)'], ['Controle RGB', 'Botão RGB no topo do 3D']],
      corDestaque: 0xec4899,
      focoRaio: 5.4,
      focoTheta: -0.75,
      focoPhi: 1.25
    });

    // 1 Ventoinha Traseira Exaustora Preta (moldura vazada real + 9 pás pretas!)
    const rearFanGroup = new THREE.Group();
    rearFanGroup.position.set(-0.85, 4.18, -2.62);
    const rfFrame = new THREE.Mesh(fanFrameGeo, matChassiPreto);
    rfFrame.scale.setScalar(0.95);
    rearFanGroup.add(rfFrame);
    const rfRotor = new THREE.Group();
    const rfHub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 18), matMetalEscuro);
    rfHub.rotation.x = Math.PI / 2;
    rfRotor.add(rfHub);
    for (let b = 0; b < 9; b++) {
      const ang = (b / 9) * Math.PI * 2;
      const bw = new THREE.Group();
      bw.rotation.z = ang;
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.13, 0.022), matMetalEscuro);
      bl.position.set(0.38, 0, 0);
      bl.rotation.x = 0.46;
      bw.add(bl);
      rfRotor.add(bw);
    }
    rearFanGroup.add(rfRotor);
    caseGroup.add(rearFanGroup);
    anim.rearFan = rfRotor;
    registrarPeca(rearFanGroup, {
      id: 'fan_traseira',
      categoria: 'Refrigeração · Exaustão Traseira',
      titulo: 'Ventoinha Traseira 120mm (SYS_FAN)',
      status: 'ocupado',
      descricao: 'Ventoinha exaustora preta removendo ar quente pela grade hexagonal traseira do gabinete.',
      specs: [['Header', 'SYS_FAN (4 pinos PWM)'], ['Fluxo', 'Exhaust (Saída de Ar Quente)']],
      corDestaque: 0x94a3b8,
      focoRaio: 4.8
    });

    // =========================================================================
    // 2.3. WATER COOLER KALKAN AURA LCD 240mm ARGB PRETO (KLK00102 — RADIADOR PRETO ALETADO + 2 FANS ARGB PRETAS + BLOCO 2.4" LCD)
    // =========================================================================
    const aioGroup = new THREE.Group();
    caseGroup.add(aioGroup);

    // Radiador 240mm preto de alumínio aletado com tanques laterais + serigrafia "KALKAN AURA 240" voltada p/ vidro
    const texRadFins = criarTexRadiador();
    const matRadFins = new THREE.MeshStandardMaterial({ map: texRadFins, metalness: 0.55, roughness: 0.45 });
    const texRadSide = criarLabelTex('KALKAN', 'AURA 240 ARGB', '#080a0f', '#e2e8f0', '#38bdf8', null);
    const matRadSide = new THREE.MeshStandardMaterial({ map: texRadSide, metalness: 0.42, roughness: 0.40 });
    const rad = new THREE.Mesh(
      new THREE.BoxGeometry(1.66, 0.30, 3.74),
      [matChassiPreto, matRadSide, matRadFins, matRadFins, matChassiPreto, matChassiPreto]
    );
    rad.position.set(-0.55, 5.68, -0.05);
    rad.castShadow = true;
    aioGroup.add(rad);

    // 2 Conexões metálicas (fittings) na extremidade frontal do radiador onde entram as mangueiras EPDM
    [-0.56, -0.34].forEach(fx => {
      const rFit = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.18, 14), matMetalEscuro);
      rFit.position.set(fx, 5.46, 1.56);
      aioGroup.add(rFit);
      const rCol = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.05, 14), matPrataEscovado);
      rCol.position.set(fx, 5.40, 1.56);
      aioGroup.add(rCol);
    });

    // 2 Ventoinhas 120mm Pretas ARGB do Kalkan Aura 240mm (substitui os antigos blocos brancos!) sincronizadas no ARGB!
    const fRad1 = criarFanArgb(-0.55, 5.40, -0.84, Math.PI / 2, 0, 0, aioGroup);
    const fRad2 = criarFanArgb(-0.55, 5.40,  0.84, Math.PI / 2, 0, 0, aioGroup);
    // Friso lateral ARGB infinito voltado para o vidro (-X) nas 2 fans do radiador Kalkan Aura 240mm
    const matRadSideRgb = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.05, roughness: 0.2 });
    anim.ramLeds.push(matRadSideRgb);
    [-0.84, 0.84].forEach(fz => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.055, 1.18), matRadSideRgb);
      strip.position.set(-1.345, 5.40, fz);
      aioGroup.add(strip);
    });

    // Bloco da CPU — Water Cooler Kalkan Aura LCD 240mm ARGB Preto (KLK00102 · Tela 2.4" 320x240 · Corpo Chanfrado + Vidro + Fittings 90°)
    const pumpPos = new THREE.Vector3(0.14, 3.72, -1.18);
    const pumpGroup = new THREE.Group();
    pumpGroup.position.copy(pumpPos);

    // Suporte metálico LGA1200 com 4 parafusos cromados recartilhados nos cantos
    const lgaBracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.16, 1.16), matMetalEscuro);
    lgaBracket.position.x = 0.28;
    pumpGroup.add(lgaBracket);
    [[-0.46, -0.46], [0.46, -0.46], [-0.46, 0.46], [0.46, 0.46]].forEach(([by, bz]) => {
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 12), matPrataEscovado);
      nut.rotation.z = Math.PI / 2;
      nut.position.set(0.24, by, bz);
      pumpGroup.add(nut);
    });

    // Corpo octogonal/chanfrado preto fosco da bomba Kalkan Aura
    const pShape = new THREE.Shape();
    const pw = 0.49, ph = 0.45, pc = 0.09;
    pShape.moveTo(-pw + pc, -ph); pShape.lineTo(pw - pc, -ph); pShape.lineTo(pw, -ph + pc);
    pShape.lineTo(pw, ph - pc); pShape.lineTo(pw - pc, ph); pShape.lineTo(-pw + pc, ph);
    pShape.lineTo(-pw, ph - pc); pShape.lineTo(-pw, -ph + pc); pShape.closePath();
    const pumpGeo = new THREE.ExtrudeGeometry(pShape, { depth: 0.52, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 });
    const pumpBody = new THREE.Mesh(pumpGeo, matChassiPreto);
    pumpBody.rotation.y = -Math.PI / 2;
    pumpBody.position.x = 0.25;
    pumpBody.castShadow = true;
    pumpGroup.add(pumpBody);

    // Moldura luminosa ARGB fina ao redor do display 2.4" Kalkan Aura
    const pumpRgbMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.15, roughness: 0.22 });
    anim.ramLeds.push(pumpRgbMat);
    const pumpHalo = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.84, 0.94), pumpRgbMat);
    pumpHalo.position.x = -0.275;
    pumpGroup.add(pumpHalo);

    const pumpBezel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.78, 0.88), matPlasticoPreto);
    pumpBezel.position.x = -0.295;
    pumpGroup.add(pumpBezel);

    // Display LCD dinâmico 2.4" 320x240 + lente de vidro brilhante por cima
    const lcdPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.66),
      new THREE.MeshBasicMaterial({ map: anim.lcd.tex })
    );
    lcdPlane.rotation.y = -Math.PI / 2;
    lcdPlane.position.x = -0.322;
    pumpGroup.add(lcdPlane);

    const lcdGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.74),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.10, depthWrite: false })
    );
    lcdGlass.rotation.y = -Math.PI / 2;
    lcdGlass.position.x = -0.326;
    pumpGroup.add(lcdGlass);

    // 2 Fittings giratórios 90° em metal escuro na lateral do bloco da bomba
    [0.16, -0.14].forEach(fy => {
      const fit = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.16, 14), matMetalEscuro);
      fit.rotation.x = Math.PI / 2;
      fit.position.set(-0.02, fy, 0.52);
      pumpGroup.add(fit);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.04, 14), matPrataEscovado);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(-0.02, fy, 0.56);
      pumpGroup.add(collar);
    });

    // 2 Mangueiras Pretas Trançadas EPDM 400mm curvando suavemente do bloco até os fittings do radiador 240mm + 2 pentes organizadores
    const tubo1 = criarCaboCurvado([
      [0.12, 3.88, -0.62],
      [-0.46, 4.18, -0.05],
      [-0.78, 4.78, 0.92],
      [-0.56, 5.42, 1.56]
    ], 0.082, matCaboPreto);
    const tubo2 = criarCaboCurvado([
      [0.12, 3.58, -0.62],
      [-0.54, 3.92, 0.06],
      [-0.84, 4.62, 1.08],
      [-0.34, 5.42, 1.56]
    ], 0.082, matCaboPreto);
    aioGroup.add(tubo1, tubo2);
    // Pente organizador unindo as duas mangueiras EPDM
    const tubeComb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.42, 0.12), matMetalEscuro);
    tubeComb.position.set(-0.62, 4.35, 0.36);
    tubeComb.rotation.set(0.45, 0.35, 0.25);
    aioGroup.add(tubeComb);

    aioGroup.add(pumpGroup);
    slotsGlb.water_cooler = pumpGroup;

    registrarPeca(pumpGroup, {
      id: 'cpu_aio_lcd',
      categoria: 'CPU LGA1200 + Kalkan Aura LCD 240mm ARGB',
      titulo: 'Intel Core i5-10400 + Kalkan Aura LCD 240mm',
      status: 'ocupado',
      descricao: 'Water Cooler Kalkan Aura LCD 240mm ARGB Preto (KLK00102) com display LCD 2.4" (320×240), bomba 2900 RPM, tubos EPDM 400mm e radiador preto 240mm com 2× fans ARGB.',
      specs: [
        ['Water Cooler', 'Kalkan Aura LCD 240mm ARGB (KLK00102)'],
        ['Tela LCD', '2.4" · 320×240 px (Personalizável)'],
        ['Processador', (hw.processador && hw.processador.nome) || 'Intel Core i5-10400 (6N/12T)'],
        ['Bomba / Fans', '2900 RPM · 2× 120mm ARGB Pretas']
      ],
      corDestaque: 0x38bdf8,
      focoRaio: 3.4,
      focoTheta: -1.48,
      focoPhi: 1.44
    });

    // =========================================================================
    // 2.4. PLACA-MÃE GIGABYTE H510M K V2 (VRM 3D + CAPACITORES + CABOS TRANÇADOS) + 2x HYPERX PREDATOR + PATRIOT P300 + RX 550
    // =========================================================================
    const mbX = 0.50;
    const pcbTexV = criarTexPlacaMaeVertical(hw);
    const matPcbV = new THREE.MeshStandardMaterial({ map: pcbTexV, metalness: 0.14, roughness: 0.62, envMapIntensity: 0.20 });
    const pcbMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.10, 3.88, 3.52),
      [matChassiPreto, matPcbV, matChassiPreto, matChassiPreto, matChassiPreto, matChassiPreto]
    );
    pcbMesh.position.set(mbX, 2.98, -0.82);
    pcbMesh.receiveShadow = true;
    caseGroup.add(pcbMesh);

    // Componentes 3D reais da Gigabyte H510M K V2: Dissipador VRM alumínio, 6 bobinas R47, 8 capacitores sólidos e cabo EPS 8P!
    const vrmGroup = new THREE.Group();
    const vrmSink = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.32, 0.34), matMetalEscuro);
    vrmSink.position.set(mbX - 0.16, 3.72, -2.08);
    vrmGroup.add(vrmSink);
    for (let i = 0; i < 6; i++) {
      const choke = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.14), matMetalEscuro);
      choke.position.set(mbX - 0.10, 3.22 + i * 0.19, -1.80);
      vrmGroup.add(choke);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.12, 12), matPrataEscovado);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(mbX - 0.10, 3.22 + i * 0.19, -1.62);
      vrmGroup.add(cap);
    }
    // Conector CPU EPS 8-pinos + cabo preto trançado subindo atrás da bandeja
    const epsPlug = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.22, 0.32), matPlasticoPreto);
    epsPlug.position.set(mbX - 0.14, 4.72, -2.05);
    vrmGroup.add(epsPlug);
    vrmGroup.add(criarCaboCurvado([[mbX - 0.16, 4.76, -2.05], [mbX - 0.18, 4.98, -2.08], [mbX + 0.18, 5.05, -2.02]], 0.068, matCaboPreto));
    caseGroup.add(vrmGroup);

    // 2x Memória RAM HyperX Predator DDR4 8GB 2400MHz Preto (HX424C12PB3/8) — Silhueta Denteada Real em Alumínio Preto + Logo HX!
    const ramTexPredator = criarTexPredatorRam();
    const matPredatorAlum = new THREE.MeshStandardMaterial({ color: 0x05070a, metalness: 0.56, roughness: 0.36, envMapIntensity: 0.32 });
    const matPredatorFace = new THREE.MeshStandardMaterial({ map: ramTexPredator, metalness: 0.40, roughness: 0.42, envMapIntensity: 0.28 });

    // Perfil extrudado característico das aletas angulares da HyperX Predator
    const ramCrestShape = new THREE.Shape();
    ramCrestShape.moveTo(-0.78, 0);
    ramCrestShape.lineTo(-0.78, 0.10);
    ramCrestShape.lineTo(-0.56, 0.15);
    ramCrestShape.lineTo(-0.46, 0.08);
    ramCrestShape.lineTo(-0.28, 0.16);
    ramCrestShape.lineTo(0.28, 0.16);
    ramCrestShape.lineTo(0.46, 0.08);
    ramCrestShape.lineTo(0.56, 0.15);
    ramCrestShape.lineTo(0.78, 0.10);
    ramCrestShape.lineTo(0.78, 0);
    ramCrestShape.closePath();
    const ramCrestGeo = new THREE.ExtrudeGeometry(ramCrestShape, { depth: 0.11, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1 });
    ramCrestGeo.translate(0, 0, -0.055);

    const ramSlots = (hw.slots_ram && hw.slots_ram.slots) || [
      { slot: 'Slot 1 (DIMM A0)', capacidade: '8 GB', velocidade: '2400 MHz', marca: 'HyperX Predator', part_number: 'HX424C12PB3/8', status: 'ocupado' },
      { slot: 'Slot 2 (DIMM B0)', capacidade: '8 GB', velocidade: '2400 MHz', marca: 'HyperX Predator', part_number: 'HX424C12PB3/8', status: 'ocupado' }
    ];
    ramSlots.forEach((sl, idx) => {
      const rg = new THREE.Group();
      rg.position.set(mbX - 0.28, 3.68, -0.18 + idx * 0.28);
      // Trava plástica DIMM na base do slot
      [-0.84, 0.84].forEach(ly => {
        const latch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.13), matPlasticoPreto);
        latch.position.set(0.14, ly, 0);
        rg.add(latch);
      });
      // Corpo principal preto fosco com serigrafia vertical HD HYPERX PREDATOR nas faces largas (+Z/-Z) e lombada limpa (-X)
      const rBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 1.56, 0.105),
        [matPredatorAlum, matPredatorAlum, matPredatorAlum, matPredatorAlum, matPredatorFace, matPredatorFace]
      );
      rBody.castShadow = true;
      rg.add(rBody);
      // Crista angular denteada HyperX Predator saindo na borda externa (-X) + emblema cromado central "HX"
      const crest = new THREE.Mesh(ramCrestGeo, matPredatorAlum);
      crest.rotation.z = Math.PI / 2;
      crest.position.set(-0.20, 0, 0);
      rg.add(crest);
      const hxBadge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.125), matPrataEscovado);
      hxBadge.position.set(-0.345, 0, 0);
      rg.add(hxBadge);
      caseGroup.add(rg);
      registrarPeca(rg, {
        id: idx === 0 ? 'ram_a' : 'ram_b',
        categoria: 'Memória RAM DDR4 · Dual Channel (16 GB)',
        titulo: (sl.slot || ('Slot ' + (idx + 1))) + ' — HyperX Predator 8 GB',
        status: 'ocupado',
        descricao: 'Módulo HyperX Predator DDR4 8GB 2400MHz CL12 com dissipador angular em alumínio preto fosco (HX424C12PB3/8) em Dual Channel.',
        specs: [
          ['Modelo', 'HyperX Predator Preto (HX424C12PB3/8)'],
          ['Capacidade / Freq.', (sl.capacidade || '8 GB') + ' · ' + (sl.velocidade || '2400 MHz')],
          ['Total no PC', '16 GB DDR4 Dual Channel']
        ],
        corDestaque: 0x94a3b8,
        focoRaio: 3.6,
        focoTheta: -1.48,
        focoPhi: 1.42
      });
    });

    // Conector ATX 24 Pinos + Fita de 6 cabos pretos trançados com 2 pentes organizadores indo ao passa-cabo!
    const atx24 = new THREE.Group();
    atx24.position.set(mbX - 0.18, 3.68, 0.65);
    const a24b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.24, 0.22), matPlasticoPreto);
    atx24.add(a24b);
    for (let s = 0; s < 6; s++) {
      const sy = -0.45 + s * 0.18;
      atx24.add(criarCaboCurvado([[-0.08, sy, 0.02], [-0.26, sy, 0.18], [-0.14, sy, 0.34], [0.24, sy, 0.34]], 0.032, matCaboPreto));
    }
    // Pente organizador no meio da curva dos cabos ATX 24P
    const atxComb = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.16, 0.06), matMetalEscuro);
    atxComb.position.set(-0.22, 0, 0.24);
    atxComb.rotation.y = 0.55;
    atx24.add(atxComb);
    caseGroup.add(atx24);
    registrarPeca(atx24, {
      id: 'atx_24p',
      categoria: 'Alimentação Principal',
      titulo: 'Conector ATX 24 Pinos (Cabos Trançados)',
      status: 'ocupado',
      descricao: 'Cabo principal de 24 pinos com pente organizador vindo da fonte ATX na câmara traseira do gabinete.',
      specs: [['Pinagem', '24 Pinos'], ['Status', 'Conectado']],
      corDestaque: 0x10b981,
      focoRaio: 3.6,
      focoTheta: -1.48,
      focoPhi: 1.42
    });

    // SSD M.2 NVMe Patriot P300 256GB (P300P256GM28 — Etiqueta HD Preto/Vermelho + Contatos Ouro + Parafuso Standoff!)
    const nvmeG = new THREE.Group();
    nvmeG.position.set(mbX - 0.10, 2.74, -1.18);
    const nvmeTex = criarTexPatriotP300();
    const nvmeB = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.32, 1.18),
      [matPlasticoPreto, new THREE.MeshStandardMaterial({ map: nvmeTex, roughness: 0.38, metalness: 0.18 }), matPlasticoPreto, matPlasticoPreto, matPlasticoPreto, matPlasticoPreto]
    );
    nvmeG.add(nvmeB);
    // Conector M.2 preto na extremidade direita + filete dourado + parafuso prata na esquerda
    const m2Slot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.14), matPlasticoPreto);
    m2Slot.position.set(0.02, 0, 0.62);
    nvmeG.add(m2Slot);
    const m2Gold = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.28, 0.06), matOuro);
    m2Gold.position.set(-0.005, 0, 0.54);
    nvmeG.add(m2Gold);
    const m2Screw = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.06, 12), matPrataEscovado);
    m2Screw.rotation.z = Math.PI / 2;
    m2Screw.position.set(-0.035, 0, -0.58);
    nvmeG.add(m2Screw);
    const ssdLedMat = new THREE.MeshStandardMaterial({ color: 0xf87171, emissive: 0xef4444, emissiveIntensity: 0.95 });
    anim.ssdLedMat = ssdLedMat;
    const ssdLed = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.05), ssdLedMat);
    ssdLed.position.set(-0.04, 0.10, 0.44);
    nvmeG.add(ssdLed);
    caseGroup.add(nvmeG);
    registrarPeca(nvmeG, {
      id: 'm2_nvme',
      categoria: 'Armazenamento Principal · M.2 NVMe',
      titulo: 'SSD Patriot P300 256GB NVMe (P300P256GM28)',
      status: 'ocupado',
      descricao: 'SSD M.2 2280 Patriot P300 PCIe Gen3 x4 NVMe com etiqueta preta/vermelha instalado logo acima da RX 550.',
      specs: [['Modelo', 'Patriot P300 (P300P256GM28)'], ['Capacidade', '256 GB · M.2 2280'], ['Interface', 'PCIe Gen3 x4 NVMe']],
      corDestaque: 0xef4444,
      focoRaio: 3.5,
      focoTheta: -1.48,
      focoPhi: 1.42
    });

    // GPU AMD Radeon RX 550 4GB GDDR5 128-bit (Afox / Mougol — PCB Preto HD + Dissipador 18 Aletas + Carenagem Vazada c/ Fan Real!)
    const gpuG = new THREE.Group();
    gpuG.position.set(-0.34, 2.18, -1.32);

    const matGpuTopPcb = new THREE.MeshStandardMaterial({ map: criarTexGpuBackPcb(), metalness: 0.14, roughness: 0.60, envMapIntensity: 0.18 });
    const matGpuSide = new THREE.MeshStandardMaterial({ map: criarTexGpuLateral(), metalness: 0.22, roughness: 0.48, envMapIntensity: 0.22 });
    const matGpuBlackShroud = new THREE.MeshStandardMaterial({ color: 0x040508, metalness: 0.20, roughness: 0.52, envMapIntensity: 0.20 });
    const matGpuFinAlum = new THREE.MeshStandardMaterial({ color: 0x262d38, metalness: 0.78, roughness: 0.34, envMapIntensity: 0.55 });
    const matRadeonAccent = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0xb91c1c, emissiveIntensity: 0.55, roughness: 0.30 });

    // Placa PCB superior preta carbono HD + 4 parafusos cromados em relevo atrás do chip + contatos PCIe ouro
    const gpuPcb = new THREE.Mesh(
      new THREE.BoxGeometry(1.56, 0.065, 2.38),
      [matChassiPreto, matChassiPreto, matGpuTopPcb, matChassiPreto, matChassiPreto, matChassiPreto]
    );
    gpuPcb.position.y = 0.14;
    gpuPcb.castShadow = true;
    gpuG.add(gpuPcb);

    [[-0.14, -0.26], [0.14, -0.26], [-0.14, 0.26], [0.14, 0.26]].forEach(([sx, sz]) => {
      const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 10), matPrataEscovado);
      sc.position.set(sx, 0.185, sz);
      gpuG.add(sc);
    });
    const pcieFingers = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.32), matOuro);
    pcieFingers.position.set(0.80, 0.12, 0.12);
    gpuG.add(pcieFingers);

    // 18 Aletas individuais de alumínio escuro anodizado (visíveis pelo recorte circular do fan e pelas laterais!)
    for (let f = 0; f < 18; f++) {
      const fz = -1.04 + f * 0.122;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.19, 0.022), matGpuFinAlum);
      fin.position.set(0, 0.01, fz);
      gpuG.add(fin);
    }

    // Parede lateral esquerda da carenagem voltada para o vidro do aquário com logotipo "RADEON RX 550 · 4GB GDDR5"!
    const gpuSidePlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.34, 2.38),
      [matGpuBlackShroud, matGpuSide, matGpuBlackShroud, matGpuBlackShroud, matGpuBlackShroud, matGpuBlackShroud]
    );
    gpuSidePlate.position.set(-0.77, -0.04, 0);
    gpuSidePlate.castShadow = true;
    gpuG.add(gpuSidePlate);

    // Frente e traseira fechadas da carenagem preta
    const gpuFrontCap = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.34, 0.06), matGpuBlackShroud);
    gpuFrontCap.position.set(0, -0.04, 1.17);
    gpuG.add(gpuFrontCap);

    // Carenagem inferior esculpida com RECORTADO CIRCULAR REAL para a ventoinha (ExtrudeGeometry + Path.absarc!)
    const shroudShape = new THREE.Shape();
    const sw = 0.78, sd = 1.19, sc = 0.09;
    shroudShape.moveTo(-sw + sc, -sd); shroudShape.lineTo(sw - sc, -sd); shroudShape.lineTo(sw, -sd + sc);
    shroudShape.lineTo(sw, sd - sc); shroudShape.lineTo(sw - sc, sd); shroudShape.lineTo(-sw + sc, sd);
    shroudShape.lineTo(-sw, sd - sc); shroudShape.lineTo(-sw, -sd + sc); shroudShape.closePath();
    const fanCut = new THREE.Path();
    fanCut.absarc(0, 0.04, 0.56, 0, Math.PI * 2, true);
    shroudShape.holes.push(fanCut);
    const shroudGeo = new THREE.ExtrudeGeometry(shroudShape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.018, bevelSegments: 2 });
    const gpuShroud = new THREE.Mesh(shroudGeo, matGpuBlackShroud);
    gpuShroud.rotation.x = Math.PI / 2;
    gpuShroud.position.y = -0.10;
    gpuShroud.castShadow = true;
    gpuG.add(gpuShroud);

    // Aro fino vermelho Radeon contornando a abertura circular do fan
    const fanTrimRing = new THREE.Mesh(new THREE.TorusGeometry(0.57, 0.016, 8, 30), matRadeonAccent);
    fanTrimRing.rotation.x = Math.PI / 2;
    fanTrimRing.position.set(0, -0.272, 0.04);
    gpuG.add(fanTrimRing);

    // Ventoinha única central giratória da RX 550 (9 pás pretas curvas dentro do recorte + cubo vermelho/preto!)
    const gpuFan = new THREE.Group();
    gpuFan.position.set(0, -0.18, 0.04);
    const gfHub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.07, 20), matChassiPreto);
    gpuFan.add(gfHub);
    const gfSticker = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.078, 18), matRadeonAccent);
    gpuFan.add(gfSticker);
    for (let b = 0; b < 9; b++) {
      const bw = new THREE.Group();
      bw.rotation.y = (b / 9) * Math.PI * 2;
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.13), matPlasticoPreto);
      bl.position.set(0.33, 0, 0);
      bl.rotation.x = 0.42;
      bw.add(bl);
      gpuFan.add(bw);
    }
    gpuG.add(gpuFan);
    anim.gpuFan = gpuFan;

    caseGroup.add(gpuG);
    slotsGlb.gpu = gpuG;
    registrarPeca(gpuG, {
      id: 'pcie_x16',
      categoria: 'Placa de Vídeo Dedicada · PCIe x16',
      titulo: 'AMD Radeon™ RX 550 4GB GDDR5 (Afox / Mougol)',
      status: 'ocupado',
      descricao: 'GPU dedicada compacta single-fan 4GB GDDR5 128-bit em carenagem preta fosca com dissipador de alumínio aletado e ventoinha ativa.',
      specs: [
        ['Modelo', 'AMD Radeon RX 550 (Afox / Mougol)'],
        ['VRAM / Bus', '4 GB GDDR5 · 128-bit'],
        ['Barramento', 'PCI Express 3.0 x16'],
        ['Saídas', 'HDMI · DVI · DisplayPort']
      ],
      corDestaque: 0xf43f5e,
      focoRaio: 4.5,
      focoTheta: -1.25,
      focoPhi: 1.25
    });

    // HD SATA 3.5" 500GB Desktop na câmara traseira (carcaça preta + tampa escovada c/ 6 parafusos Torx + etiqueta + cabo SATA vermelho)
    const hddG = new THREE.Group();
    hddG.position.set(1.22, 1.05, 1.05);
    const hddBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.44, 2.00), matChassiPreto);
    hddG.add(hddBody);
    const texHdd = criarLabelTex('SATA III 3.5"', '500GB · 7200 RPM', '#e2e8f0', '#0f172a', '#475569', '#94a3b8');
    const hddTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 1.32, 1.88),
      [matPrataEscovado, new THREE.MeshStandardMaterial({ map: texHdd, metalness: 0.35, roughness: 0.4 }), matPrataEscovado, matPrataEscovado, matPrataEscovado, matPrataEscovado]
    );
    hddTop.position.x = -0.22;
    hddG.add(hddTop);
    [[-0.54, -0.78], [0.54, -0.78], [-0.54, 0], [0.54, 0], [-0.54, 0.78], [0.54, 0.78]].forEach(([hy, hz]) => {
      const ts = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.04, 8), matMetalEscuro);
      ts.rotation.z = Math.PI / 2;
      ts.position.set(-0.24, hy, hz);
      hddG.add(ts);
    });
    const sataPlug = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.24), matPlasticoPreto);
    sataPlug.position.set(-0.08, 0.22, -1.04);
    hddG.add(sataPlug);
    const sataCable = criarCaboCurvado([[1.14, 1.27, 0.02], [0.76, 1.35, 0.28], [0.38, 1.48, 0.25]], 0.042, new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.48 }));
    caseGroup.add(sataCable);
    caseGroup.add(hddG);
    registrarPeca(hddG, {
      id: 'hdd_sata_35',
      categoria: 'Armazenamento Secundário · SATA 0',
      titulo: 'HD SATA 3.5" 500GB Desktop (Cabo SATA)',
      status: 'ocupado',
      descricao: 'Disco rígido 3.5" de 500GB montado na baia interna da câmara traseira do Rhino GB1796, conectado à porta SATA 0 (6Gb/s).',
      specs: [['Formato', 'HD Desktop 3.5" SATA III'], ['Conexão', 'Porta SATA 0 (Cabo SATA)'], ['Capacidade', '500 GB']],
      corDestaque: 0x10b981,
      focoRaio: 4.2,
      focoTheta: 0.85,
      focoPhi: 1.35
    });

    // Slot PCIe x1 LIVRE (abaixo da RX 550)
    const pcie1G = new THREE.Group();
    pcie1G.position.set(mbX - 0.12, 1.56, -1.48);
    const p1b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.78), matPlasticoPreto);
    pcie1G.add(p1b);
    const matP1Pulse = matLedCiano.clone();
    anim.freePulseMats.push(matP1Pulse);
    const p1Rim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.80), matP1Pulse);
    p1Rim.position.x = -0.09;
    pcie1G.add(p1Rim);
    caseGroup.add(pcie1G);
    registrarPeca(pcie1G, {
      id: 'pcie_x1',
      categoria: 'Slot de Expansão · Livre p/ Upgrade',
      titulo: 'PCIe 3.0 x1 [DISPONÍVEL]',
      status: 'livre',
      descricao: 'Slot livre abaixo da placa de vídeo, pronto para placa Wi-Fi 6E, captura ou som dedicada.',
      specs: [['Barramento', 'PCIe 3.0 x1'], ['Sugestão', 'Placa Wi-Fi 6 / Captura']],
      corDestaque: 0x38bdf8,
      focoRaio: 3.4,
      focoTheta: -1.48,
      focoPhi: 1.48
    });

    // Bateria CMOS CR2032
    const cmosG = new THREE.Group();
    cmosG.position.set(mbX - 0.08, 1.58, -0.58);
    const cmosDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.07, 20), matPrataEscovado);
    cmosDisc.rotation.z = Math.PI / 2;
    cmosG.add(cmosDisc);
    caseGroup.add(cmosG);
    registrarPeca(cmosG, {
      id: 'cmos_bat',
      categoria: 'Energia BIOS / RTC',
      titulo: 'Bateria CMOS CR2032 (3V)',
      status: 'ocupado',
      descricao: 'Mantém configurações da BIOS F5b e relógio RTC salvos sem energia.',
      specs: [['Modelo', 'CR2032 3V'], ['BIOS', (hw.placa_mae && hw.placa_mae.bios) || 'F5b']],
      corDestaque: 0x94a3b8,
      focoRaio: 3.2,
      focoTheta: -1.48,
      focoPhi: 1.48
    });

    // Chipset Intel H510 (Dissipador aletado em alumínio escovado escuro Gigabyte à direita da GPU)
    const csG = new THREE.Group();
    csG.position.set(mbX - 0.14, 2.25, 0.35);
    const csTex = criarLabelTex('GIGABYTE', 'INTEL H510', '#12161f', '#e2e8f0', '#94a3b8', '#334155');
    const csBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.72, 0.72),
      [matMetalEscuro, new THREE.MeshStandardMaterial({ map: csTex, metalness: 0.65, roughness: 0.32 }), matMetalEscuro, matMetalEscuro, matMetalEscuro, matMetalEscuro]
    );
    csG.add(csBase);
    for (let cf = 0; cf < 5; cf++) {
      const cFin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.035, 0.68), matPrataEscovado);
      cFin.position.set(-0.11, -0.26 + cf * 0.13, 0);
      csG.add(cFin);
    }
    caseGroup.add(csG);
    registrarPeca(csG, {
      id: 'chipset_h510',
      categoria: 'Controlador da Placa-Mãe',
      titulo: 'Chipset Intel® H510 Express',
      status: 'ocupado',
      descricao: 'Gerencia portas SATA 6Gb/s, USB 3.2/2.0, áudio Realtek e rede Gigabit.',
      specs: [['Placa-Mãe', 'Gigabyte H510M K V2'], ['BIOS', (hw.placa_mae && hw.placa_mae.bios) || 'F5b']],
      corDestaque: 0x38bdf8,
      focoRaio: 3.5,
      focoTheta: -1.48,
      focoPhi: 1.45
    });

    // 4x Portas SATA (SATA 0 ocupado HDD Seagate + SATA 1/2/3 livres)
    const sataGroup = new THREE.Group();
    sataGroup.position.set(mbX - 0.14, 1.45, 0.42);
    for (let i = 0; i < 4; i++) {
      const ocup = i === 0;
      const mRim = ocup ? matLedVerde : matLedCiano.clone();
      if (!ocup) anim.freePulseMats.push(mRim);
      const sb = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.32), matPlasticoPreto);
      sb.position.set(0, (i < 2 ? 0.14 : -0.14), (i % 2 === 0 ? -0.20 : 0.20));
      sataGroup.add(sb);
      const sr = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.34), mRim);
      sr.position.set(-0.09, sb.position.y, sb.position.z);
      sataGroup.add(sr);
    }
    caseGroup.add(sataGroup);
    registrarPeca(sataGroup, {
      id: 'portas_sata',
      categoria: 'Armazenamento · 4x SATA 6Gb/s',
      titulo: 'Portas SATA (1 Ocupada · 3 Livres)',
      status: 'ocupado',
      descricao: 'SATA 0 conectada ao HDD Seagate Barracuda 500GB; portas SATA 1, 2 e 3 livres para expansão de SSDs.',
      specs: [['SATA 0', '● Seagate Barracuda 500GB HDD'], ['SATA 1 / 2 / 3', '○ 3 Portas Livres p/ SSD']],
      corDestaque: 0x10b981,
      focoRaio: 3.5,
      focoTheta: -1.48,
      focoPhi: 1.48
    });

    // Headers Inferiores (F_AUDIO, F_USB1, F_USB30 livre, F_PANEL)
    const hdrG = new THREE.Group();
    hdrG.position.set(mbX - 0.10, 1.15, -0.82);
    [
      { z: -1.25, w: 0.42, ocup: true },
      { z: -0.72, w: 0.42, ocup: true },
      { z: -0.10, w: 0.62, ocup: false }, // F_USB30 livre
      { z:  0.65, w: 0.68, ocup: true }   // F_PANEL
    ].forEach(h => {
      const hb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, h.w), h.ocup ? matPlasticoPreto : new THREE.MeshStandardMaterial({ color: 0x0369a1 }));
      hb.position.set(0, 0, h.z);
      hdrG.add(hb);
      const hm = h.ocup ? matLedVerde : matLedCiano.clone();
      if (!h.ocup) anim.freePulseMats.push(hm);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, h.w), hm);
      hl.position.set(-0.08, 0, h.z);
      hdrG.add(hl);
    });
    caseGroup.add(hdrG);
    registrarPeca(hdrG, {
      id: 'headers_inf',
      categoria: 'Conectores Internos da Placa-Mãe',
      titulo: 'Headers Inferiores (F_AUDIO · F_USB · F_PANEL)',
      status: 'ocupado',
      descricao: 'Painel frontal, áudio HD e USB 2.0 conectados. Header F_USB30 (19P) livre para upgrade.',
      specs: [['F_PANEL / F_AUDIO / F_USB1', '● Conectados'], ['F_USB30 (19P) / TPM', '○ Livres']],
      corDestaque: 0x38bdf8,
      focoRaio: 3.8,
      focoTheta: -1.48,
      focoPhi: 1.50
    });

    // =========================================================================
    // 2.5. PAINEL TRASEIRO REAL (z = -2.81) + ESPELHO I/O + FONTE + CABOS 3D!
    // =========================================================================
    const rearZ = -cD / 2 - 0.02;

    // Espelho Metálico Prata da Placa-Mãe (exatamente como no vídeo 00:14!)
    const ioPlate = new THREE.Mesh(new THREE.BoxGeometry(0.84, 2.38, 0.06), matPrataEscovado);
    ioPlate.position.set(0.18, 3.68, rearZ);
    caseGroup.add(ioPlate);

    // Bloco 1 Traseiro: PS/2 + VGA + HDMI MB (Livres — abertas)
    const ioLegG = new THREE.Group();
    ioLegG.position.set(0.18, 4.52, rearZ - 0.04);
    const ps2 = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.08, 16), new THREE.MeshStandardMaterial({ color: 0x7c3aed }));
    ps2.rotation.x = Math.PI / 2;
    ps2.position.set(-0.18, 0.14, 0);
    ioLegG.add(ps2);
    const vga = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), new THREE.MeshStandardMaterial({ color: 0x1d4ed8 }));
    vga.position.set(0.14, 0.14, 0);
    ioLegG.add(vga);
    const hdmiMb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.08), matPlasticoPreto);
    hdmiMb.position.set(0, -0.10, 0);
    ioLegG.add(hdmiMb);
    caseGroup.add(ioLegG);
    registrarPeca(ioLegG, {
      id: 'io_legado_video',
      categoria: 'Painel Traseiro I/O · Placa-Mãe',
      titulo: 'PS/2 Combo + VGA + HDMI Integrado',
      status: 'livre',
      descricao: 'Saídas de vídeo integradas da placa-mãe e porta PS/2 livres (vídeo principal usa a RX 550).',
      specs: [['PS/2 / VGA / HDMI MB', '○ Todas Livres']],
      corDestaque: 0x38bdf8,
      focoRaio: 4.2,
      focoTheta: Math.PI + 0.18,
      focoPhi: 1.32
    });

    // Bloco 2 Traseiro: Rede Gigabit RJ-45 (LED verde + laranja piscando!) + 2x USB 3.2 Azuis + Cabos Plugados!
    const ioNetG = new THREE.Group();
    ioNetG.position.set(0.18, 3.85, rearZ - 0.04);
    const rjPort = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 0.08), matPlasticoPreto);
    rjPort.position.set(0.16, 0.12, 0);
    ioNetG.add(rjPort);

    // LED Verde LINK + LED Laranja ACT (igual ao brilho laranja visto em 00:14 do vídeo!)
    const ledLink = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.09), matLedVerde);
    ledLink.position.set(0.05, 0.28, -0.02);
    ioNetG.add(ledLink);
    const rjActMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xf59e0b, emissiveIntensity: 1.35 });
    anim.rj45ActMat = rjActMat;
    const ledAct = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.09), rjActMat);
    ledAct.position.set(0.28, 0.28, -0.02);
    ioNetG.add(ledAct);

    // Plug & Cabo Ethernet curvando atrás da mesa
    const plugLan = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.20, 0.36), matChassiPreto);
    plugLan.position.set(0.16, 0.12, -0.18);
    ioNetG.add(plugLan);
    ioNetG.add(criarCaboCurvado([[0.16, 0.12, -0.34], [0.22, -0.35, -1.25], [0.05, -2.5, -1.85], [-0.4, -3.9, -1.75]], 0.048, matCaboPreto));

    // 2x USB 3.2 Azuis com cabos plugados
    [-0.18, -0.18].forEach((ux, i) => {
      const uy = i === 0 ? 0.18 : -0.08;
      const u3 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.08), new THREE.MeshStandardMaterial({ color: 0x0284c7 }));
      u3.position.set(ux, uy, 0);
      ioNetG.add(u3);
      const p3 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 0.32), matChassiPreto);
      p3.position.set(ux, uy, -0.16);
      ioNetG.add(p3);
    });
    ioNetG.add(criarCaboCurvado([[-0.18, 0.18, -0.30], [-0.45, -0.25, -1.15], [-0.85, -2.4, -1.75], [-1.3, -3.9, -1.6]], 0.036, matCaboPreto));
    caseGroup.add(ioNetG);
    registrarPeca(ioNetG, {
      id: 'io_rj45_usb3',
      categoria: 'Painel Traseiro I/O · Rede & USB 3.2',
      titulo: 'Rede Gigabit RJ-45 (1 Gbps) + 2x USB 3.2',
      status: 'ocupado',
      descricao: 'Cabo Ethernet Realtek GbE plugado (LED âmbar pisca com o tráfego de rede ao vivo) e 2 portas USB 3.2 ocupadas.',
      specs: [['Ethernet', 'Realtek PCIe GbE · 1.0 Gbps'], ['USB 3.2 #1 e #2', '● Ambas Ocupadas']],
      corDestaque: 0x10b981,
      focoRaio: 4.4,
      focoTheta: Math.PI + 0.18,
      focoPhi: 1.32
    });

    // Bloco 3 Traseiro: 4x USB 2.0 (Teclado, Mouse, WebCam, Bluetooth) + cabos
    const ioUsb2G = new THREE.Group();
    ioUsb2G.position.set(0.18, 3.26, rearZ - 0.04);
    [[-0.18, 0.12], [0.16, 0.12], [-0.18, -0.10], [0.16, -0.10]].forEach(([ux, uy], i) => {
      const pu = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.11, 0.30), matChassiPreto);
      pu.position.set(ux, uy, -0.14);
      ioUsb2G.add(pu);
      if (i < 3) {
        ioUsb2G.add(criarCaboCurvado([[ux, uy, -0.28], [ux - 0.35 - i * 0.15, uy - 0.55, -1.05], [ux - 0.9, -2.2, -1.55], [-2.2, -3.3, -1.4]], 0.03, matCaboPreto));
      }
    });
    caseGroup.add(ioUsb2G);
    registrarPeca(ioUsb2G, {
      id: 'io_usb2',
      categoria: 'Painel Traseiro I/O · Periféricos',
      titulo: '4x Portas USB 2.0 (Todas Ocupadas)',
      status: 'ocupado',
      descricao: 'Conectando Teclado USB, Mouse USB, WebCam HD e Adaptador Bluetooth.',
      specs: [['USB #1 / #2', '⌨️ Teclado · 🖱️ Mouse'], ['USB #3 / #4', '📷 WebCam HD · 🎧 Bluetooth']],
      corDestaque: 0x10b981,
      focoRaio: 4.2,
      focoTheta: Math.PI + 0.18,
      focoPhi: 1.35
    });

    // Bloco 4 Traseiro: 3x Jacks Áudio HD P2 (Azul livre, Verde ocupado, Rosa ocupado)
    const ioAudG = new THREE.Group();
    ioAudG.position.set(0.18, 2.75, rearZ - 0.04);
    [
      { x: -0.22, cor: 0x0284c7, ocup: false },
      { x:  0.00, cor: 0x10b981, ocup: true  },
      { x:  0.22, cor: 0xf43f5e, ocup: true  }
    ].forEach(jk => {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 16), new THREE.MeshStandardMaterial({ color: jk.cor, emissive: jk.cor, emissiveIntensity: jk.ocup ? 0.5 : 0.25 }));
      r.rotation.x = Math.PI / 2;
      r.position.set(jk.x, 0, 0);
      ioAudG.add(r);
      if (jk.ocup) {
        const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 12), matChassiPreto);
        plug.rotation.x = Math.PI / 2;
        plug.position.set(jk.x, 0, -0.14);
        ioAudG.add(plug);
      }
    });
    caseGroup.add(ioAudG);
    registrarPeca(ioAudG, {
      id: 'io_audio',
      categoria: 'Painel Traseiro I/O · Áudio HD',
      titulo: '3x Jacks P2 (Verde & Rosa Conectados)',
      status: 'ocupado',
      descricao: 'Caixas de som / fone no jack Verde, microfone no jack Rosa e entrada de linha Azul livre.',
      specs: [['Verde / Rosa', '● Som & Microfone Conectados'], ['Azul', '○ Line-In Livre']],
      corDestaque: 0x10b981,
      focoRaio: 4.0,
      focoTheta: Math.PI + 0.18,
      focoPhi: 1.38
    });

    // Saídas Traseiras da GPU RX 550 (HDMI plugado com cabo + DisplayPort livre em ciano!)
    const gpuRearG = new THREE.Group();
    gpuRearG.position.set(-0.42, 2.18, rearZ - 0.02);
    const gpuPlate = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.36, 0.06), matPrataEscovado);
    gpuRearG.add(gpuPlate);

    // HDMI Principal (plugado + cabo curvando para o monitor central)
    const hdmiPlug = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.44), matChassiPreto);
    hdmiPlug.position.set(-0.28, 0, -0.22);
    gpuRearG.add(hdmiPlug);
    const hdmiLed = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.06), matLedVerde);
    hdmiLed.position.set(-0.28, 0.12, -0.04);
    gpuRearG.add(hdmiLed);
    gpuRearG.add(criarCaboCurvado([[-0.28, 0, -0.42], [-0.9, -0.15, -1.35], [-2.5, -0.35, -1.95], [-5.2, 0.35, -2.4]], 0.055, matCaboPreto));

    // DisplayPort / DVI (Livre em ciano)
    const dpPort = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), matPlasticoPreto);
    dpPort.position.set(0.30, 0, -0.02);
    gpuRearG.add(dpPort);
    const matDpPulse = matLedCiano.clone();
    anim.freePulseMats.push(matDpPulse);
    const dpFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.04), matDpPulse);
    dpFrame.position.set(0.30, 0, -0.01);
    gpuRearG.add(dpFrame);
    caseGroup.add(gpuRearG);
    registrarPeca(gpuRearG, {
      id: 'io_gpu_saidas',
      categoria: 'Saídas de Vídeo · AMD Radeon RX 550',
      titulo: 'HDMI Principal (Conectado) + DisplayPort (Livre)',
      status: 'ocupado',
      descricao: 'Cabo HDMI conectado ao monitor principal; saída DisplayPort/DVI disponível ao lado.',
      specs: [['HDMI Principal', '● Monitor 1920x1080 60Hz'], ['DisplayPort / DVI', '○ Livre p/ Expansão']],
      corDestaque: 0x10b981,
      focoRaio: 4.3,
      focoTheta: Math.PI + 0.18,
      focoPhi: 1.38
    });

    // Fonte ATX na Câmara Traseira Direita + Cabo de Força AC Plugado (igual ao vídeo 00:15!)
    const psuG = new THREE.Group();
    psuG.position.set(1.26, 1.55, rearZ - 0.03);
    const psuPlate = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.82, 0.08), matMetalEscuro);
    psuG.add(psuPlate);
    const psuMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.85), matMalha);
    psuMesh.rotation.y = Math.PI;
    psuMesh.position.set(0, 0.32, -0.046);
    psuG.add(psuMesh);
    const acPlug = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.56), matChassiPreto);
    acPlug.position.set(0.18, -0.45, -0.28);
    psuG.add(acPlug);
    psuG.add(criarCaboCurvado([[0.18, -0.45, -0.54], [0.35, -0.85, -1.45], [0.45, -1.65, -2.0]], 0.072, matCaboPreto));
    caseGroup.add(psuG);
    registrarPeca(psuG, {
      id: 'fonte_atx',
      categoria: 'Energia · Câmara Traseira (Dual-Chamber)',
      titulo: 'Fonte ATX + Cabo de Força AC',
      status: 'ocupado',
      descricao: 'Fonte posicionada na câmara lateral direita do gabinete Aquário alimentando ATX 24P, EPS 8P, GPU e fans ARGB.',
      specs: [['Cabo AC', '● Conectado à Rede Elétrica'], ['Layout', 'Câmara Traseira Isolada']],
      corDestaque: 0x10b981,
      focoRaio: 4.5,
      focoTheta: Math.PI + 0.12,
      focoPhi: 1.38
    });

    // Hitbox discreta do Gabinete inteiro para o 1-clique na vista "Setup (Mesa)" dar zoom no Aquário!
    const caseHitbox = new THREE.Mesh(
      new THREE.BoxGeometry(cW + 0.1, cH + 0.1, cD + 0.1),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    caseHitbox.position.set(0, cH / 2 + 0.16, 0);
    caseHitbox.userData.pecaId = '__gabinete_atalho__';
    caseGroup.add(caseHitbox);

    // =========================================================================
    // 3. CÂMERA ORBITAL SUAVE (4 VISTAS + ZOOM + MOBILE RESPONSIVO)
    // =========================================================================
    const PRESETS = {
      setup:           { theta: -0.18,           phi: 1.18, radius: 23.4, target: new THREE.Vector3(0.55, 2.35, -0.35) },
      gabinete:        { theta: -0.78,           phi: 1.24, radius: 9.8,  target: new THREE.Vector3(8.1,  2.95,  0.35) },
      placa_mae:       { theta: -1.18,           phi: 1.38, radius: 5.4,  target: new THREE.Vector3(8.52, 2.75, -0.30) },
      painel_traseiro: { theta: Math.PI - 0.22,  phi: 1.32, radius: 8.2,  target: new THREE.Vector3(8.35, 3.05, -2.55) }
    };

    function raioResp(baseR) {
      const asp = camera.aspect || 1.6;
      return asp < 1.15 ? baseR * Math.min(2.15, 1.38 / Math.max(0.50, asp)) : baseR;
    }

    const p0 = PRESETS[aba] || PRESETS.setup;
    const camState = {
      theta: p0.theta, phi: p0.phi, radius: p0.radius, target: p0.target.clone(),
      goalTheta: p0.theta, goalPhi: p0.phi, goalRadius: p0.radius, goalTarget: p0.target.clone()
    };

    function aplicarCam() {
      const sp = Math.sin(camState.phi);
      camera.position.set(
        camState.target.x + camState.radius * sp * Math.sin(camState.theta),
        camState.target.y + camState.radius * Math.cos(camState.phi),
        camState.target.z + camState.radius * sp * Math.cos(camState.theta)
      );
      camera.lookAt(camState.target);
    }
    aplicarCam();

    let pecaSel = null;
    let pecaHover = null;
    let movidaManual = false;

    function atualizarBotaoVidro() {
      vidroGroup.visible = vidroVisivel;
      btnVidro.textContent = vidroVisivel ? '🪟 Vidro: ON' : '🪟 Vidro: OFF';
      btnVidro.classList.toggle('ativo', !vidroVisivel);
    }
    function atualizarBotaoRgb() {
      const m = MODOS_RGB.find(x => x.id === modoRgb) || MODOS_RGB[0];
      btnRgb.textContent = m.label;
      btnRgb.classList.toggle('ativo', modoRgb !== 'off');
    }
    function atualizarBotaoBloom() {
      if (!btnBloom) return;
      if (!composer) { btnBloom.hidden = true; return; }
      btnBloom.textContent = bloomAtivo ? '✨ Glow: ON' : '✨ Glow: OFF';
      btnBloom.classList.toggle('ativo', bloomAtivo);
    }
    atualizarBotaoVidro();
    atualizarBotaoRgb();
    atualizarBotaoBloom();

    if (btnBloom) {
      btnBloom.addEventListener('click', () => {
        bloomAtivo = !bloomAtivo;
        salvarLS('gpc_hw3d_bloom', bloomAtivo ? '1' : '0');
        atualizarBotaoBloom();
      });
    }

    btnVidro.addEventListener('click', () => {
      vidroVisivel = !vidroVisivel;
      atualizarBotaoVidro();
    });

    btnRgb.addEventListener('click', () => {
      const idx = MODOS_RGB.findIndex(m => m.id === modoRgb);
      modoRgb = MODOS_RGB[(idx + 1) % MODOS_RGB.length].id;
      salvarLS('gpc_hw3d_rgb', modoRgb);
      atualizarBotaoRgb();
    });

    function voarParaPreset(novaAba, imediato) {
      const p = PRESETS[novaAba] || PRESETS.setup;
      aba = novaAba;
      // Na vista Placa-Mãe remove o vidro automaticamente para inspeção livre; nas demais restaura
      vidroVisivel = (novaAba !== 'placa_mae');
      atualizarBotaoVidro();

      const rAdj = raioResp(p.radius);
      camState.goalTheta = p.theta;
      camState.goalPhi = p.phi;
      camState.goalRadius = rAdj;
      camState.goalTarget.copy(p.target);
      movidaManual = false;
      btnReset.hidden = true;
      if (imediato) {
        camState.theta = p.theta;
        camState.phi = p.phi;
        camState.radius = rAdj;
        camState.target.copy(p.target);
        aplicarCam();
      }
    }

    // HUD Inspetor + Seletor Especial da Telinha LCD do Water Cooler
    function renderLiveHud(reg) {
      if (!reg) return;
      const s = saude;
      const pills = [];
      if (reg.id === 'cpu_aio_lcd' && s && s.cpu) {
        pills.push(`<span>Uso <b>${Math.round(s.cpu.uso || 0)}%</b></span>`);
        if (s.cpu.temp != null) pills.push(`<span>Temp <b>${Math.round(s.cpu.temp)} °C</b></span>`);
        if (s.cpu.freq_mhz) pills.push(`<span>Clock <b>${(s.cpu.freq_mhz / 1000).toFixed(2).replace('.', ',')} GHz</b></span>`);
      } else if ((reg.id === 'ram_a' || reg.id === 'ram_b') && s && s.ram) {
        pills.push(`<span>Uso <b>${Math.round(s.ram.pct || 0)}%</b></span>`);
        pills.push(`<span>Usada <b>${formatarBytes(s.ram.usada)}</b></span>`);
        pills.push(`<span>Total <b>${formatarBytes(s.ram.total)}</b></span>`);
      } else if ((reg.id === 'pcie_x16' || reg.id === 'io_gpu_saidas') && s && s.gpu && s.gpu[0]) {
        const g = s.gpu[0];
        if (g.uso != null) pills.push(`<span>GPU <b>${Math.round(g.uso)}%</b></span>`);
        if (g.temp != null) pills.push(`<span>Temp <b>${Math.round(g.temp)} °C</b></span>`);
        if (g.mem_total_mb) pills.push(`<span>VRAM <b>${formatarBytes((g.mem_usada_mb || 0) * 1048576)}</b></span>`);
      } else if (reg.id === 'io_rj45_usb3' && s && s.rede) {
        pills.push(`<span>↓ <b>${formatarVel(s.rede.down)}</b></span>`);
        pills.push(`<span>↑ <b>${formatarVel(s.rede.up)}</b></span>`);
      } else if (reg.id === 'mon_centro' && s && s.cpu && s.ram) {
        pills.push(`<span>CPU <b>${Math.round(s.cpu.uso || 0)}%</b></span>`);
        pills.push(`<span>RAM <b>${Math.round(s.ram.pct || 0)}%</b></span>`);
        if (s.cpu.temp != null) pills.push(`<span>Temp <b>${Math.round(s.cpu.temp)} °C</b></span>`);
      } else if (reg.id === 'm2_nvme' && s && s.discos && s.discos.length) {
        const d = s.discos.find(x => /nvme|samsung/i.test((x.nome || '') + (x.barramento || '')));
        if (d) {
          if (d.saude) pills.push(`<span>Saúde <b>${esc(d.saude)}</b></span>`);
          if (d.temp != null) pills.push(`<span>Temp <b>${d.temp} °C</b></span>`);
        }
      }
      hudLive.innerHTML = pills.length ? `<div class="hw3d-live-row">${pills.join('')}</div>` : '';
    }

    function renderLcdControles() {
      hudExtra.innerHTML = `
        <div class="hw3d-lcd-bar">
          <button type="button" class="hw3d-lcd-btn ${modoLcd === 'live' ? 'ativo' : ''}" data-lcd="live">📊 Ao Vivo</button>
          <button type="button" class="hw3d-lcd-btn ${modoLcd === 'sabre' ? 'ativo' : ''}" data-lcd="sabre">⚔️ Sabre</button>
          <button type="button" class="hw3d-lcd-btn ${modoLcd === 'foto' ? 'ativo' : ''}" data-lcd="foto">🖼️ Foto</button>
        </div>
      `;
      hudExtra.querySelectorAll('.hw3d-lcd-btn').forEach(b => {
        b.addEventListener('click', () => {
          const alvo = b.dataset.lcd;
          if (alvo === 'foto' && !anim.lcd.temFoto()) {
            inputLcdFile.click();
            return;
          }
          if (alvo === 'foto' && modoLcd === 'foto') {
            inputLcdFile.click();
            return;
          }
          modoLcd = alvo;
          salvarLS('gpc_hw3d_lcd_modo', modoLcd);
          anim.lcd.desenhar(modoLcd, saude, performance.now() * 0.001);
          renderLcdControles();
        });
      });
    }

    inputLcdFile.addEventListener('change', () => {
      const f = inputLcdFile.files && inputLcdFile.files[0];
      inputLcdFile.value = '';
      if (!f || !f.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = 256; c.height = 256;
          const ctx = c.getContext('2d');
          const ir = img.width / Math.max(1, img.height);
          let dw = 256, dh = 256, dx = 0, dy = 0;
          if (ir > 1) { dw = 256 * ir; dx = -(dw - 256) / 2; }
          else { dh = 256 / ir; dy = -(dh - 256) / 2; }
          ctx.drawImage(img, dx, dy, dw, dh);
          const compacta = c.toDataURL('image/jpeg', 0.84);
          anim.lcd.setImagemCustom(compacta).then(ok => {
            if (ok) {
              modoLcd = 'foto';
              salvarLS('gpc_hw3d_lcd_modo', 'foto');
              anim.lcd.desenhar(modoLcd, saude, performance.now() * 0.001);
              if (pecaSel && pecaSel.id === 'cpu_aio_lcd') renderLcdControles();
            }
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(f);
    });

    function abrirInspetor(reg) {
      if (!reg) return;
      pecaSel = reg;
      hudCat.textContent = reg.categoria || 'Componente';
      hudTitulo.textContent = reg.titulo || reg.id;
      hudStatus.innerHTML = reg.status === 'ocupado'
        ? `<span class="badge-status-hw ocupado">● Ocupado / Ativo</span>`
        : `<span class="badge-status-hw livre">○ Livre para Upgrade</span>`;
      hudDesc.textContent = reg.descricao || '';
      renderLiveHud(reg);
      if (reg.id === 'cpu_aio_lcd') {
        renderLcdControles();
      } else if (reg.slotMonitor) {
        const mapaAtual = ORDENS_MONITORES[ordemMonIdx].mapa;
        const monNum = mapaAtual[reg.slotMonitor] || 1;
        hudExtra.innerHTML = `<button type="button" class="hw3d-hud-acao-btn" data-abrir-mon="${monNum}">📺 Abrir Monitor ${monNum} em 60 FPS (WebRTC)</button>`;
        const btMon = hudExtra.querySelector('[data-abrir-mon]');
        if (btMon) {
          btMon.addEventListener('click', () => {
            if (typeof window.abrirMonitorTela === 'function') window.abrirMonitorTela(monNum);
          });
        }
      } else {
        hudExtra.innerHTML = '';
      }
      hudSpecs.innerHTML = (reg.specs || []).map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
      hud.hidden = false;

      camState.goalTarget.copy(reg.centro);
      camState.goalRadius = raioResp(reg.focoRaio || 4.8);
      if (reg.focoTheta != null) camState.goalTheta = reg.focoTheta;
      if (reg.focoPhi != null) camState.goalPhi = reg.focoPhi;
      btnReset.hidden = false;
      dicaGesto.classList.add('oculto');
    }

    function fecharInspetor(voltarPreset) {
      pecaSel = null;
      hud.hidden = true;
      hudExtra.innerHTML = '';
      if (voltarPreset) voarParaPreset(aba, false);
    }

    btnFecharHud.addEventListener('click', () => fecharInspetor(true));
    btnReset.addEventListener('click', () => fecharInspetor(true));

    // Raycaster (suporta clique no gabinete inteiro quando em vista "setup" para dar zoom direto!)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    function raycastCliente(cx, cy) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      pointerNdc.x = ((cx - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((cy - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      if (aba === 'setup') {
        const hitCase = raycaster.intersectObject(caseHitbox, false);
        if (hitCase.length) return { __atalhoGabinete: true };
      }
      const hits = raycaster.intersectObjects(interativos, false);
      if (!hits.length) return null;
      const pid = hits[0].object.userData.pecaId;
      return pid ? pecasPorId.get(pid) || null : null;
    }

    function tratarClique(cx, cy) {
      const hit = raycastCliente(cx, cy);
      if (hit && hit.__atalhoGabinete) {
        if (window.Hardware2D && window.Hardware2D.alternarAba) {
          window.Hardware2D.alternarAba('gabinete', containerId);
        } else {
          voarParaPreset('gabinete', false);
        }
        return;
      }
      if (hit) abrirInspetor(hit);
      else if (pecaSel) fecharInspetor(false);
    }

    // Mouse Controls + Acessibilidade por teclado (Apple HIG Pointing Devices & Focus)
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Modelo 3D interativo do PC — arraste ou use as setas para girar, + e - para zoom');
    canvas.style.cursor = 'grab';
    let dragging = false, dragDist = 0, lastX = 0, lastY = 0;

    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return;
      dragging = true; dragDist = 0;
      lastX = e.clientX; lastY = e.clientY;
      canvas.style.cursor = 'grabbing';
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('keydown', e => {
      const step = 0.14;
      let moveu = false;
      if (e.key === 'ArrowLeft') { camState.goalTheta += step; moveu = true; }
      else if (e.key === 'ArrowRight') { camState.goalTheta -= step; moveu = true; }
      else if (e.key === 'ArrowUp') { camState.goalPhi = Math.max(0.24, camState.goalPhi - step); moveu = true; }
      else if (e.key === 'ArrowDown') { camState.goalPhi = Math.min(Math.PI / 2 - 0.03, camState.goalPhi + step); moveu = true; }
      else if (e.key === '+' || e.key === '=') { camState.goalRadius = Math.max(2.8, camState.goalRadius * 0.9); moveu = true; }
      else if (e.key === '-' || e.key === '_') { camState.goalRadius = Math.min(34.0, camState.goalRadius * 1.1); moveu = true; }
      if (moveu) {
        e.preventDefault();
        movidaManual = true;
        btnReset.hidden = false;
        dicaGesto.classList.add('oculto');
        iniciarLoop();
      }
    });

    canvas.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      if (dragging) {
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        lastX = e.clientX; lastY = e.clientY;
        dragDist += Math.hypot(dx, dy);
        camState.goalTheta -= dx * 0.0085;
        camState.goalPhi = Math.max(0.24, Math.min(Math.PI / 2 - 0.03, camState.goalPhi - dy * 0.0072));
        if (dragDist > 8) {
          movidaManual = true;
          btnReset.hidden = false;
          dicaGesto.classList.add('oculto');
        }
        if (reduzirMov()) iniciarLoop();
      } else {
        const hit = raycastCliente(e.clientX, e.clientY);
        const mudouHover = pecaHover !== ((hit && !hit.__atalhoGabinete) ? hit : null);
        pecaHover = (hit && !hit.__atalhoGabinete) ? hit : null;
        canvas.style.cursor = hit ? 'pointer' : 'grab';
        if (mudouHover && reduzirMov()) iniciarLoop();
      }
    });

    canvas.addEventListener('pointerup', e => {
      if (e.pointerType === 'touch' || !dragging) return;
      dragging = false;
      canvas.style.cursor = 'grab';
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
      if (dragDist < 6) {
        tratarClique(e.clientX, e.clientY);
        if (reduzirMov()) iniciarLoop();
      }
    });

    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      camState.goalRadius = Math.max(2.8, Math.min(34.0, camState.goalRadius * (e.deltaY > 0 ? 1.09 : 0.92)));
      movidaManual = true;
      btnReset.hidden = false;
      dicaGesto.classList.add('oculto');
      if (reduzirMov()) iniciarLoop();
    }, { passive: false });

    // Touch Controls (no celular: deslize vertical rola a página sem prender o dedo; horizontal gira 360°; 2 dedos pinça zoom)
    let touchMode = null, tStartX = 0, tStartY = 0, tDragDist = 0, pinchDist = 0;

    canvas.addEventListener('touchstart', e => {
      if (e.touches.length === 1) {
        touchMode = (ehMobile && !trava3dMobile) ? 'pendente' : 'orbit';
        tStartX = lastX = e.touches[0].clientX;
        tStartY = lastY = e.touches[0].clientY;
        tDragDist = 0;
      } else if (e.touches.length === 2) {
        touchMode = 'pinch';
        pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      }
    }, { passive: true });

    canvas.addEventListener('touchmove', e => {
      if (touchMode === 'pendente' && e.touches.length === 1) {
        const x = e.touches[0].clientX, y = e.touches[0].clientY;
        const adx = Math.abs(x - tStartX), ady = Math.abs(y - tStartY);
        if (adx > 8 || ady > 8) {
          touchMode = adx >= ady * 1.15 ? 'orbit' : 'scroll';
          lastX = x; lastY = y;
        } else {
          return;
        }
      }
      if (touchMode === 'scroll') return;
      if (touchMode === 'orbit' && e.touches.length === 1) {
        e.preventDefault();
        const x = e.touches[0].clientX, y = e.touches[0].clientY;
        const dx = x - lastX, dy = y - lastY;
        lastX = x; lastY = y;
        tDragDist += Math.hypot(dx, dy);
        camState.goalTheta -= dx * 0.01;
        if (!ehMobile || trava3dMobile) {
          camState.goalPhi = Math.max(0.24, Math.min(Math.PI / 2 - 0.03, camState.goalPhi - dy * 0.0082));
        }
        if (tDragDist > 10) {
          movidaManual = true;
          btnReset.hidden = false;
          dicaGesto.classList.add('oculto');
        }
      } else if (touchMode === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        if (pinchDist > 10 && d > 10) {
          camState.goalRadius = Math.max(2.8, Math.min(34.0, camState.goalRadius * Math.pow(pinchDist / d, 0.9)));
          pinchDist = d;
          movidaManual = true;
          btnReset.hidden = false;
        }
      }
    }, { passive: false });

    canvas.addEventListener('touchend', e => {
      if ((touchMode === 'orbit' || touchMode === 'pendente') && e.touches.length === 0 && tDragDist < 10) {
        tratarClique(tStartX, tStartY);
      }
      if (e.touches.length === 0) touchMode = null;
    }, { passive: true });

    function redimensionar() {
      const w = el.clientWidth || 720;
      const h = el.clientHeight || 500;
      if (w < 10 || h < 10) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (composer) {
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(w, h);
      }
      if (bloomPass) bloomPass.setSize(w, h);
      if (!pecaSel && !movidaManual) {
        const p = PRESETS[aba] || PRESETS.setup;
        camState.goalRadius = raioResp(p.radius);
      }
    }

    function renderizarCena() {
      if (bloomAtivo && composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    }

    const ro = window.ResizeObserver ? new ResizeObserver(() => redimensionar()) : null;
    if (ro) ro.observe(el);

    let visivelTela = true;
    const io = window.IntersectionObserver ? new IntersectionObserver(entries => {
      visivelTela = entries[0] ? entries[0].isIntersecting : true;
      if (visivelTela) iniciarLoop();
    }, { threshold: 0.05 }) : null;
    if (io) io.observe(el);

    let rafId = 0;
    let ultimoTs = performance.now();
    let ultimoLcdDraw = 0;
    let ultimoMonDraw = 0;
    const tmpCor = new THREE.Color();

    const mqReduzirMov = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const reduzirMov = () => !!(mqReduzirMov && mqReduzirMov.matches);

    function animar(ts) {
      rafId = 0;
      if (!el.isConnected || document.hidden || !visivelTela) return;

      const dt = Math.min(0.05, (ts - ultimoTs) / 1000);
      ultimoTs = ts;
      const tSec = ts * 0.001;
      const calmo = reduzirMov();

      // Interpolação suave da câmera (instantânea em prefers-reduced-motion)
      const k = calmo ? 1 : (1 - Math.exp(-8.0 * dt));
      camState.theta += (camState.goalTheta - camState.theta) * k;
      camState.phi += (camState.goalPhi - camState.phi) * k;
      camState.radius += (camState.goalRadius - camState.radius) * k;
      camState.target.lerp(camState.goalTarget, k);
      aplicarCam();

      if (calmo) {
        pecasPorId.forEach(reg => {
          reg.outlineMat.opacity = (reg === pecaSel) ? 0.92 : (reg === pecaHover ? 0.58 : 0);
        });
        renderizarCena();
        return; // pausa rotação contínua em prefers-reduced-motion (Apple Eyes/Accessibility)
      }

      // Telemetria real
      const cpuUso = (saude && saude.cpu && saude.cpu.uso != null) ? Number(saude.cpu.uso) : 22;
      const cpuTemp = (saude && saude.cpu && saude.cpu.temp != null) ? Number(saude.cpu.temp) : null;
      const gpuInfo = (saude && saude.gpu && saude.gpu[0]) || null;
      const gpuUso = (gpuInfo && gpuInfo.uso != null) ? Number(gpuInfo.uso) : 18;
      const redeTotal = (saude && saude.rede) ? ((Number(saude.rede.down) || 0) + (Number(saude.rede.up) || 0)) : 8000;

      // Ventoinhas girando dinamicamente conforme uso real
      const velFan = 4.2 + (cpuUso / 100) * 14.0;
      anim.argbFans.forEach((f, idx) => {
        f.rotor.rotation.z -= dt * velFan;
        f.ringMesh.rotation.z += dt * (1.25 + idx * 0.12);
      });
      anim.whiteFans.forEach(w => { w.rotation.y -= dt * (velFan * 0.85); });
      if (anim.rearFan) anim.rearFan.rotation.z -= dt * (velFan * 0.9);
      if (anim.gpuFan) anim.gpuFan.rotation.y -= dt * (3.8 + (gpuUso / 100) * 12.0);

      // Iluminação ARGB sincronizada (4 fans + luz interna + teclado + mouse)
      if (modoRgb === 'rainbow') {
        const hue = (tSec * 0.18) % 1;
        tmpCor.setHSL(hue, 0.9, 0.55);
        anim.argbFans.forEach((f, idx) => {
          f.ringMat.opacity = 0.96;
          f.ringMat.color.setHex(0xffffff);
          const cFan = new THREE.Color().setHSL((hue + idx * 0.22) % 1, 0.9, 0.55);
          f.bladeMat.emissive.copy(cFan);
          f.bladeMat.emissiveIntensity = 0.45;
          f.hubMat.emissive.copy(cFan);
          f.hubMat.emissiveIntensity = 0.78;
        });
        if (anim.caseGlowLight) { anim.caseGlowLight.color.copy(tmpCor); anim.caseGlowLight.intensity = 1.60; }
        // Teclado Real G Plus PRETO: Rainbow 5 zonas (Vermelho-Amarelo-Verde-Azul) + Faixas Laterais RGB + Logo G Plus Azul Neon!
        const kbBreath = Math.sin(tSec * 1.6) * 0.14;
        if (anim.keyboardRgbMat) { anim.keyboardRgbMat.emissive.setHex(0xffffff); anim.keyboardRgbMat.emissiveIntensity = 1.42 + kbBreath; }
        if (anim.keyboardKeyMat) { anim.keyboardKeyMat.emissive.setHex(0xffffff); anim.keyboardKeyMat.emissiveIntensity = 1.52 + kbBreath * 0.7; }
        if (anim.keyboardSideMat) { anim.keyboardSideMat.emissive.setHex(0xffffff); anim.keyboardSideMat.emissiveIntensity = 1.32 + kbBreath; }
        if (anim.keyboardLogoMat) { anim.keyboardLogoMat.emissive.setHex(0xffffff); anim.keyboardLogoMat.emissiveIntensity = 1.22 + kbBreath * 0.6; }
        if (anim.mouseRgbMat) { anim.mouseRgbMat.emissive.copy(tmpCor); anim.mouseRgbMat.emissiveIntensity = 1.55; }
      } else if (modoRgb === 'termico' || modoRgb === 'painel') {
        const alvo = modoRgb === 'termico' ? corTermica(cpuTemp, 0x10b981) : new THREE.Color(0x10b981).lerp(new THREE.Color(0x38bdf8), 0.5 + Math.sin(tSec * 1.4) * 0.5);
        anim.argbFans.forEach(f => {
          f.ringMat.opacity = 0.92;
          f.ringMat.color.copy(alvo);
          f.bladeMat.emissive.copy(alvo);
          f.bladeMat.emissiveIntensity = 0.52;
          f.hubMat.emissive.copy(alvo);
          f.hubMat.emissiveIntensity = 0.95;
        });
        if (anim.caseGlowLight) { anim.caseGlowLight.color.copy(alvo); anim.caseGlowLight.intensity = 1.45; }
        if (anim.keyboardRgbMat) { anim.keyboardRgbMat.emissive.setHex(0xffffff); anim.keyboardRgbMat.emissiveIntensity = 1.35; }
        if (anim.keyboardKeyMat) { anim.keyboardKeyMat.emissive.setHex(0xffffff); anim.keyboardKeyMat.emissiveIntensity = 1.45; }
        if (anim.keyboardSideMat) { anim.keyboardSideMat.emissive.setHex(0xffffff); anim.keyboardSideMat.emissiveIntensity = 1.28; }
        if (anim.keyboardLogoMat) { anim.keyboardLogoMat.emissive.setHex(0xffffff); anim.keyboardLogoMat.emissiveIntensity = 1.18; }
        if (anim.mouseRgbMat) { anim.mouseRgbMat.emissive.copy(alvo); anim.mouseRgbMat.emissiveIntensity = 1.40; }
      } else {
        // RGB Off
        anim.argbFans.forEach(f => {
          f.ringMat.opacity = 0.08;
          f.bladeMat.emissiveIntensity = 0.02;
          f.hubMat.emissiveIntensity = 0.02;
        });
        if (anim.caseGlowLight) anim.caseGlowLight.intensity = 0.15;
        if (anim.keyboardRgbMat) anim.keyboardRgbMat.emissiveIntensity = 0.03;
        if (anim.keyboardKeyMat) anim.keyboardKeyMat.emissiveIntensity = 0.03;
        if (anim.keyboardSideMat) anim.keyboardSideMat.emissiveIntensity = 0.03;
        if (anim.keyboardLogoMat) anim.keyboardLogoMat.emissiveIntensity = 0.04;
        if (anim.mouseRgbMat) anim.mouseRgbMat.emissiveIntensity = 0.04;
      }

      // LEDs da placa-mãe, slots livres e porta RJ-45
      const ramPulse = 0.95 + Math.sin(tSec * 2.1) * 0.25;
      anim.ramLeds.forEach(m => { m.emissiveIntensity = ramPulse; });
      if (anim.ssdLedMat) anim.ssdLedMat.emissiveIntensity = 0.85 + Math.abs(Math.sin(tSec * 5.2)) * 0.65;
      const freePulse = 0.65 + Math.sin(tSec * 3.0) * 0.30;
      anim.freePulseMats.forEach(m => { m.emissiveIntensity = freePulse; });
      if (anim.rj45ActMat) {
        const freq = Math.min(24, 3 + Math.log10(1 + redeTotal) * 3.2);
        anim.rj45ActMat.emissiveIntensity = Math.sin(tSec * freq) > 0.12 ? 1.55 : 0.18;
      }

      // Redesenha Telinha LCD (throttle inteligente p/ economizar CPU/GPU)
      const intervaloLcd = modoLcd === 'sabre' ? 110 : 450;
      if (ts - ultimoLcdDraw > intervaloLcd) {
        ultimoLcdDraw = ts;
        anim.lcd.desenhar(modoLcd, saude, tSec);
      }
      if (ts - ultimoMonDraw > 900) {
        ultimoMonDraw = ts;
        anim.monitorCentro.redesenhar(saude);
      }

      // Opacidade do outline de hover/seleção
      pecasPorId.forEach(reg => {
        const alvoOp = (reg === pecaSel) ? 0.92 : (reg === pecaHover ? 0.58 : 0);
        reg.outlineMat.opacity += (alvoOp - reg.outlineMat.opacity) * Math.min(1, dt * 14);
      });

      renderizarCena();
      rafId = requestAnimationFrame(animar);
    }

    // =========================================================================
    // 3. TELAS REAIS AO VIVO NOS 3 MONITORES + CARREGADOR HÍBRIDO GLTFLoader
    // =========================================================================
    let ultimosFramesMon = {};
    let buscandoTelas = false;
    let timerTelas = null;

    function atualizarBotoesTelas() {
      if (btnTelas) {
        btnTelas.textContent = telasReaisAtivo ? '📺 Telas: ON' : '📺 Telas: OFF';
        btnTelas.classList.toggle('ativo', telasReaisAtivo);
      }
      if (btnOrdem) {
        btnOrdem.textContent = '⇄ ' + ORDENS_MONITORES[ordemMonIdx].rotulo;
      }
    }

    function aplicarTexturasMonitores() {
      const mapa = ORDENS_MONITORES[ordemMonIdx].mapa;
      ['esq', 'centro', 'dir'].forEach(slot => {
        const m3d = monitores3D[slot];
        if (!m3d) return;
        const monId = mapa[slot];
        const b64 = telasReaisAtivo ? ultimosFramesMon[monId] : null;
        if (!b64) {
          if (m3d.screenMat.map !== m3d.texPadrao) {
            m3d.screenMat.map = m3d.texPadrao;
            m3d.screenMat.needsUpdate = true;
          }
          return;
        }
        const img = new Image();
        img.onload = () => {
          if (!el.isConnected) return;
          const texNova = new THREE.Texture(img);
          texNova.encoding = THREE.sRGBEncoding;
          texNova.minFilter = THREE.LinearFilter;
          texNova.magFilter = THREE.LinearFilter;
          texNova.generateMipmaps = false;
          texNova.needsUpdate = true;
          const antiga = m3d.texLive;
          m3d.texLive = texNova;
          if (telasReaisAtivo) {
            m3d.screenMat.map = texNova;
            m3d.screenMat.needsUpdate = true;
          }
          if (antiga && antiga !== texNova) antiga.dispose();
        };
        img.src = 'data:image/jpeg;base64,' + b64;
      });
    }

    async function buscarTelasReais() {
      if (!telasReaisAtivo || buscandoTelas || !el.isConnected || document.hidden || !visivelTela || aba !== 'setup') return;
      const cxAtual = window.cx;
      if (cxAtual && cxAtual.demo) return;
      buscandoTelas = true;
      try {
        let res = null;
        const host = (typeof location !== 'undefined' && location.hostname) || '';
        const hostRemoto = /\.(pages\.dev|github\.io|vercel\.app|netlify\.app)$/i.test(host) || (cxAtual && cxAtual.modoRemotoEstatico);
        const ehHttpLocal = typeof location !== 'undefined' && location.protocol === 'http:' &&
          /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);

        // 1. Tenta HTTP local /api/telas_preview (instantâneo no PC/túnel; lembra 404 para não repetir)
        if (!hostRemoto && !window.__gpcTelasPreview404 && typeof location !== 'undefined' && location.protocol.startsWith('http')) {
          try {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), 1600);
            const r = await fetch('/api/telas_preview?largura=480&qualidade=50&t=' + Date.now(), { cache: 'no-store', signal: ctrl.signal });
            clearTimeout(t);
            if (r.status === 404) window.__gpcTelasPreview404 = true;
            else if (r.ok) res = await r.json();
          } catch (_) {}
        }

        // 2. Tenta porta 8767 (serviço WebRTC rodando direto no WinSta0\Default)
        if ((!res || !res.ok) && ehHttpLocal && (!window.__gpcTelas8767FalhaTs || Date.now() - window.__gpcTelas8767FalhaTs > 60000)) {
          try {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), 1600);
            const r = await fetch(`http://${host}:8767/telas_preview?largura=480&qualidade=50&t=${Date.now()}`, { cache: 'no-store', signal: ctrl.signal });
            clearTimeout(t);
            if (r.ok) res = await r.json();
            if (!res || !res.ok) window.__gpcTelas8767FalhaTs = Date.now();
          } catch (_) { window.__gpcTelas8767FalhaTs = Date.now(); }
        }

        // 3. Via MQTT criptografado (funciona no iPhone 4G / URL fixa Cloudflare Pages!)
        if ((!res || !res.ok) && cxAtual && cxAtual.online && !cxAtual.demo) {
          if (typeof cxAtual.pedirWebrtc === 'function' && (!window.__gpcTelasRtcFalhaTs || Date.now() - window.__gpcTelasRtcFalhaTs > 60000)) {
            try {
              res = await cxAtual.pedirWebrtc('telas_preview', { largura: 420, qualidade: 46 }, { tempo: 3500 });
              if (!res || !res.ok) window.__gpcTelasRtcFalhaTs = Date.now();
            } catch (_) { window.__gpcTelasRtcFalhaTs = Date.now(); }
          }
          if ((!res || !res.ok) && !window.__gpcTelasCmdFalha) {
            try {
              res = await cxAtual.pedir('telas_preview', { largura: 420, qualidade: 46 }, { tempo: 3500 });
              if (!res || !res.ok) window.__gpcTelasCmdFalha = true;
            } catch (_) { window.__gpcTelasCmdFalha = true; }
          }
          // 4. Fallback compatível com agente legado (captura monitores em paralelo)
          if (!res || !res.ok) {
            const capturas = await Promise.all([1, 2, 3].map(mid =>
              cxAtual.pedir('tela', { monitor: mid, largura: 400, qualidade: 44 }, { tempo: 3000 })
                .then(um => (um && um.jpeg) ? { id: mid, jpeg: um.jpeg } : null)
                .catch(() => null)
            ));
            const lista = capturas.filter(Boolean);
            if (lista.length) res = { ok: true, monitores: lista };
          }
        }

        if (res && res.ok && Array.isArray(res.monitores) && res.monitores.length) {
          res.monitores.forEach(m => {
            if (m && m.id && m.jpeg) ultimosFramesMon[m.id] = m.jpeg;
          });
          aplicarTexturasMonitores();
        }
      } catch (_) {
      } finally {
        buscandoTelas = false;
      }
    }

    function iniciarTimerTelas() {
      if (timerTelas) return;
      timerTelas = setInterval(() => {
        if (telasReaisAtivo && el.isConnected && !document.hidden && visivelTela && aba === 'setup') {
          buscarTelasReais();
        }
      }, 2200);
      if (telasReaisAtivo) setTimeout(buscarTelasReais, 450);
    }

    if (btnTelas) {
      btnTelas.addEventListener('click', () => {
        telasReaisAtivo = !telasReaisAtivo;
        salvarLS('gpc_hw3d_telas_reais', telasReaisAtivo ? '1' : '0');
        atualizarBotoesTelas();
        aplicarTexturasMonitores();
        if (telasReaisAtivo) buscarTelasReais();
      });
    }
    if (btnOrdem) {
      btnOrdem.addEventListener('click', () => {
        ordemMonIdx = (ordemMonIdx + 1) % ORDENS_MONITORES.length;
        salvarLS('gpc_hw3d_mon_ordem', String(ordemMonIdx));
        atualizarBotoesTelas();
        aplicarTexturasMonitores();
        if (pecaSel && pecaSel.slotMonitor) abrirInspetor(pecaSel);
      });
    }
    atualizarBotoesTelas();
    iniciarTimerTelas();

    // Carregador Híbrido GLTFLoader (.glb): substitui qualquer peça procedural se um arquivo .glb estiver listado em modelos/modelos.json
    function carregarModelosGlbExternos() {
      if (typeof THREE.GLTFLoader !== 'function') return;
      fetch('modelos/modelos.json', { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(cfg => {
          if (!cfg || !cfg.slots) return;
          const loader = new THREE.GLTFLoader();
          Object.entries(cfg.slots).forEach(([slotNome, spec]) => {
            if (!spec) return;
            const grpAlvo = slotsGlb[slotNome];
            if (!grpAlvo) return;
            const arq = typeof spec === 'string' ? spec : spec.arquivo;
            if (!arq) return;
            loader.load(arq, gltf => {
              if (!gltf || !gltf.scene || !el.isConnected) return;
              const boxOrig = new THREE.Box3().setFromObject(grpAlvo);
              const tamOrig = new THREE.Vector3();
              boxOrig.getSize(tamOrig);
              const modelo = gltf.scene;
              const boxMod = new THREE.Box3().setFromObject(modelo);
              const tamMod = new THREE.Vector3();
              const cenMod = new THREE.Vector3();
              boxMod.getSize(tamMod);
              boxMod.getCenter(cenMod);
              const maxOrig = Math.max(tamOrig.x, tamOrig.y, tamOrig.z, 0.5);
              const maxMod = Math.max(tamMod.x, tamMod.y, tamMod.z, 0.001);
              const escF = (maxOrig / maxMod) * (Number(spec.escala) || 1);
              modelo.scale.setScalar(escF);
              modelo.position.set(-cenMod.x * escF, -cenMod.y * escF, -cenMod.z * escF);
              if (spec.rotY) modelo.rotation.y = Number(spec.rotY);
              modelo.traverse(ch => {
                if (ch.isMesh) { ch.castShadow = true; ch.receiveShadow = true; }
              });
              // Oculta malha procedural original e encaixa o .glb real mantendo a interatividade do grupo
              grpAlvo.children.forEach(c => { c.visible = false; });
              grpAlvo.add(modelo);
            }, undefined, () => {});
          });
        })
        .catch(() => {});
    }
    carregarModelosGlbExternos();

    function iniciarLoop() {
      if (rafId || !el.isConnected || document.hidden || !visivelTela) return;
      ultimoTs = performance.now();
      rafId = requestAnimationFrame(animar);
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && el.isConnected) {
        iniciarLoop();
        if (telasReaisAtivo && aba === 'setup') buscarTelasReais();
      }
    });

    const apiInst = {
      el,
      aplicarTelasExternas(mapaFrames) {
        if (!mapaFrames || typeof mapaFrames !== 'object') return;
        Object.keys(mapaFrames).forEach(k => { if (mapaFrames[k]) ultimosFramesMon[k] = mapaFrames[k]; });
        aplicarTexturasMonitores();
      },
      montarEm(boxEl, novaAba, novaSaude) {
        if (novaSaude) {
          saude = novaSaude;
          anim.monitorCentro.redesenhar(saude);
          anim.lcd.desenhar(modoLcd, saude, performance.now() * 0.001);
        }
        if (el.parentNode !== boxEl) {
          boxEl.innerHTML = '';
          boxEl.appendChild(el);
        }
        redimensionar();
        if (novaAba && PRESETS[novaAba] && novaAba !== aba && !pecaSel) {
          voarParaPreset(novaAba, false);
        }
        if (pecaSel) renderLiveHud(pecaSel);
        iniciarLoop();
        if (telasReaisAtivo && aba === 'setup') {
          iniciarTimerTelas();
          buscarTelasReais();
        }
      },
      pausar() {
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        if (timerTelas) { clearInterval(timerTelas); timerTelas = null; }
      },
      voarParaAba(novaAba) {
        pecaHover = null;
        fecharInspetor(false);
        voarParaPreset(novaAba, false);
        iniciarLoop();
        if (telasReaisAtivo && novaAba === 'setup') buscarTelasReais();
      },
      atualizarTelemetria(novaSaude) {
        if (!novaSaude) return;
        saude = novaSaude;
        anim.monitorCentro.redesenhar(saude);
        anim.lcd.desenhar(modoLcd, saude, performance.now() * 0.001);
        if (pecaSel) renderLiveHud(pecaSel);
      },
      capturarPng() {
        redimensionar();
        renderizarCena();
        try {
          const a = document.createElement('a');
          a.href = canvas.toDataURL('image/png');
          a.download = 'setup-3d-' + aba + '-' + Date.now() + '.png';
          document.body.appendChild(a);
          a.click();
          setTimeout(() => a.remove(), 500);
          return true;
        } catch (e) {
          return false;
        }
      },
      destruir() {
        if (rafId) cancelAnimationFrame(rafId);
        if (timerTelas) { clearInterval(timerTelas); timerTelas = null; }
        Object.values(monitores3D).forEach(m => { if (m.texLive) { m.texLive.dispose(); m.texLive = null; } });
        if (ro) ro.disconnect();
        if (io) io.disconnect();
        renderer.dispose();
        instancias.delete(containerId);
      }
    };

    instancias.set(containerId, apiInst);
    return apiInst;
  }

  function montar(containerId, hw, saude, aba) {
    if (!suportado()) return false;
    const box = document.getElementById(containerId + '-conteudo');
    if (!box) return false;
    let inst = instancias.get(containerId);
    if (!inst) inst = criarInstancia(containerId, hw, saude, aba);
    inst.montarEm(box, aba, saude);
    return true;
  }

  function voarParaAba(containerId, aba) {
    const inst = instancias.get(containerId);
    if (inst) inst.voarParaAba(aba);
  }

  function atualizarTelemetria(containerId, saude) {
    const inst = instancias.get(containerId);
    if (inst) inst.atualizarTelemetria(saude);
  }

  function capturarPng(containerId) {
    const inst = instancias.get(containerId);
    return inst ? inst.capturarPng() : false;
  }

  function aplicarTelas(containerId, mapaFrames) {
    const inst = instancias.get(containerId);
    if (inst && inst.aplicarTelasExternas) inst.aplicarTelasExternas(mapaFrames);
  }

  function pausarTodas() {
    Array.from(instancias.values()).forEach(inst => {
      try { if (inst.pausar) inst.pausar(); } catch (_) { }
    });
  }

  function temInstancia(containerId) {
    return instancias.has(containerId);
  }

  function destruirTodas() {
    Array.from(instancias.values()).forEach(inst => {
      try { inst.destruir(); } catch (_) { }
    });
  }

  window.Hardware3D = {
    suportado,
    montar,
    voarParaAba,
    atualizarTelemetria,
    capturarPng,
    aplicarTelas,
    pausarTodas,
    temInstancia,
    destruirTodas
  };
})();
