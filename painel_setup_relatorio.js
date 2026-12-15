/* NOPC — Módulo Meu Setup, Links de Afiliado e Relatório Técnico */
(function () {
  'use strict';
  window.GPCMod = window.GPCMod || {};
  window.GPCMod.criarSetupRelatorio = function (ctx) {
    const {
      $, I, cache, cacheTs, gravarSnap, esc, bytes, n1, duracao, btn,
      carregando, vazio, grafico, anel, aviso, erro, folha, pcLigado,
      render, PAG, offline,
    } = ctx;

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
    if (!ctx.cx) throw new Error('Sem conexão com o PC');
    if (ctx.cx.demo) {
      if (ctx.cx.pedirWebrtc) return ctx.cx.pedirWebrtc(acao, args || {});
      return ctx.cx.pedir(acao, args || {});
    }
    // Tenta primeiro via servico_webrtc (porta 8767 + MQTT criptografado — funciona imediato sem precisar reiniciar EXE)
    if (ctx.cx.pedirWebrtc) {
      try {
        const r = await ctx.cx.pedirWebrtc(acao, args || {}, { tempo: 22000 });
        if (r && !r.erro) return r;
      } catch (_) { }
    }
    return ctx.cx.pedir(acao, args || {}, { tempo: 22000 });
  }

  async function carregarSetupPC(forcarRescan) {
    if (!ctx.cx || setupBuscando) return;
    if (!pcLigado() && !ctx.cx.demo) return;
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
      if (ctx.pagina === 'relatorio') render();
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
        if (ctx.pagina === 'relatorio') render();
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
      if (!pcLigado() && !relatorio && !(ctx.cx && ctx.cx.demo)) return offline();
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
      const pS = (cache.saude && cacheTs.saude && agora - cacheTs.saude < 30000) ? Promise.resolve(cache.saude) : ctx.cx.pedir('saude').then(r => { cache.saude = r; cacheTs.saude = Date.now(); gravarSnap('saude', r); return r; });
      const pA = (cache.arm && cacheTs.arm && agora - cacheTs.arm < 60000) ? Promise.resolve(cache.arm) : ctx.cx.pedir('armazenamento').then(r => { cache.arm = r; cacheTs.arm = Date.now(); gravarSnap('arm', r); return r; });
      const pAp = (cache.apps && cacheTs.apps && agora - cacheTs.apps < 300000) ? Promise.resolve(cache.apps) : ctx.cx.pedir('apps', {}, { tempo: 40000 }).then(r => { cache.apps = r; cacheTs.apps = Date.now(); gravarSnap('apps', r); return r; });
      const pH = (ctx.historico && agora - ctx.ultimoHistorico < 300000) ? Promise.resolve(ctx.historico) : ctx.cx.pedir('historico').then(r => { ctx.historico = r; ctx.ultimoHistorico = Date.now(); return r; });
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
    try { css = (await Promise.all(['app.css', 'hig_componentes.css', 'waves_layout.css'].map(u => fetch(u).then(r => r.ok ? r.text() : '').catch(() => '')))).join('\n'); } catch (e) { }
    css = css.replace(/@font-face[^}]+}/g, '');
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Relatório - ${esc(relatorio.s.nome)}</title><style>${css} body{padding:24px} .relatorio{max-width:900px;margin:0 auto}</style></head><body><section class="cartao vidro relatorio">${$('#relatorio').innerHTML}</section></body></html>`;
    baixar(`relatorio-pc-${relatorio.data.toISOString().slice(0, 10)}.html`, html, 'text/html');
  }


    return {
      getRelatorio: () => relatorio,
      setRelatorioAba: v => { relatorioAba = v; },
      resetar: () => { relatorio = null; setupDados = null; setupAlterado = false; },
      carregarSetupPC,
      salvarSetupPC,
      exportarPdfSetup,
      copiarTextoSetup,
      folhaAdicionarItemSetup,
      gerarRelatorio,
      baixar,
      baixarRelatorio,
    };
  };
})();
