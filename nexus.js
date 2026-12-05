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

  /* ------------------------------------------------------------------ cálculo de matiz da esfera pela paleta ativa */
  function calcularFiltroEsfera() {
    try {
      const ds = getComputedStyle(document.documentElement).getPropertyValue('--ds').trim();
      const m = ds.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
      if (!m) return '';
      let r = +m[1] / 255, g = +m[2] / 255, b = +m[3] / 255;
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      // Cor neutra/branca/prata -> dessatura suavemente mantendo brilho limpo
      if (d < 0.08) return 'saturate(0.18) brightness(1.18)';
      let h = 0;
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      else if (max === g) h = ((b - r) / d + 2) * 60;
      else h = ((r - g) / d + 4) * 60;
      // Vídeo base da esfera é azul elétrico (~206 deg)
      const rot = Math.round(h - 206);
      return `hue-rotate(${rot}deg) saturate(1.12)`;
    } catch (_) {
      return '';
    }
  }

  function htmlEsfera(opcoes) {
    const o = opcoes || {};
    const tam = o.tamanho || 148;
    const est = o.estado || 'ocioso'; // ocioso | ouvindo | pensando | falando
    const mudo = !!o.mudo;
    const filtro = calcularFiltroEsfera();
    const reduzMov = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const midia = reduzMov
      ? `<img class="nx-orb-vid" src="video/nexus_orb_poster.jpg" alt="Esfera NEXUS" style="filter:${filtro}">`
      : `<video class="nx-orb-vid" src="video/nexus_orb.mp4" poster="video/nexus_orb_poster.jpg" autoplay muted loop playsinline preload="metadata" style="filter:${filtro}"></video>`;
    return `<div class="nx-orb-wrap nx-est-${esc(est)} ${mudo ? 'nx-mudo' : ''}" style="width:${tam}px;height:${tam}px" data-nx-orb="1">
      <div class="nx-orb-halo" aria-hidden="true"></div>
      <div class="nx-orb-core">${midia}</div>
      ${mudo ? `<span class="nx-orb-mudo-badge" aria-label="Microfone do PC pausado">${I('microfone_off', 'p')}</span>` : ''}
    </div>`;
  }

  function atualizarEstadoEsferas(estado, mudo) {
    const rate = { ocioso: 0.65, ouvindo: 1.2, pensando: 1.45, falando: 1.05 }[estado] || 0.7;
    const filtro = calcularFiltroEsfera();
    document.querySelectorAll('[data-nx-orb="1"]').forEach(w => {
      w.classList.remove('nx-est-ocioso', 'nx-est-ouvindo', 'nx-est-pensando', 'nx-est-falando');
      w.classList.add('nx-est-' + (estado || 'ocioso'));
      if (mudo != null) w.classList.toggle('nx-mudo', !!mudo);
      const vid = w.querySelector('video.nx-orb-vid');
      if (vid) {
        vid.style.filter = filtro;
        try { vid.playbackRate = rate; } catch (_) {}
      }
      const img = w.querySelector('img.nx-orb-vid');
      if (img) img.style.filter = filtro;
    });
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
      const cfg = (st && st.config) || { mic_ativo: true, voz_motor: 'edge', voz_edge: 'pt-BR-AntonioNeural', hud_visivel: true, biometria_sensivel: true };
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
        const motorSel = cfg.voz_motor === 'piper' ? 'piper' : (cfg.voz_edge === 'pt-BR-FabioNeural' ? 'edge_fabio' : (cfg.voz_motor === 'navegador' ? 'navegador' : 'edge_antonio'));
        corpo = `
          <div class="col" style="gap:10px">
            <div class="nx-central-topo">
              ${htmlEsfera({ tamanho: 84, estado: 'ocioso', mudo: !cfg.mic_ativo })}
              <div class="col" style="gap:4px;flex:1;min-width:0">
                <div class="linha" style="gap:6px;flex-wrap:wrap">
                  <b style="font-size:1.05rem">NEXUS Ativo</b>
                  <span class="fin-tag ok">R$ 0 · Grátis</span>
                  ${st.vosk_pronto ? '<span class="fin-tag">Vosk PT-BR Offline</span>' : ''}
                </div>
                <span class="suave peq">Diga <b>"Nexus"</b> perto do PC, use <b>Ctrl+Shift+Espaço</b> ou toque na esfera no celular.</span>
              </div>
            </div>

            <div class="linha sep" style="padding:4px 0"><span class="linha">${I('microfone', 'p')}Escuta contínua "Nexus" no PC</span><button type="button" class="chave ${cfg.mic_ativo ? 'on' : ''}" data-nx-cfg="mic_ativo" role="switch" aria-checked="${cfg.mic_ativo}" aria-label="Escuta contínua Nexus no PC"></button></div>
            <div class="linha sep" style="padding:4px 0"><span class="linha">${I('tela', 'p')}Mini esfera flutuante no Windows</span><button type="button" class="chave ${cfg.hud_visivel ? 'on' : ''}" data-nx-cfg="hud_visivel" role="switch" aria-checked="${cfg.hud_visivel}" aria-label="Mini esfera flutuante no Windows"></button></div>
            <div class="linha sep" style="padding:4px 0"><span class="linha">${I('seguranca', 'p')}Face ID vocal em ações sensíveis</span><button type="button" class="chave ${cfg.biometria_sensivel ? 'on' : ''}" data-nx-cfg="biometria_sensivel" role="switch" aria-checked="${cfg.biometria_sensivel}" aria-label="Face ID vocal em ações sensíveis"></button></div>

            <h4 class="sub">${I('voz_premium', 'p')}Voz gratuita do NEXUS (R$ 0)</h4>
            <div class="segmentos" style="width:100%;justify-content:space-between;flex-wrap:wrap">
              <button type="button" class="bt p ${motorSel === 'edge_antonio' ? 'ativo' : ''}" data-nx-voz="edge_antonio">Antonio</button>
              <button type="button" class="bt p ${motorSel === 'edge_fabio' ? 'ativo' : ''}" data-nx-voz="edge_fabio">Fabio</button>
              <button type="button" class="bt p ${motorSel === 'piper' ? 'ativo' : ''}" data-nx-voz="piper">Offline</button>
              <button type="button" class="bt p ${motorSel === 'navegador' ? 'ativo' : ''}" data-nx-voz="navegador">Aparelho</button>
            </div>
            <div class="linha" style="gap:8px;flex-wrap:wrap">
              <button type="button" class="bt fin-bt-txt" data-nx-acao="testar-voz">${I('play', 'p')}<span>Testar voz do NEXUS</span></button>
            </div>

            <h4 class="sub">${I('biometria', 'p')}Face ID da sua voz (${bio.amostras}/${bio.recomendado})</h4>
            <div class="suave peq">${bio.cadastrada ? 'Sua assinatura vocal está salva só no PC e protege desligar, finanças e desbloqueio.' : 'Grave 3 frases curtas de ~3s para o NEXUS reconhecer que é você falando nas ações sensíveis.'}</div>
            <div class="linha" style="gap:8px;flex-wrap:wrap">
              <button type="button" class="bt fin-bt-txt cheio" data-nx-acao="gravar-bio" ${state.gravandoBio ? 'disabled' : ''}>${I('microfone', 'p')}<span>${state.gravandoBio ? 'Gravando (~3s)… fale agora!' : (bio.amostras >= bio.recomendado ? 'Reforçar voz' : `Gravar frase ${bio.amostras + 1}/3`)}</span></button>
              ${bio.cadastrada ? `<button type="button" class="bt fin-bt-txt perigo" data-nx-acao="apagar-bio">${I('lixeira', 'p')}<span>Apagar voz</span></button>` : ''}
            </div>
          </div>`;
      } else if (state.abaModal === 'botoes') {
        const winBtns = (state.botoes && state.botoes.windows) || [];
        const panBtns = (state.botoes && state.botoes.painel) || [];
        corpo = `
          <div class="col" style="gap:10px">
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
              </div>`).join('') : `<div class="vazio" style="padding:18px 8px"><span class="suave peq">Nenhum botão do Windows salvo ainda. Diga "Nexus, clica em [nome]" ou "Nexus, lembrar botão [apelido]".</span></div>`}
            </div>
          </div>`;
      } else {
        const itens = state.historico || [];
        corpo = `
          <div class="col" style="gap:8px">
            <div class="suave peq">Registro auditável dos últimos ${itens.length} comandos de voz e verificações de segurança.</div>
            <div class="lista">
              ${itens.length ? itens.map(h => {
                const dt = new Date((h.ts || 0) * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
                const tagCls = h.status === 'bloqueado_voz' ? 'critico' : (h.status === 'ok' ? 'ok' : 'aviso');
                const tagTxt = h.status === 'bloqueado_voz' ? 'Bloqueado (voz)' : (h.rota === 'ia' ? 'IA' : '0-token');
                return `<div class="item" style="min-height:54px">
                  <div class="meio">
                    <b>${esc(h.texto)}</b>
                    <span>${dt} · ${esc(h.resposta || h.intencao)}</span>
                  </div>
                  <span class="fin-tag ${tagCls}">${tagTxt}</span>
                </div>`;
              }).join('') : `<div class="vazio" style="padding:18px 8px"><span class="suave peq">Nenhum comando registrado ainda.</span></div>`}
            </div>
          </div>`;
      }

      api.folha(`
        <div class="linha sep" style="margin-bottom:10px">
          <span class="linha">${I('voz_premium', 'g')}<h3>NEXUS · Voz &amp; Memória</h3></span>
          <button type="button" class="bt p r" data-folha="ok" aria-label="Fechar">${I('cancelar', 'p')}</button>
        </div>
        <div class="segmentos" style="margin-bottom:12px">${segAba}</div>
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
        raiz.querySelectorAll('[data-nx-voz]').forEach(b => b.addEventListener('click', async () => {
          const v = b.dataset.nxVoz;
          const payload = v === 'piper' ? { voz_motor: 'piper' }
            : v === 'navegador' ? { voz_motor: 'navegador' }
            : v === 'edge_fabio' ? { voz_motor: 'edge', voz_edge: 'pt-BR-FabioNeural' }
            : { voz_motor: 'edge', voz_edge: 'pt-BR-AntonioNeural' };
          try {
            const r = await pedir(cx, 'nexus_config', payload);
            if (r && r.config && state.status) state.status.config = r.config;
            api.aviso('ok', 'Voz do NEXUS atualizada (R$ 0)');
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
              const r = await pedir(cx, 'nexus_falar', { texto: 'Olá! Eu sou o Nexus, seu assistente gratuito e integrado ao Gerenciador PC.' }, 20000);
              if (r && r.mp3 && window.Voz) {
                window.Voz.guardarAudio('nx_teste', r.mp3);
                window.Voz.falar('nx_teste');
              } else if (window.Voz) {
                window.Voz.falarNavegador('Olá! Eu sou o Nexus.');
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
    atualizarEstadoEsferas,
    calcularFiltroEsfera,
    sincronizarBotoesPainel,
    executarComando,
    executarAcaoPainel,
    abrirCentral,
    pedir,
    status: () => state.status,
  };
})();
