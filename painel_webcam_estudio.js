/* NOPC — Módulo Estúdio Pro para Webcam (UVC Hardware + Cinema Grading + Antes/Depois) */
(function () {
  'use strict';
  window.GPCMod = window.GPCMod || {};

  const PRESETS_PADRAO = [
    { id: 'estudio_pro', nome: 'Estúdio Pro', desc: 'Estilo Reel: exposição manual, preto firme e branco sem estourar' },
    { id: 'visao_noturna', nome: 'Visão Noturna Real', desc: 'Exposição longa UVC + CLAHE + redução temporal de ruído em cor natural' },
    { id: 'noturno_nvg', nome: 'Noturno Verde NVG', desc: 'Visão noturna real em baixa luz com fósforo verde tático P43' },
    { id: 'termico_sim', nome: 'Térmico (Simulado)', desc: 'Paleta visual FLIR Ironbow (simulação por luminosidade; não mede calor real)' },
    { id: 'cinema_quente', nome: 'Cinema Quente', desc: 'Contraste cinematográfico, pele quente e vinheta de lente' },
    { id: 'baixa_luz', nome: 'Noturno / Anti-RGB', desc: 'Recupera rosto no escuro mantendo LEDs sem estourar' },
    { id: 'natural', nome: 'Natural / Meet', desc: 'Equilíbrio limpo e natural para chamadas de vídeo' },
    { id: 'cru', nome: 'Original', desc: 'Padrão de fábrica da webcam sem filtros' },
  ];

  const PRESET_VALS = {
    estudio_pro: { ativo: true, auto_exposicao: false, exposicao: -6, ganho: 26, brilho: 0, contraste: 36, saturacao: 34, gamma: 122, nitidez_hw: 4, auto_wb: true, temperatura_wb: 4600, backlight: 0, curva_s: 38, protecao_branco: 62, sombras: 18, temperatura_cor: 8, vibracao: 14, nitidez_sw: 30, vinheta: 18, modo_visao: 'normal', intensidade_visao: 0, reducao_ruido: 0 },
    visao_noturna: { ativo: true, auto_exposicao: false, exposicao: -3, ganho: 85, brilho: 6, contraste: 36, saturacao: 34, gamma: 185, nitidez_hw: 3, auto_wb: true, temperatura_wb: 4800, backlight: 1, curva_s: 14, protecao_branco: 48, sombras: 45, temperatura_cor: 0, vibracao: 8, nitidez_sw: 20, vinheta: 8, modo_visao: 'noturno_cor', intensidade_visao: 78, reducao_ruido: 68 },
    noturno_nvg: { ativo: true, auto_exposicao: false, exposicao: -3, ganho: 90, brilho: 8, contraste: 38, saturacao: 30, gamma: 190, nitidez_hw: 3, auto_wb: true, temperatura_wb: 4800, backlight: 1, curva_s: 18, protecao_branco: 40, sombras: 48, temperatura_cor: 0, vibracao: 0, nitidez_sw: 26, vinheta: 24, modo_visao: 'noturno_nvg', intensidade_visao: 85, reducao_ruido: 72 },
    termico_sim: { ativo: true, auto_exposicao: false, exposicao: -3, ganho: 85, brilho: 6, contraste: 38, saturacao: 36, gamma: 185, nitidez_hw: 2, auto_wb: true, temperatura_wb: 4800, backlight: 1, curva_s: 0, protecao_branco: 0, sombras: 0, temperatura_cor: 0, vibracao: 0, nitidez_sw: 0, vinheta: 14, modo_visao: 'termico', intensidade_visao: 82, reducao_ruido: 68 },
    cinema_quente: { ativo: true, auto_exposicao: false, exposicao: -6, ganho: 22, brilho: -2, contraste: 40, saturacao: 32, gamma: 114, nitidez_hw: 4, auto_wb: true, temperatura_wb: 4200, backlight: 0, curva_s: 52, protecao_branco: 68, sombras: 12, temperatura_cor: 20, vibracao: 10, nitidez_sw: 26, vinheta: 28, modo_visao: 'normal', intensidade_visao: 0, reducao_ruido: 0 },
    baixa_luz: { ativo: true, auto_exposicao: false, exposicao: -6, ganho: 48, brilho: 2, contraste: 34, saturacao: 30, gamma: 162, nitidez_hw: 3, auto_wb: true, temperatura_wb: 4800, backlight: 0, curva_s: 24, protecao_branco: 74, sombras: 34, temperatura_cor: 4, vibracao: 10, nitidez_sw: 18, vinheta: 10, modo_visao: 'normal', intensidade_visao: 0, reducao_ruido: 0 },
    natural: { ativo: true, auto_exposicao: true, exposicao: -5, ganho: 0, brilho: -6, contraste: 34, saturacao: 32, gamma: 102, nitidez_hw: 3, auto_wb: true, temperatura_wb: 5000, backlight: 1, curva_s: 14, protecao_branco: 30, sombras: 8, temperatura_cor: 2, vibracao: 6, nitidez_sw: 14, vinheta: 0, modo_visao: 'normal', intensidade_visao: 0, reducao_ruido: 0 },
    cru: { ativo: false, auto_exposicao: true, exposicao: -5, ganho: 0, brilho: 0, contraste: 34, saturacao: 40, gamma: 105, nitidez_hw: 2, auto_wb: true, temperatura_wb: 5000, backlight: 0, curva_s: 0, protecao_branco: 0, sombras: 0, temperatura_cor: 0, vibracao: 0, nitidez_sw: 0, vinheta: 0, modo_visao: 'normal', intensidade_visao: 0, reducao_ruido: 0 },
  };

  const SLIDERS_UVC = [
    { k: 'exposicao', nome: 'Exposição Manual', min: -11, max: -1, sufixo: '', depAuto: 'auto_exposicao' },
    { k: 'ganho', nome: 'Ganho / ISO', min: 0, max: 100, sufixo: '' },
    { k: 'brilho', nome: 'Brilho (Chip)', min: -64, max: 64, sufixo: '' },
    { k: 'contraste', nome: 'Contraste (Chip)', min: 0, max: 64, sufixo: '' },
    { k: 'saturacao', nome: 'Saturação (Chip)', min: 0, max: 100, sufixo: '' },
    { k: 'gamma', nome: 'Gamma', min: 72, max: 200, sufixo: '' },
    { k: 'nitidez_hw', nome: 'Nitidez (Chip)', min: 0, max: 10, sufixo: '' },
    { k: 'temperatura_wb', nome: 'Balanço de Branco', min: 2800, max: 6500, sufixo: 'K', depAuto: 'auto_wb' },
  ];

  const SLIDERS_CINEMA = [
    { k: 'curva_s', nome: 'Curva S (Cinema)', min: 0, max: 100, sufixo: '%' },
    { k: 'protecao_branco', nome: 'Proteção de Branco', min: 0, max: 100, sufixo: '%' },
    { k: 'sombras', nome: 'Recuperar Sombras', min: -40, max: 60, sufixo: '' },
    { k: 'temperatura_cor', nome: 'Temperatura de Cor', min: -40, max: 40, sufixo: '' },
    { k: 'vibracao', nome: 'Vibração de Cores', min: -40, max: 50, sufixo: '' },
    { k: 'nitidez_sw', nome: 'Nitidez Estúdio', min: 0, max: 100, sufixo: '%' },
    { k: 'vinheta', nome: 'Vinheta de Lente', min: 0, max: 60, sufixo: '%' },
    { k: 'intensidade_visao', nome: 'Ganho Visão Noturna / Térmico', min: 0, max: 100, sufixo: '%' },
    { k: 'reducao_ruido', nome: 'Redução Temporal de Ruído', min: 0, max: 100, sufixo: '%' },
  ];

  window.GPCMod.criarWebcamEstudio = function (ctx) {
    const { $, I, esc, aviso, erro, pcLigado } = ctx;

    let cfg = Object.assign(
      { ativo: false, preset: 'estudio_pro', manter_uvc_windows: true, comparacao: 'depois' },
      PRESET_VALS.estudio_pro,
      { ativo: false }
    );
    let presets = PRESETS_PADRAO.slice();
    let analise = null;
    let carregado = false;
    let buscando = false;
    let calibrando = false;
    let debounceTimer = null;
    let filaPatch = {};

    function pedirEstudio(acao, args) {
      const cx = ctx.cx;
      if (!cx) return Promise.reject(new Error('Sem conexão com o PC'));
      if (cx.demo || typeof cx.pedirWebrtc !== 'function') {
        if (acao === 'webcam_estudio_obter') {
          return Promise.resolve({ ok: true, config: Object.assign({}, cfg), presets, analise });
        }
        if (acao === 'webcam_estudio_restaurar') {
          cfg = Object.assign({ preset: 'cru', manter_uvc_windows: false, comparacao: 'depois' }, PRESET_VALS.cru);
          analise = null;
          return Promise.resolve({ ok: true, config: Object.assign({}, cfg), presets });
        }
        if (acao === 'webcam_estudio_calibrar') {
          cfg = Object.assign({}, cfg, PRESET_VALS.estudio_pro, { preset: 'personalizado', ativo: true, comparacao: 'depois' });
          analise = { lum_media: 124.0, estouro_pct: 3.2, diagnostico: 'Demonstração: exposição em -6 com curva S cinema e altas luzes protegidas.' };
          return Promise.resolve({ ok: true, config: Object.assign({}, cfg), presets, analise });
        }
        if (acao === 'webcam_estudio_aplicar_windows') {
          cfg.manter_uvc_windows = true;
          cfg.ativo = true;
          return Promise.resolve({ ok: true, config: Object.assign({}, cfg), windows_uvc: { ok: true, aplicado_windows: true } });
        }
        if (args && args.aplicar_preset && PRESET_VALS[args.preset]) {
          cfg = Object.assign({}, cfg, PRESET_VALS[args.preset], { preset: args.preset });
        } else if (args) {
          Object.assign(cfg, args);
        }
        return Promise.resolve({ ok: true, config: Object.assign({}, cfg), presets, analise });
      }
      return cx.pedirWebrtc(acao, args || {}, { tempo: 9000 });
    }

    function fmtValor(item, val) {
      const n = Number(val);
      if (isNaN(n)) return '—';
      if (item.k === 'temperatura_cor' || item.k === 'sombras' || item.k === 'brilho') {
        return (n > 0 ? '+' : '') + n + item.sufixo;
      }
      return String(n) + item.sufixo;
    }

    function htmlSliders(lista) {
      return lista.map(item => {
        const val = cfg[item.k] != null ? cfg[item.k] : 0;
        const travado = !!(item.depAuto && cfg[item.depAuto]);
        return `<label class="cam-est-slider ${travado ? 'desabilitado' : ''}">
          <div class="cam-est-slider-topo">
            <span>${esc(item.nome)}</span>
            <b class="mono-val" id="cam-est-val-${item.k}">${esc(fmtValor(item, val))}</b>
          </div>
          <input type="range" class="cam-est-range" data-est-slider="${item.k}" min="${item.min}" max="${item.max}" step="1" value="${val}" ${travado ? 'disabled' : ''} aria-label="${esc(item.nome)}">
        </label>`;
      }).join('');
    }

    function htmlCardEstudio() {
      const presetInfo = presets.find(p => p.id === cfg.preset);
      const statusTxt = cfg.ativo
        ? `Ativo · ${presetInfo ? presetInfo.nome : 'Personalizado'}${cfg.manter_uvc_windows ? ' · Vale no Windows' : ''}`
        : 'Desligado (câmera padrão)';

      return `<div class="cam-est-card ${cfg.ativo ? 'ativo' : ''}" id="cam-est-card">
        <div class="cam-est-topo">
          <div class="cam-est-tit-wrap">
            <span class="cam-est-ico" aria-hidden="true">${I('ajustes', 'p')}</span>
            <div>
              <div class="cam-est-tit">Estúdio Pro · Câmera Cinema</div>
              <div class="suave peq" id="cam-est-status">${esc(statusTxt)}</div>
            </div>
          </div>
          <div class="cam-est-topo-acoes">
            <button type="button" class="bt p ${cfg.ativo ? 'ativo cheio' : ''}" id="bt-est-ativo" data-est-toggle="ativo" aria-pressed="${cfg.ativo ? 'true' : 'false'}">${cfg.ativo ? 'Ligado' : 'Ativar Estúdio'}</button>
            <button type="button" class="bt p" id="bt-est-calibrar" data-est-acao="calibrar" data-dica="Analisa a luz atual do seu ambiente e calibra automaticamente">${I('raio', 'p')}<span>Calibrar Luz</span></button>
          </div>
        </div>

        <div class="cam-est-presets" role="group" aria-label="Perfis de câmera cinema">
          ${presets.map(p => `<button type="button" class="bt p cam-est-preset ${cfg.ativo && cfg.preset === p.id ? 'ativo cheio' : ''}" data-est-preset="${esc(p.id)}" data-dica="${esc(p.desc)}">${esc(p.nome)}</button>`).join('')}
        </div>

        <div class="cam-est-barra-comp">
          <span class="suave peq">Visão Noturna &amp; Térmico</span>
          <div class="segmentos" role="group" aria-label="Modo de visão computacional">
            <button type="button" class="bt ${(cfg.modo_visao || 'normal') === 'normal' ? 'ativo' : ''}" data-est-visao="normal"><b>Normal</b></button>
            <button type="button" class="bt ${cfg.modo_visao === 'noturno_cor' ? 'ativo' : ''}" data-est-visao="noturno_cor" data-dica="Visão noturna real: exposição longa UVC + CLAHE + limpeza temporal de ruído"><b>Noturno Cor</b></button>
            <button type="button" class="bt ${cfg.modo_visao === 'noturno_nvg' ? 'ativo' : ''}" data-est-visao="noturno_nvg" data-dica="Visão noturna real com fósforo verde tático P43"><b>NVG Verde</b></button>
            <button type="button" class="bt ${cfg.modo_visao === 'termico' ? 'ativo' : ''}" data-est-visao="termico" data-dica="Simulador visual FLIR Ironbow (webcam USB comum não lê calor real)"><b>Térmico Sim.</b></button>
          </div>
        </div>

        <div class="cam-est-barra-comp">
          <span class="suave peq">Comparação ao vivo</span>
          <div class="segmentos" role="group" aria-label="Comparar antes e depois">
            <button type="button" class="bt ${cfg.comparacao === 'depois' ? 'ativo' : ''}" data-est-comp="depois"><b>Depois</b></button>
            <button type="button" class="bt ${cfg.comparacao === 'dividido' ? 'ativo' : ''}" data-est-comp="dividido"><b>Dividido 50/50</b></button>
            <button type="button" class="bt ${cfg.comparacao === 'antes' ? 'ativo' : ''}" data-est-comp="antes"><b>Antes</b></button>
          </div>
        </div>

        <div class="cam-est-win-row">
          <label class="cam-est-check">
            <input type="checkbox" id="chk-est-win" data-est-check="manter_uvc_windows" ${cfg.manter_uvc_windows ? 'checked' : ''}>
            <span>Manter calibração para outros apps <b>(Meet, Discord, OBS)</b></span>
          </label>
          <div class="linha u-g6 u-wrap">
            <button type="button" class="bt p" data-est-acao="aplicar-win" data-dica="Grava a calibração UVC direto no chip da webcam do Windows">Aplicar no Windows</button>
            <button type="button" class="bt p" data-est-acao="restaurar" data-dica="Restaura a câmera para o padrão original de fábrica">Restaurar Padrão</button>
          </div>
        </div>

        <p class="suave peq cam-est-diag" id="cam-est-diag">${analise && analise.diagnostico ? esc(analise.diagnostico) : 'Dica do Reel: desligue a Exposição Automática, ajuste Exposição (-6) e Proteção de Branco para eliminar aspecto lavado.'}</p>

        <details class="gpc-disclosure cam-est-detalhes" id="cam-est-detalhes">
          <summary>Ajuste Fino Pro (UVC Hardware + Cor Cinema)</summary>
          <div class="cam-est-grade">
            <div class="cam-est-col">
              <div class="cam-est-subtit">Hardware da Câmera (UVC · 0% CPU)</div>
              <div class="cam-est-toggles">
                <label class="cam-est-check">
                  <input type="checkbox" data-est-check="auto_exposicao" ${cfg.auto_exposicao ? 'checked' : ''}>
                  <span>Exposição Automática</span>
                </label>
                <label class="cam-est-check">
                  <input type="checkbox" data-est-check="auto_wb" ${cfg.auto_wb ? 'checked' : ''}>
                  <span>Balanço de Branco Auto</span>
                </label>
                <label class="cam-est-check">
                  <input type="checkbox" data-est-check="backlight" ${cfg.backlight ? 'checked' : ''}>
                  <span>Compensação de Fundo (BLC)</span>
                </label>
              </div>
              ${htmlSliders(SLIDERS_UVC)}
            </div>
            <div class="cam-est-col">
              <div class="cam-est-subtit">Tratamento Cinema (Tempo Real · 30 FPS)</div>
              ${htmlSliders(SLIDERS_CINEMA)}
            </div>
          </div>
        </details>
      </div>`;
    }

    function sincronizarDOM() {
      const card = $('#cam-est-card');
      if (!card) return;
      card.classList.toggle('ativo', !!cfg.ativo);

      const presetInfo = presets.find(p => p.id === cfg.preset);
      const st = $('#cam-est-status');
      if (st) {
        st.textContent = cfg.ativo
          ? `Ativo · ${presetInfo ? presetInfo.nome : 'Personalizado'}${cfg.manter_uvc_windows ? ' · Vale no Windows' : ''}`
          : 'Desligado (câmera padrão)';
      }

      const btAt = $('#bt-est-ativo');
      if (btAt) {
        btAt.textContent = cfg.ativo ? 'Ligado' : 'Ativar Estúdio';
        btAt.classList.toggle('ativo', !!cfg.ativo);
        btAt.classList.toggle('cheio', !!cfg.ativo);
        btAt.setAttribute('aria-pressed', cfg.ativo ? 'true' : 'false');
      }

      card.querySelectorAll('[data-est-preset]').forEach(b => {
        const on = !!(cfg.ativo && cfg.preset === b.dataset.estPreset);
        b.classList.toggle('ativo', on);
        b.classList.toggle('cheio', on);
      });

      card.querySelectorAll('[data-est-comp]').forEach(b => {
        b.classList.toggle('ativo', cfg.comparacao === b.dataset.estComp);
      });

      const mvAtual = cfg.modo_visao || 'normal';
      card.querySelectorAll('[data-est-visao]').forEach(b => {
        b.classList.toggle('ativo', mvAtual === b.dataset.estVisao);
      });

      card.querySelectorAll('[data-est-check]').forEach(chk => {
        const k = chk.dataset.estCheck;
        chk.checked = Boolean(cfg[k]);
      });

      [...SLIDERS_UVC, ...SLIDERS_CINEMA].forEach(item => {
        const inp = card.querySelector(`[data-est-slider="${item.k}"]`);
        const lbl = $('#cam-est-val-' + item.k);
        const val = cfg[item.k] != null ? cfg[item.k] : 0;
        const travado = !!(item.depAuto && cfg[item.depAuto]);
        if (inp) {
          if (document.activeElement !== inp) inp.value = String(val);
          inp.disabled = travado;
          const wrap = inp.closest('.cam-est-slider');
          if (wrap) wrap.classList.toggle('desabilitado', travado);
        }
        if (lbl) lbl.textContent = fmtValor(item, val);
      });

      const diag = $('#cam-est-diag');
      if (diag && analise && analise.diagnostico) {
        diag.textContent = analise.diagnostico;
      }
    }

    function enviarPatchImediato(patch, msgSucesso) {
      Object.assign(cfg, patch);
      sincronizarDOM();
      return pedirEstudio('webcam_estudio_aplicar', patch).then(r => {
        if (r && r.config) cfg = Object.assign({}, cfg, r.config);
        if (r && r.analise) analise = r.analise;
        sincronizarDOM();
        if (msgSucesso) aviso('camera', msgSucesso, 2000);
        return r;
      }).catch(e => { erro(e); });
    }

    function agendarPatchSlider(k, valor) {
      cfg[k] = valor;
      cfg.ativo = true;
      cfg.preset = 'personalizado';
      filaPatch[k] = valor;
      filaPatch.ativo = true;
      filaPatch.preset = 'personalizado';
      sincronizarDOM();
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        const envio = Object.assign({}, filaPatch);
        filaPatch = {};
        pedirEstudio('webcam_estudio_aplicar', envio).then(r => {
          if (r && r.config) {
            // Não sobrescreve slider enquanto o usuário ainda estiver arrastando outro controle
            cfg = Object.assign({}, cfg, r.config);
            sincronizarDOM();
          }
        }).catch(() => { });
      }, 90);
    }

    function carregarEstudio(forcar) {
      if (buscando || (carregado && !forcar) || !pcLigado()) return;
      buscando = true;
      pedirEstudio('webcam_estudio_obter').then(r => {
        if (r && r.ok) {
          if (r.config) cfg = Object.assign({}, cfg, r.config);
          if (Array.isArray(r.presets) && r.presets.length) presets = r.presets;
          if (r.analise) analise = r.analise;
          carregado = true;
          sincronizarDOM();
        }
      }).catch(() => { }).finally(() => { buscando = false; });
    }

    function montarEventosEstudio() {
      const card = $('#cam-est-card');
      if (!card) return;
      carregarEstudio(false);

      const btAt = $('#bt-est-ativo');
      if (btAt) {
        btAt.addEventListener('click', () => {
          const prox = !cfg.ativo;
          const patch = prox && cfg.preset === 'cru'
            ? { preset: 'estudio_pro', aplicar_preset: true, ativo: true }
            : { ativo: prox };
          enviarPatchImediato(patch, prox ? 'Estúdio Pro ativado na webcam' : 'Estúdio Pro desligado');
        });
      }

      card.querySelectorAll('[data-est-preset]').forEach(b => {
        b.addEventListener('click', () => {
          const pid = b.dataset.estPreset;
          if (PRESET_VALS[pid]) Object.assign(cfg, PRESET_VALS[pid], { preset: pid });
          const ativoPreset = pid !== 'cru';
          enviarPatchImediato(
            { preset: pid, aplicar_preset: true, ativo: ativoPreset },
            `Perfil aplicado: ${b.textContent.trim()}`
          );
        });
      });

      card.querySelectorAll('[data-est-comp]').forEach(b => {
        b.addEventListener('click', () => {
          const modo = b.dataset.estComp;
          const patch = { comparacao: modo };
          if (!cfg.ativo && modo !== 'antes') patch.ativo = true;
          enviarPatchImediato(patch);
        });
      });

      card.querySelectorAll('[data-est-visao]').forEach(b => {
        b.addEventListener('click', () => {
          const mv = b.dataset.estVisao;
          const mapaPreset = { noturno_cor: 'visao_noturna', noturno_nvg: 'noturno_nvg', termico: 'termico_sim' };
          const pid = mapaPreset[mv];
          if (pid && PRESET_VALS[pid]) {
            Object.assign(cfg, PRESET_VALS[pid], { preset: pid });
            enviarPatchImediato(
              { preset: pid, aplicar_preset: true, ativo: true },
              mv === 'termico'
                ? 'Modo Térmico (simulação visual FLIR Ironbow) ativado'
                : 'Visão Noturna Real ativada no backend (UVC + CLAHE + Denoise)'
            );
          } else {
            enviarPatchImediato({ modo_visao: 'normal', ativo: true }, 'Modo de visão normal restaurado');
          }
        });
      });

      card.querySelectorAll('[data-est-check]').forEach(chk => {
        chk.addEventListener('change', () => {
          const k = chk.dataset.estCheck;
          const v = k === 'backlight' ? (chk.checked ? 1 : 0) : Boolean(chk.checked);
          const patch = { [k]: v };
          if (k !== 'manter_uvc_windows') patch.ativo = true;
          enviarPatchImediato(
            patch,
            k === 'manter_uvc_windows'
              ? (chk.checked ? 'Calibração mantida para Meet, Discord e OBS' : 'Câmera volta ao padrão ao fechar o NOPC')
              : null
          );
        });
      });

      card.querySelectorAll('[data-est-slider]').forEach(inp => {
        const k = inp.dataset.estSlider;
        const item = [...SLIDERS_UVC, ...SLIDERS_CINEMA].find(x => x.k === k);
        inp.addEventListener('input', () => {
          const v = Number(inp.value);
          const lbl = $('#cam-est-val-' + k);
          if (lbl && item) lbl.textContent = fmtValor(item, v);
          agendarPatchSlider(k, v);
        });
      });

      const btCal = card.querySelector('[data-est-acao="calibrar"]');
      if (btCal) {
        btCal.addEventListener('click', () => {
          if (calibrando) return;
          calibrando = true;
          btCal.disabled = true;
          aviso('camera', 'Analisando a luz do ambiente…', 1800);
          pedirEstudio('webcam_estudio_calibrar').then(r => {
            if (r && r.ok) {
              if (r.config) cfg = Object.assign({}, cfg, r.config);
              if (r.analise) analise = r.analise;
              sincronizarDOM();
              aviso('ok', (r.analise && r.analise.diagnostico) || 'Calibração concluída!', 3500);
            } else if (r && r.erro) {
              erro(new Error(r.erro));
            }
          }).catch(e => erro(e)).finally(() => {
            calibrando = false;
            btCal.disabled = false;
          });
        });
      }

      const btWin = card.querySelector('[data-est-acao="aplicar-win"]');
      if (btWin) {
        btWin.addEventListener('click', () => {
          btWin.disabled = true;
          pedirEstudio('webcam_estudio_aplicar_windows').then(r => {
            if (r && r.config) cfg = Object.assign({}, cfg, r.config);
            sincronizarDOM();
            if (r && r.windows_uvc && r.windows_uvc.ok === false) {
              erro(new Error(r.windows_uvc.erro || 'Não foi possível aplicar no Windows'));
            } else {
              aviso('ok', 'Calibração UVC gravada no chip da câmera para Meet, Discord e OBS!', 3000);
            }
          }).catch(e => erro(e)).finally(() => { btWin.disabled = false; });
        });
      }

      const btRes = card.querySelector('[data-est-acao="restaurar"]');
      if (btRes) {
        btRes.addEventListener('click', () => {
          pedirEstudio('webcam_estudio_restaurar').then(r => {
            if (r && r.config) cfg = Object.assign({}, cfg, r.config);
            analise = null;
            sincronizarDOM();
            const diag = $('#cam-est-diag');
            if (diag) diag.textContent = 'Câmera restaurada para o padrão original de fábrica.';
            aviso('ok', 'Webcam restaurada para o padrão de fábrica', 2200);
          }).catch(e => erro(e));
        });
      }
    }

    return {
      htmlCardEstudio,
      montarEventosEstudio,
      carregarEstudio,
    };
  };
})();
