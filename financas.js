/* Gerenciador PC — Módulo Finanças Inteligentes (Mercado Pago + Fluxo 30d + IA Híbrida)
   Carregado sob demanda (lazy-load) para manter o boot do painel ultraleve. */
(function () {
  'use strict';

  const CHAVE_DISCRETO = 'gpc_fin_discreto';
  const CHAVE_SNAP = 'gpc_snap_fin_dash';
  function podePersistirFin() {
    return !state.discreto && !(window.Trava && window.Trava.ativa && window.Trava.ativa());
  }
  function lerSnapFin() {
    if (!podePersistirFin()) return null;
    try {
      const o = JSON.parse(localStorage.getItem(CHAVE_SNAP) || 'null');
      if (o && o.v && o.ts && (Date.now() - o.ts < 6 * 3600 * 1000)) return o.v;
    } catch (_) { }
    return null;
  }
  function gravarSnapFin(v) {
    try {
      if (!podePersistirFin() || !v) { localStorage.removeItem(CHAVE_SNAP); return; }
      localStorage.setItem(CHAVE_SNAP, JSON.stringify({ ts: Date.now(), v }));
    } catch (_) { }
  }
  const state = {
    escopo: 'tudo',       // tudo | negocio | pessoal
    periodo: 'mes_atual', // mes_atual | mes_anterior | 30d | 90d | 6m
    busca: '',
    categoria: '',
    discreto: (() => { try { return localStorage.getItem(CHAVE_DISCRETO) === '1'; } catch (_) { return false; } })(),
    dados: null,
    carregando: false,
    erro: '',
    analiseIA: '',
    analisandoIA: false,
    sincronizando: false,
    classificandoIA: false,
    _cx: null,
    _api: null,
    _raiz: null,
  };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const I = (k, e) => (window.icone ? window.icone(k, e) : '');

  function fmtBRL(v, comSinal) {
    if (state.discreto) return 'R$ ••••';
    const n = Number(v || 0);
    const abs = Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (comSinal) return (n >= 0 ? '+R$ ' : '-R$ ') + abs;
    return (n < 0 ? '-R$ ' : 'R$ ') + abs;
  }

  function fmtDelta(d, inverterCor) {
    if (d == null || isNaN(d)) return '';
    const n = Number(d);
    const pos = n >= 0;
    const bom = inverterCor ? !pos : pos;
    const cls = bom ? 'fin-delta-ok' : 'fin-delta-bad';
    return `<span class="fin-delta ${cls}">${pos ? '▲' : '▼'} ${Math.abs(n).toFixed(1).replace('.', ',')}%</span>`;
  }

  /* ------------------------------------------------------------------ Demo fallback offline */
  function gerarDemoOffline(escopo, periodo, busca, categoria) {
    const hoje = new Date();
    const txs = [];
    let seed = 42;
    const rnd = (a, b) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return a + (seed / 0x7fffffff) * (b - a); };
    const clientes = ['Pix Cliente Lucas', 'Venda Point Loja', 'Link Pagamento Serviço', 'Pix Consultoria', 'Venda Mercado Livre'];
    const dn = [['Meta Ads Tráfego', 'Anúncios / Tráfego', 180, 340], ['Anthropic / Ferramentas IA', 'Ferramentas / Software', 95, 160], ['Fornecedor Insumos', 'Fornecedores', 240, 520]];
    const dp = [['Supermercado Assaí', 'Mercado', 160, 390], ['iFood Jantar', 'Alimentação', 42, 96], ['Uber Corridas', 'Transporte', 22, 58], ['Farmácia Drogasil', 'Saúde', 38, 120]];
    const dias = periodo === '6m' ? 180 : periodo === '90d' ? 90 : 30;
    let id = 9001;
    for (let i = dias; i >= 0; i--) {
      const d = new Date(hoje.getTime() - i * 86400000);
      const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0');
      const dTxt = `${dd}/${mm} · 14:10`;
      if (d.getDay() !== 0 && rnd(0, 1) < 0.72) {
        const bruto = +rnd(140, 650).toFixed(2);
        const taxa = +(bruto * 0.032).toFixed(2);
        const liq = +(bruto - taxa).toFixed(2);
        const desc = clientes[Math.floor(rnd(0, clientes.length)) % clientes.length];
        txs.push({ id: id++, origem: 'demo', data_ts: Math.floor(d.getTime() / 1000), data_txt: dTxt, tipo: 'receita', escopo: 'negocio', valor_bruto: bruto, taxa_mp: taxa, valor_liquido: liq, categoria: 'Vendas', descricao: desc, contraparte: desc, metodo: 'pix', confianca_ia: 0.96, notas: '' });
      }
      if (d.getDate() % 7 === 0) {
        const x = dn[d.getDate() % dn.length];
        const v = +rnd(x[2], x[3]).toFixed(2);
        txs.push({ id: id++, origem: 'demo', data_ts: Math.floor(d.getTime() / 1000), data_txt: dTxt, tipo: 'despesa', escopo: 'negocio', valor_bruto: v, taxa_mp: 0, valor_liquido: v, categoria: x[1], descricao: x[0], contraparte: x[0], metodo: 'credit_card', confianca_ia: 0.95, notas: '' });
      }
      if (rnd(0, 1) < 0.5) {
        const x = dp[Math.floor(rnd(0, dp.length)) % dp.length];
        const v = +rnd(x[2], x[3]).toFixed(2);
        txs.push({ id: id++, origem: 'demo', data_ts: Math.floor(d.getTime() / 1000), data_txt: dTxt, tipo: 'despesa', escopo: 'pessoal', valor_bruto: v, taxa_mp: 0, valor_liquido: v, categoria: x[1], descricao: x[0], contraparte: x[0], metodo: 'debit_card', confianca_ia: 0.92, notas: '' });
      }
    }
    txs.reverse();
    const txEsc = escopo === 'tudo' ? txs : txs.filter(t => t.escopo === escopo);
    const recB = +txEsc.filter(t => t.tipo === 'receita').reduce((a, b) => a + b.valor_bruto, 0).toFixed(2);
    const recL = +txEsc.filter(t => t.tipo === 'receita').reduce((a, b) => a + b.valor_liquido, 0).toFixed(2);
    const desp = +txEsc.filter(t => t.tipo === 'despesa').reduce((a, b) => a + b.valor_liquido, 0).toFixed(2);
    const taxas = +txEsc.filter(t => t.tipo === 'receita').reduce((a, b) => a + b.taxa_mp, 0).toFixed(2);
    const lucro = +(recL - desp).toFixed(2);
    const saldo = 4862.45;

    const buckets = new Map();
    txEsc.forEach(t => {
      const k = t.data_txt.slice(0, 5);
      const b = buckets.get(k) || { chave: k, rotulo: k, receitas: 0, despesas: 0, saldo_dia: saldo };
      if (t.tipo === 'receita') b.receitas += t.valor_liquido;
      else if (t.tipo === 'despesa') b.despesas += t.valor_liquido;
      buckets.set(k, b);
    });
    const hist = Array.from(buckets.values()).reverse().slice(-20);
    let sAcc = saldo;
    for (let i = hist.length - 1; i >= 0; i--) {
      hist[i].saldo_dia = +sAcc.toFixed(2);
      sAcc -= (hist[i].receitas - hist[i].despesas);
    }

    const recs = [
      { id: 1, nome: 'Aluguel + Condomínio', tipo: 'despesa', escopo: 'pessoal', categoria: 'Moradia', valor: 1250, dia_vencimento: 10, paga_mes: hoje.getDate() > 10, dias_restantes: 10 - hoje.getDate(), vencida: false },
      { id: 2, nome: 'Internet Fibra + Celular', tipo: 'despesa', escopo: 'pessoal', categoria: 'Contas Fixas', valor: 139.9, dia_vencimento: 15, paga_mes: hoje.getDate() > 15, dias_restantes: 15 - hoje.getDate(), vencida: false },
      { id: 3, nome: 'DAS MEI Mensal', tipo: 'despesa', escopo: 'negocio', categoria: 'Impostos / MEI', valor: 75.6, dia_vencimento: 20, paga_mes: hoje.getDate() > 20, dias_restantes: 20 - hoje.getDate(), vencida: false },
      { id: 4, nome: 'Ferramentas IA & Cloud', tipo: 'despesa', escopo: 'negocio', categoria: 'Ferramentas / Software', valor: 149, dia_vencimento: 25, paga_mes: hoje.getDate() > 25, dias_restantes: 25 - hoje.getDate(), vencida: false },
      { id: 5, nome: 'Contrato Mensal Recorrente', tipo: 'receita', escopo: 'negocio', categoria: 'Serviços', valor: 1800, dia_vencimento: 5, paga_mes: hoje.getDate() > 5, dias_restantes: 5 - hoje.getDate(), vencida: false },
    ].filter(r => escopo === 'tudo' || r.escopo === escopo);

    const projDias = [];
    let sp = saldo;
    for (let s = 1; s <= 30; s++) {
      const df = new Date(hoje.getTime() + s * 86400000);
      let rr = 0, dr = 0;
      const evs = [];
      recs.forEach(r => {
        if (r.dia_vencimento === df.getDate()) {
          if (r.tipo === 'receita') rr += r.valor; else dr += r.valor;
          evs.push({ nome: r.nome, tipo: r.tipo, valor: r.valor });
        }
      });
      sp = +(sp + rr - dr + 42).toFixed(2);
      projDias.push({ dia: df.toISOString().slice(0, 10), rotulo: `${String(df.getDate()).padStart(2, '0')}/${String(df.getMonth() + 1).padStart(2, '0')}`, saldo_proj: sp, receitas_rec: rr, despesas_rec: dr, eventos: evs, alerta: sp < 500 });
    }

    const catMap = {};
    txEsc.filter(t => t.tipo === 'despesa').forEach(t => {
      catMap[t.categoria] = catMap[t.categoria] || { categoria: t.categoria, total: 0, qtd: 0, escopo: t.escopo };
      catMap[t.categoria].total += t.valor_liquido;
      catMap[t.categoria].qtd += 1;
    });
    if (taxas > 0 && escopo !== 'pessoal') catMap['Taxas MP'] = { categoria: 'Taxas MP', total: taxas, qtd: txEsc.filter(t => t.taxa_mp > 0).length, escopo: 'negocio' };
    const totC = Object.values(catMap).reduce((a, b) => a + b.total, 0) || 1;
    const cats = Object.values(catMap).map(c => Object.assign(c, { total: +c.total.toFixed(2), pct: +(c.total / totC * 100).toFixed(1) })).sort((a, b) => b.total - a.total);

    const q = (busca || '').trim().toLowerCase();
    const ext = txEsc.filter(t => (!categoria || t.categoria === categoria) && (!q || (t.descricao + ' ' + t.categoria).toLowerCase().includes(q)));

    return {
      ok: true, modo_demo: true, escopo, periodo,
      config: { tem_token: false, token_mascara: '', nickname: 'Demonstração', email: '', alertas_telegram: true, resumo_diario: true, reserva_minima: 500, modo_demo: true, ultimo_sync_ts: 0, tem_ia: false },
      kpis: { saldo_atual: saldo, receitas_brutas: recB, receitas_liquidas: recL, despesas: desp, taxas_mp: taxas, lucro_liquido: lucro, margem_pct: recB ? +(lucro / recB * 100).toFixed(1) : 0, delta_receitas_pct: 12.4, delta_despesas_pct: -4.2, delta_lucro_pct: 18.7 },
      fluxo_historico: hist,
      projecao: { dias: projDias, saldo_dia_30: projDias[29].saldo_proj, menor_saldo: Math.min(...projDias.map(x => x.saldo_proj)), dia_menor: projDias[0].dia, media_variavel_diaria: 42, reserva_minima: 500, alerta_vale: null },
      categorias: cats,
      recorrentes: recs,
      extrato: ext.slice(0, 80),
      total_extrato: ext.length,
      ambiguos_qtd: 0,
      regras_qtd: 48,
      categorias_catalogo: {
        negocio: ['Vendas', 'Serviços', 'Rendimento CDI', 'Taxas MP', 'Fornecedores', 'Anúncios / Tráfego', 'Ferramentas / Software', 'Logística / Frete', 'Impostos / MEI', 'Outros Negócio'],
        pessoal: ['Pró-labore / Salário', 'Alimentação', 'Mercado', 'Transporte', 'Moradia', 'Contas Fixas', 'Saúde', 'Assinaturas', 'Lazer', 'Compras', 'Outros Pessoal'],
        neutra: ['Transferência Própria', 'Pagamento Fatura MP'],
      },
      ultima_analise_ia: '',
    };
  }

  /* ------------------------------------------------------------------ Comunicação segura */
  async function pedir(acao, args, tempo) {
    const cx = state._cx;
    if (!cx || cx.demo || !cx.online || !cx.pedirWebrtc) {
      if (acao === 'financas_dashboard') return gerarDemoOffline(args.escopo, args.periodo, args.busca, args.categoria);
      if (acao === 'financas_resumo') {
        const d = gerarDemoOffline('tudo', 'mes_atual', '', '');
        return { ok: true, modo_demo: true, tem_token: false, saldo_atual: d.kpis.saldo_atual, receitas_mes: d.kpis.receitas_liquidas, despesas_mes: d.kpis.despesas, lucro_mes: d.kpis.lucro_liquido, saldo_dia_30: d.projecao.saldo_dia_30, alerta_vale: d.projecao.alerta_vale };
      }
      throw new Error('Conecte ao PC para salvar ou sincronizar dados financeiros reais.');
    }
    return cx.pedirWebrtc(acao, args || {}, { tempo: tempo || 15000 });
  }

  async function recarregar(silencioso) {
    if (!silencioso) { state.carregando = true; desenhar(); }
    try {
      const d = await pedir('financas_dashboard', {
        escopo: state.escopo,
        periodo: state.periodo,
        busca: state.busca,
        categoria: state.categoria,
      });
      state.dados = d;
      state.erro = '';
      if (!state.busca && !state.categoria && state.escopo === 'tudo' && state.periodo === 'mes_atual') gravarSnapFin(d);
      if (d && d.ultima_analise_ia && !state.analiseIA) state.analiseIA = d.ultima_analise_ia;
    } catch (e) {
      state.erro = (e && e.message) || 'Não foi possível carregar os dados financeiros.';
      if (!state.dados) state.dados = gerarDemoOffline(state.escopo, state.periodo, state.busca, state.categoria);
    } finally {
      state.carregando = false;
      desenhar();
    }
  }

  /* ------------------------------------------------------------------ Gráfico SVG: Fluxo + Projeção 30d */
  function svgFluxoProjecao(hist, proj) {
    const pDias = (proj && proj.dias) || [];
    const hPts = (hist || []).slice(-18);
    if (!hPts.length && !pDias.length) {
      return '<div class="vazio gpc-m-fa86fa"><span class="suave peq">Sem movimentações suficientes para montar o gráfico.</span></div>';
    }
    // Amostra projeção a cada 3 dias (10 pontos) para manter o gráfico limpo no celular
    const pPts = pDias.filter((_, idx) => idx % 3 === 2 || idx === pDias.length - 1);
    const W = 680, H = 220, padL = 14, padR = 14, padT = 22, padB = 28;
    const totalN = Math.max(2, hPts.length + pPts.length);
    const stepX = (W - padL - padR) / (totalN - 1);

    const todosSaldos = hPts.map(x => Number(x.saldo_dia || 0)).concat(pPts.map(x => Number(x.saldo_proj || 0)));
    const reserva = Number((proj && proj.reserva_minima) || 0);
    if (reserva > 0) todosSaldos.push(reserva);
    const minS = Math.min(...todosSaldos, 0);
    const maxS = Math.max(...todosSaldos, 100);
    const spanS = (maxS - minS) || 1;
    const ySaldo = v => padT + (1 - (v - minS) / spanS) * (H - padT - padB);

    const maxBar = Math.max(...hPts.map(x => Math.max(Number(x.receitas || 0), Number(x.despesas || 0))), 1);
    const barMaxH = (H - padT - padB) * 0.42;

    // Barras históricas (receita verde suave / despesa coral suave)
    const bw = Math.max(3, Math.min(9, stepX * 0.34));
    const barras = hPts.map((pt, i) => {
      const cx = padL + i * stepX;
      const hr = (Number(pt.receitas || 0) / maxBar) * barMaxH;
      const hd = (Number(pt.despesas || 0) / maxBar) * barMaxH;
      const base = H - padB;
      return `<rect x="${(cx - bw - 0.8).toFixed(1)}" y="${(base - hr).toFixed(1)}" width="${bw.toFixed(1)}" height="${hr.toFixed(1)}" rx="2" fill="#22c55e" fill-opacity="0.34"/>
        <rect x="${(cx + 0.8).toFixed(1)}" y="${(base - hd).toFixed(1)}" width="${bw.toFixed(1)}" height="${hd.toFixed(1)}" rx="2" fill="#ef4444" fill-opacity="0.32"/>`;
    }).join('');

    // Linha contínua histórica
    const ptsH = hPts.map((pt, i) => `${(padL + i * stepX).toFixed(1)},${ySaldo(pt.saldo_dia).toFixed(1)}`);
    const xDiv = padL + Math.max(0, hPts.length - 1) * stepX;

    // Linha tracejada projeção 30d (começando no último ponto real)
    const ptsP = [];
    if (hPts.length) ptsP.push(ptsH[ptsH.length - 1]);
    pPts.forEach((pt, j) => {
      const x = padL + (hPts.length + j) * stepX;
      ptsP.push(`${x.toFixed(1)},${ySaldo(pt.saldo_proj).toFixed(1)}`);
    });

    // Pontos de alerta na projeção
    const bolinhas = pPts.map((pt, j) => {
      const x = padL + (hPts.length + j) * stepX;
      const y = ySaldo(pt.saldo_proj);
      const cor = pt.alerta ? '#ef4444' : 'var(--destaque)';
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${pt.alerta ? 4.2 : 3}" fill="${cor}"/>`;
    }).join('');

    // Linha de reserva mínima
    const yRes = reserva > 0 ? ySaldo(reserva) : null;
    const linhaRes = yRes != null ? `<line x1="${padL}" y1="${yRes.toFixed(1)}" x2="${W - padR}" y2="${yRes.toFixed(1)}" stroke="#f59e0b" stroke-opacity="0.45" stroke-dasharray="4 4" stroke-width="1"/>` : '';

    // Rótulos eixo X (início, hoje, +15d, +30d)
    const rotulos = [];
    if (hPts.length) rotulos.push({ x: padL, txt: hPts[0].rotulo, anc: 'start' });
    if (hPts.length) rotulos.push({ x: xDiv, txt: 'Hoje', anc: 'middle' });
    if (pPts.length) rotulos.push({ x: W - padR, txt: '+30d (' + pPts[pPts.length - 1].rotulo + ')', anc: 'end' });

    const areaH = ptsH.length > 1
      ? `<path d="M ${ptsH[0]} L ${ptsH.join(' L ')} L ${xDiv.toFixed(1)},${H - padB} L ${padL},${H - padB} Z" fill="rgba(var(--ds), 0.12)"/>`
      : '';

    return `<svg class="fin-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de fluxo de caixa histórico e projeção de 30 dias">
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="currentColor" stroke-opacity="0.14"/>
      ${linhaRes}
      <line x1="${xDiv.toFixed(1)}" y1="${padT}" x2="${xDiv.toFixed(1)}" y2="${H - padB}" stroke="currentColor" stroke-opacity="0.22" stroke-dasharray="3 3"/>
      ${barras}
      ${areaH}
      ${ptsH.length > 1 ? `<polyline points="${ptsH.join(' ')}" fill="none" stroke="var(--destaque)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${ptsP.length > 1 ? `<polyline points="${ptsP.join(' ')}" fill="none" stroke="var(--destaque)" stroke-opacity="0.88" stroke-width="2.2" stroke-dasharray="6 5" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${bolinhas}
      ${rotulos.map(r => `<text x="${r.x.toFixed(1)}" y="${H - 8}" text-anchor="${r.anc}" fill="currentColor" fill-opacity="0.62" font-size="11" font-weight="600">${esc(r.txt)}</text>`).join('')}
    </svg>`;
  }

  /* ------------------------------------------------------------------ Renderização principal */
  function desenhar() {
    const raiz = state._raiz;
    if (!raiz || !raiz.isConnected) return;
    const d = state.dados;
    if (!d) {
      raiz.innerHTML = `<div class="grade" aria-busy="true" aria-label="Carregando fluxo de caixa">
        <section class="cartao vidro c12"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-barra"></div></div></section>
        <section class="cartao vidro c6"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-num"></div></div></section>
        <section class="cartao vidro c6"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-num"></div></div></section>
        <section class="cartao vidro c12"><div class="sk-box"><div class="sk-barra curta"></div><div class="sk-bloco"></div></div></section>
      </div>`;
      return;
    }

    const k = d.kpis || {};
    const proj = d.projecao || {};
    const cfg = d.config || {};
    const lucroPos = Number(k.lucro_liquido || 0) >= 0;

    const segEscopo = [
      ['tudo', 'Tudo'],
      ['negocio', 'Negócio'],
      ['pessoal', 'Pessoal'],
    ].map(([v, lbl]) => `<button type="button" class="bt p ${state.escopo === v ? 'ativo' : ''}" data-fin-escopo="${v}">${lbl}</button>`).join('');

    const periodos = [
      ['mes_atual', 'Este mês'],
      ['mes_anterior', 'Mês anterior'],
      ['30d', '30 dias'],
      ['90d', '90 dias'],
      ['6m', '6 meses'],
    ].map(([v, lbl]) => `<option value="${v}" ${state.periodo === v ? 'selected' : ''}>${lbl}</option>`).join('');

    const bannerDemo = d.modo_demo ? `
      <div class="fin-banner-demo">
        <div class="fin-banner-txt">
          <b>${cfg.tem_token ? 'Modo Demonstração ativo' : 'Modo Demonstração · Conecte seu Mercado Pago'}</b>
          <span class="suave peq">${cfg.tem_token ? 'Você está visualizando dados simulados. Volte para sua conta real quando quiser.' : 'Explore os gráficos e projeções agora ou cole seu Access Token de Produção para puxar 6 meses reais.'}</span>
        </div>
        <div class="linha gpc-m-076239">
          ${cfg.tem_token
            ? `<button type="button" class="bt cheio fin-bt-txt" data-fin-acao="sair-demo">Usar conta real</button>`
            : `<button type="button" class="bt cheio fin-bt-txt" data-fin-acao="config-mp">Conectar Mercado Pago</button>`}
        </div>
      </div>` : '';

    const alertaVale = proj.alerta_vale ? `
      <div class="fin-vale-alerta ${proj.alerta_vale.negativo ? 'critico' : 'aviso'}">
        <span class="linha gpc-m-77ff3f">${I('alerta', 'p')}<span><b>Alerta de caixa em ${esc(proj.alerta_vale.dia)}:</b> saldo projetado de <b class="fin-num-tab">${esc(fmtBRL(proj.alerta_vale.saldo))}</b> (${esc(proj.alerta_vale.causa)}).</span></span>
      </div>` : `
      <div class="fin-vale-ok">
        <span class="linha gpc-m-77ff3f">${I('ok', 'p')}<span><b>Projeção 30 dias saudável:</b> saldo estimado de <b class="fin-num-tab">${esc(fmtBRL(proj.saldo_dia_30))}</b> (menor ponto: <span class="fin-num-tab">${esc(fmtBRL(proj.menor_saldo))}</span>).</span></span>
      </div>`;

    const catsHtml = (d.categorias || []).length
      ? d.categorias.map(c => {
        const ativa = state.categoria === c.categoria;
        return `<button type="button" class="fin-cat-row ${ativa ? 'ativa' : ''}" data-fin-cat="${esc(c.categoria)}" data-dica="Filtrar extrato por ${esc(c.categoria)}">
          <div class="linha sep gpc-m-081328">
            <span class="fin-cat-nome"><b>${esc(c.categoria)}</b> <small class="suave">(${c.qtd})</small></span>
            <span class="fin-num-tab"><b>${esc(fmtBRL(c.total))}</b> <small class="suave">${c.pct}%</small></span>
          </div>
          <div class="barra fina gpc-m-16000c"><i data-w="${Math.max(3, Math.min(100, c.pct))}%"></i></div>
        </button>`;
      }).join('')
      : `<div class="vazio gpc-m-aba9f4"><span class="suave peq">Sem despesas registradas neste período.</span></div>`;

    const recsHtml = (d.recorrentes || []).length
      ? d.recorrentes.map(r => {
        const tag = r.paga_mes
          ? '<span class="fin-tag ok">Paga ✓</span>'
          : r.vencida
            ? '<span class="fin-tag critico">Vencida</span>'
            : r.dias_restantes <= 3
              ? `<span class="fin-tag aviso">Em ${Math.max(0, r.dias_restantes)}d</span>`
              : `<span class="fin-tag">Dia ${r.dia_vencimento}</span>`;
        return `<div class="item fin-rec-item">
          <div class="meio">
            <b>${esc(r.nome)}</b>
            <span>${tag} · <small>${r.escopo === 'negocio' ? 'Negócio' : 'Pessoal'} · ${esc(r.categoria)}</small></span>
          </div>
          <b class="fin-num-tab ${r.tipo === 'receita' ? 'fin-val-pos' : ''}">${esc(fmtBRL(r.valor, r.tipo === 'receita'))}</b>
          <button type="button" class="bt p r bt-icone-so ${r.paga_mes ? 'ativo' : ''}" data-fin-rec-pagar="${r.id}" data-dica="${r.paga_mes ? 'Desmarcar pagamento' : 'Marcar como paga e lançar'}" aria-label="Marcar conta paga">${I('confirmar', 'p')}</button>
        </div>`;
      }).join('')
      : `<div class="vazio gpc-m-8ecc19"><span class="suave peq">Nenhuma conta fixa cadastrada. Toque em + para alimentar a projeção de 30 dias.</span></div>`;

    const extratoHtml = (d.extrato || []).length
      ? d.extrato.map(t => {
        const clsVal = t.tipo === 'receita' ? 'fin-val-pos' : (t.tipo === 'despesa' ? 'fin-val-neg' : 'suave');
        const escBadge = t.escopo === 'negocio' ? 'Negócio' : t.escopo === 'pessoal' ? 'Pessoal' : 'Neutra';
        const valShow = t.tipo === 'neutra' ? fmtBRL(t.valor_liquido) : fmtBRL(t.tipo === 'receita' ? t.valor_liquido : -t.valor_liquido, true);
        return `<button type="button" class="item toque fin-tx-row" data-fin-tx="${t.id}" data-dica="Toque para editar categoria/escopo ou criar regra">
          <div class="meio">
            <b>${esc(t.descricao)}</b>
            <span>${esc(t.data_txt)} · <span class="fin-pill-mini">${escBadge}</span> · ${esc(t.categoria)}${t.taxa_mp > 0 ? ` · <small>Taxa MP ${esc(fmtBRL(t.taxa_mp))}</small>` : ''}</span>
          </div>
          <div class="fin-tx-val ${clsVal} fin-num-tab">
            <b>${esc(valShow)}</b>
            ${t.confianca_ia < 0.7 ? '<small class="fin-tag aviso">Revisar</small>' : ''}
          </div>
        </button>`;
      }).join('')
      : `<div class="vazio gpc-m-19e3e9"><span class="suave peq">Nenhuma transação encontrada para este filtro.</span></div>`;

    const dataBaseSaldo = k.saldo_manual_ts
      ? new Date(Number(k.saldo_manual_ts) * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
      : '';
    const avisoApiParcial = (!d.modo_demo && cfg.tem_token && k.saldo_api_status === 403)
      ? `<div class="c12 fin-vale-alerta aviso">
           <span class="linha gpc-m-ba8ba5">${I('info', 'p')}<span>A API do Mercado Pago bloqueia saldo em conta (403) e Pix enviados pelo app — só envia pagamentos/cobranças. Para 100% do extrato real, ajuste o saldo ou importe o CSV do Mercado Pago.</span></span>
           <div class="linha gpc-m-076239">
             <button type="button" class="bt p" data-fin-acao="config-saldo">Ajustar saldo</button>
             <button type="button" class="bt p cheio" data-fin-acao="importar">Importar CSV</button>
           </div>
         </div>`
      : '';

    raiz.innerHTML = `<div class="grade fin-wrap">
      ${bannerDemo ? `<div class="c12">${bannerDemo}</div>` : ''}
      ${state.erro ? `<div class="c12 fin-vale-alerta aviso"><span class="linha gpc-m-ba8ba5">${I('alerta', 'p')}<span>${esc(state.erro)}</span></span></div>` : ''}

      <section class="cartao vidro c12 fin-toolbar-card">
        <div class="fin-toolbar">
          <div class="segmentos fin-seg">${segEscopo}</div>
          <div class="linha fin-toolbar-dir gpc-m-076239">
            <select id="fin-periodo-sel" class="fin-select" aria-label="Período">${periodos}</select>
            <button type="button" class="bt p r bt-icone-so ${state.discreto ? 'ativo' : ''}" data-fin-acao="discreto" data-dica="${state.discreto ? 'Mostrar valores' : 'Ocultar valores (Modo Discreto)'}" aria-label="Alternar modo discreto">${I(state.discreto ? 'olho_off' : 'olho', 'p')}</button>
            <button type="button" class="bt p r bt-icone-so" data-fin-acao="sincronizar" data-dica="Sincronizar com Mercado Pago" aria-label="Sincronizar Mercado Pago" ${state.sincronizando ? 'disabled' : ''}>${I('recarregar', 'p')}</button>
            <button type="button" class="bt p r bt-icone-so ${bannerDemo ? '' : 'cheio'}" data-fin-acao="novo-lancamento" data-dica="Novo lançamento manual" aria-label="Novo lançamento manual">${I('mais', 'p')}</button>
            <button type="button" class="bt p r bt-icone-so" data-fin-acao="importar" data-dica="Importar extrato CSV ou OFX" aria-label="Importar extrato CSV ou OFX">${I('upload', 'p')}</button>
            <button type="button" class="bt p r bt-icone-so" data-fin-acao="config-mp" data-dica="Configurar Mercado Pago & Alertas" aria-label="Configurar Mercado Pago">${I('ajustes', 'p')}</button>
          </div>
        </div>
      </section>
      ${avisoApiParcial}

      <section class="c12 fin-kpis">
        <div class="cartao vidro fin-kpi">
          <span class="suave peq">Saldo Mercado Pago ${k.saldo_origem === 'api_mp'
            ? '<span class="fin-pill-mini" title="Saldo oficial em tempo real via API do Mercado Pago">API MP</span>'
            : (k.saldo_origem === 'manual_atualizado'
              ? `<button type="button" class="fin-pill-mini" data-fin-acao="config-saldo" data-dica="Base manual (${esc(dataBaseSaldo || 'anterior')}) + pagamentos API. Clique para ajustar ao saldo real do app MP">${dataBaseSaldo ? `Base ${esc(dataBaseSaldo)}` : 'Estimado'} · Ajustar</button>`
              : '')}</span>
          ${k.saldo_origem === 'indisponivel_403'
            ? `<button type="button" class="bt fin-bt-txt cheio gpc-m-381a2a" data-fin-acao="config-saldo">Informar saldo atual</button>
               <small class="suave">API MP bloqueia saldo (403) · informe 1× ou importe CSV</small>`
            : `<b class="fin-kpi-val fin-num-tab">${esc(fmtBRL(k.saldo_atual))}</b>
               <small class="suave">Projeção +30d: <b class="fin-num-tab">${esc(fmtBRL(proj.saldo_dia_30))}</b></small>`}
        </div>
        <div class="cartao vidro fin-kpi">
          <span class="suave peq">Receitas Líquidas ${fmtDelta(k.delta_receitas_pct, false)}</span>
          <b class="fin-kpi-val fin-val-pos fin-num-tab">${esc(fmtBRL(k.receitas_liquidas))}</b>
          <small class="suave">Bruto: ${esc(fmtBRL(k.receitas_brutas))}</small>
        </div>
        <div class="cartao vidro fin-kpi">
          <span class="suave peq">Despesas ${fmtDelta(k.delta_despesas_pct, true)}</span>
          <b class="fin-kpi-val fin-val-neg fin-num-tab">${esc(fmtBRL(k.despesas))}</b>
          <small class="suave">Taxas MP: <b class="fin-num-tab">${esc(fmtBRL(k.taxas_mp))}</b></small>
        </div>
        <div class="cartao vidro fin-kpi">
          <span class="suave peq">${state.escopo === 'pessoal' ? 'Sobra do Período' : 'Lucro Líquido'} ${fmtDelta(k.delta_lucro_pct, false)}</span>
          <b class="fin-kpi-val ${lucroPos ? 'fin-val-pos' : 'fin-val-neg'} fin-num-tab">${esc(fmtBRL(k.lucro_liquido, true))}</b>
          <small class="suave">Margem: <b class="fin-num-tab">${Number(k.margem_pct || 0).toFixed(1).replace('.', ',')}%</b></small>
        </div>
      </section>

      <section class="cartao vidro c12">
        <div class="cab">
          <span class="linha gpc-m-4999dd">${I('historico')}<span class="cab-titulo">Fluxo de Caixa &amp; Projeção 30 Dias</span></span>
          <div class="linha gpc-m-35ecb1">
            ${d.ambiguos_qtd > 0 ? `<button type="button" class="bt fin-bt-txt" data-fin-acao="classificar-ia" data-dica="Classificar ${d.ambiguos_qtd} movimentações ambíguas com IA" ${state.classificandoIA ? 'disabled' : ''}>${I('analisar', 'p')}<span>${d.ambiguos_qtd}</span></button>` : ''}
            <button type="button" class="bt p r bt-icone-so" data-fin-acao="analisar-ia" data-dica="Analisar meu fluxo de caixa com IA" aria-label="Analisar fluxo de caixa com IA" ${state.analisandoIA ? 'disabled' : ''}>${I('analisar', 'p')}</button>
          </div>
        </div>
        ${alertaVale}
        <div class="fin-chart-box">${svgFluxoProjecao(d.fluxo_historico, proj)}</div>
        <div class="fin-legenda peq suave">
          <span><i class="gpc-m-fb0d19"></i>Entradas</span>
          <span><i class="gpc-m-3a7152"></i>Saídas</span>
          <span><i class="gpc-m-0821e8"></i>Saldo real</span>
          <span><i class="gpc-m-97cddd"></i>Projeção 30d</span>
        </div>
        ${state.analisandoIA ? `<div class="fin-ia-box"><span class="digitando"><i></i><i></i><i></i></span><span class="suave peq">Analisando receitas, taxas e projeção de 30 dias com IA…</span></div>` : ''}
        ${state.analiseIA && !state.analisandoIA ? `<div class="fin-ia-box"><div class="linha sep gpc-m-e7b130"><b>✨ Diagnóstico do CFO IA</b><button type="button" class="bt p r" data-fin-acao="limpar-ia" aria-label="Fechar análise">✕</button></div><div class="fin-ia-txt">${esc(state.analiseIA)}</div></div>` : ''}
      </section>

      <section class="cartao vidro c6">
        <div class="cab">
          <span class="linha gpc-m-4999dd">${I('paleta')}<span class="cab-titulo">Gastos por Categoria</span></span>
          ${state.categoria ? `<button type="button" class="bt fin-bt-txt" data-fin-acao="limpar-cat">✕ ${esc(state.categoria)}</button>` : ''}
        </div>
        <div class="col gpc-m-f17001">${catsHtml}</div>
      </section>

      <section class="cartao vidro c6">
        <div class="cab">
          <span class="linha gpc-m-4999dd">${I('agendar')}<span class="cab-titulo">Contas Fixas &amp; Recorrentes</span></span>
          <button type="button" class="bt p r bt-icone-so" data-fin-acao="nova-recorrente" data-dica="Adicionar conta fixa ou receita recorrente" aria-label="Adicionar conta recorrente">${I('mais', 'p')}</button>
        </div>
        <div class="lista">${recsHtml}</div>
      </section>

      <section class="cartao vidro c12">
        <div class="cab">
          <span class="linha gpc-m-4999dd">${I('documento')}<span class="cab-titulo">Extrato Inteligente</span><small class="suave">(${d.total_extrato || 0} · ${d.regras_qtd || 0} regras)</small></span>
        </div>
        <div class="campo campo-busca gpc-m-39ae4d">
          ${I('buscar', 'p')}
          <input id="fin-busca-inp" type="search" placeholder="Buscar descrição, categoria ou método…" value="${esc(state.busca)}" aria-label="Buscar no extrato">
          ${state.busca ? `<button type="button" class="bt-limpar-busca" data-fin-acao="limpar-busca" aria-label="Limpar busca">✕</button>` : ''}
        </div>
        <div class="lista fin-extrato">${extratoHtml}</div>
      </section>
    </div>`;

    ligarEventosDOM(raiz);
  }

  /* ------------------------------------------------------------------ Folhas / Modais */
  function abrirConfigMP(focarSaldo) {
    const api = state._api;
    const cfg = (state.dados && state.dados.config) || {};
    api.folha(`
      <div class="linha sep gpc-m-39ae4d"><span class="linha">${I('financas', 'g')}<h3>Conectar Mercado Pago</h3></span><button type="button" class="bt p r" data-folha="nao">✕</button></div>
      <div class="col peq gpc-m-1e6890">
        <div class="fin-passo-box">
          <b>Como gerar seu Access Token oficial (2 minutos):</b>
          <ol class="guia-iphone-passos gpc-m-a5595d">
            <li>Acesse <b>mercadopago.com.br/developers/panel/app</b> e entre na sua conta.</li>
            <li>Clique em <b>Criar aplicação</b> (qualquer nome, ex.: <i>Meu Dashboard</i>) → <b>Pagamentos online</b>.</li>
            <li>Abra <b>Credenciais de produção</b> no menu esquerdo e copie o <b>Access Token</b> (começa com <code>APP_USR-...</code>).</li>
          </ol>
          <span class="suave">🔒 O token fica salvo <b>somente no seu PC</b> (<code>config.json</code>), nunca no GitHub.</span>
        </div>
        <label class="col gpc-m-4e9156">
          <span>Access Token de Produção ${cfg.tem_token ? `<small class="suave">(atual: ${esc(cfg.token_mascara)} · ${esc(cfg.nickname || cfg.email)})</small>` : ''}</span>
          <div class="campo"><input id="mp-token-inp" type="password" autocomplete="off" placeholder="${cfg.tem_token ? 'Cole novo token para trocar (ou deixe vazio para manter)' : 'APP_USR-...'}" aria-label="Access Token Mercado Pago"></div>
        </label>
        <div class="grade gpc-m-f17001">
          <label class="col c6 gpc-m-4e9156">
            <span>Reserva mínima alerta (R$)</span>
            <div class="campo"><input id="mp-reserva-inp" type="number" step="50" min="0" value="${Number(cfg.reserva_minima || 500)}" aria-label="Reserva mínima"></div>
          </label>
          <label class="col c6 gpc-m-4e9156">
            <span>Saldo atual em conta (R$)</span>
            <div class="campo"><input id="mp-saldo-inp" type="number" step="0.01" placeholder="Ex.: 1250.00 (acompanha automático)" value="${cfg.saldo_manual != null ? cfg.saldo_manual : ''}" aria-label="Saldo atual em conta"></div>
            <small class="suave">Tokens <code>APP_USR</code> recebem 403 no saldo da API MP; informe 1× e o painel atualiza a cada PIX/compra.</small>
          </label>
        </div>
        <div class="linha sep gpc-m-b3adbc"><span>Alertas de Pix/vendas &amp; vencimentos no Telegram</span><button type="button" class="chave ${cfg.alertas_telegram !== false ? 'on' : ''}" id="mp-chk-tg" role="switch" aria-checked="${cfg.alertas_telegram !== false}"></button></div>
        <div class="linha sep gpc-m-b3adbc"><span>Resumo financeiro diário no Telegram</span><button type="button" class="chave ${cfg.resumo_diario !== false ? 'on' : ''}" id="mp-chk-res" role="switch" aria-checked="${cfg.resumo_diario !== false}"></button></div>
        <div class="acoes gpc-m-0d69e4">
          ${cfg.tem_token ? `<button type="button" class="bt fin-bt-txt perigo" id="mp-bt-remover">Desconectar</button>` : ''}
          <button type="button" class="bt fin-bt-txt" id="mp-bt-demo">${cfg.modo_demo ? 'Sair do Demo' : 'Testar Demo'}</button>
          <button type="button" class="bt fin-bt-txt cheio" id="mp-bt-salvar">Salvar &amp; Sincronizar</button>
        </div>
      </div>`, raizF => {
      if (focarSaldo) {
        const inpS = raizF.querySelector('#mp-saldo-inp');
        if (inpS) setTimeout(() => { inpS.focus(); inpS.select && inpS.select(); }, 60);
      }
      raizF.querySelectorAll('.chave').forEach(ch => ch.addEventListener('click', () => {
        const on = !ch.classList.contains('on');
        ch.classList.toggle('on', on);
        ch.setAttribute('aria-checked', on);
      }));
      const btDemo = raizF.querySelector('#mp-bt-demo');
      if (btDemo) btDemo.addEventListener('click', async () => {
        try {
          await pedir('financas_modo_demo', { ativo: !cfg.modo_demo });
          api.fecharFolha();
          api.aviso('ok', !cfg.modo_demo ? 'Modo demonstração ativado' : 'Modo conta real ativado');
          recarregar();
        } catch (e) { api.erro(e); }
      });
      const btRem = raizF.querySelector('#mp-bt-remover');
      if (btRem) btRem.addEventListener('click', async () => {
        try {
          await pedir('financas_token_salvar', { access_token: '' });
          api.fecharFolha();
          api.aviso('ok', 'Token Mercado Pago removido');
          recarregar();
        } catch (e) { api.erro(e); }
      });
      raizF.querySelector('#mp-bt-salvar').addEventListener('click', async ev => {
        const btn = ev.currentTarget;
        btn.disabled = true;
        try {
          const payload = {
            reserva_minima: Number(raizF.querySelector('#mp-reserva-inp').value || 0),
            alertas_telegram: raizF.querySelector('#mp-chk-tg').classList.contains('on'),
            resumo_diario: raizF.querySelector('#mp-chk-res').classList.contains('on'),
          };
          const tok = raizF.querySelector('#mp-token-inp').value.trim();
          if (tok) payload.access_token = tok;
          const sm = raizF.querySelector('#mp-saldo-inp').value.trim();
          if (sm !== '') payload.saldo_manual = Number(sm);
          const res = await pedir('financas_token_salvar', payload, 28000);
          api.fecharFolha();
          const nNovos = res && res.sync && res.sync.novos != null ? ` (${res.sync.novos} lançamentos importados)` : '';
          api.aviso('ok', 'Mercado Pago salvo com sucesso!' + nNovos);
          recarregar();
        } catch (e) { api.erro(e); btn.disabled = false; }
      });
    });
  }

  function abrirNovoLancamento() {
    const api = state._api;
    const catObj = (state.dados && state.dados.categorias_catalogo) || { negocio: ['Vendas', 'Fornecedores'], pessoal: ['Alimentação', 'Transporte', 'Outros Pessoal'], neutra: ['Transferência Própria'] };
    const todasCats = Array.from(new Set([...(catObj.negocio || []), ...(catObj.pessoal || []), ...(catObj.neutra || [])]));
    const hojeIso = new Date().toISOString().slice(0, 10);
    api.folha(`
      <div class="linha sep gpc-m-39ae4d"><span class="linha">${I('mais', 'g')}<h3>Novo Lançamento</h3></span><button type="button" class="bt p r" data-folha="nao">✕</button></div>
      <div class="col peq gpc-m-1e6890">
        <div class="grade gpc-m-f17001">
          <label class="col c6 gpc-m-4e9156"><span>Tipo</span>
            <div class="campo"><select id="fl-tipo"><option value="despesa">Despesa (-)</option><option value="receita">Receita (+)</option><option value="neutra">Transferência Neutra</option></select></div></label>
          <label class="col c6 gpc-m-4e9156"><span>Escopo</span>
            <div class="campo"><select id="fl-escopo"><option value="pessoal">Pessoal</option><option value="negocio">Negócio</option><option value="neutra">Neutra</option></select></div></label>
        </div>
        <div class="grade gpc-m-f17001">
          <label class="col c6 gpc-m-4e9156"><span>Valor (R$)</span><div class="campo"><input id="fl-valor" type="number" step="0.01" min="0.01" placeholder="0,00"></div></label>
          <label class="col c6 gpc-m-4e9156"><span>Data</span><div class="campo"><input id="fl-data" type="date" value="${hojeIso}"></div></label>
        </div>
        <label class="col gpc-m-4e9156"><span>Descrição</span><div class="campo"><input id="fl-desc" placeholder="Ex.: Almoço, Venda Pix, Fornecedor…"></div></label>
        <div class="grade gpc-m-f17001">
          <label class="col c6 gpc-m-4e9156"><span>Categoria (vazio = auto)</span>
            <div class="campo"><select id="fl-cat"><option value="">Automática (regras)</option>${todasCats.map(c => `<option>${esc(c)}</option>`).join('')}</select></div></label>
          <label class="col c6 gpc-m-4e9156"><span>Taxa MP (opcional)</span><div class="campo"><input id="fl-taxa" type="number" step="0.01" min="0" value="0"></div></label>
        </div>
        <div class="acoes gpc-m-0d69e4">
          <button type="button" class="bt fin-bt-txt" data-folha="nao">Cancelar</button>
          <button type="button" class="bt fin-bt-txt cheio" id="fl-salvar">Salvar Lançamento</button>
        </div>
      </div>`, raizF => {
      raizF.querySelector('#fl-salvar').addEventListener('click', async () => {
        try {
          await pedir('financas_lancar', {
            tipo: raizF.querySelector('#fl-tipo').value,
            escopo: raizF.querySelector('#fl-escopo').value,
            valor: raizF.querySelector('#fl-valor').value,
            data_iso: raizF.querySelector('#fl-data').value,
            descricao: raizF.querySelector('#fl-desc').value,
            categoria: raizF.querySelector('#fl-cat').value,
            taxa_mp: raizF.querySelector('#fl-taxa').value,
            origem: 'manual',
          });
          api.fecharFolha();
          api.aviso('ok', 'Lançamento salvo!');
          recarregar();
        } catch (e) { api.erro(e); }
      });
    });
  }

  function abrirEditarTx(txId) {
    const api = state._api;
    const tx = ((state.dados && state.dados.extrato) || []).find(x => x.id === txId);
    if (!tx) return;
    if (tx.origem === 'demo') {
      api.aviso('info', 'No modo demonstração as linhas são simuladas. Conecte o Mercado Pago ou crie um lançamento real para editar.');
      return;
    }
    const catObj = (state.dados && state.dados.categorias_catalogo) || {};
    const todasCats = Array.from(new Set([...(catObj.negocio || []), ...(catObj.pessoal || []), ...(catObj.neutra || []), tx.categoria]));
    api.folha(`
      <div class="linha sep gpc-m-39ae4d"><span class="linha">${I('documento', 'g')}<h3>Editar Movimentação</h3></span><button type="button" class="bt p r" data-folha="nao">✕</button></div>
      <div class="col peq gpc-m-1e6890">
        <div class="linha sep"><b>${esc(tx.descricao)}</b><b class="fin-num-tab">${esc(fmtBRL(tx.valor_liquido))}</b></div>
        <div class="grade gpc-m-f17001">
          <label class="col c6 gpc-m-4e9156"><span>Escopo</span>
            <div class="campo"><select id="fe-escopo">
              <option value="negocio" ${tx.escopo === 'negocio' ? 'selected' : ''}>Negócio</option>
              <option value="pessoal" ${tx.escopo === 'pessoal' ? 'selected' : ''}>Pessoal</option>
              <option value="neutra" ${tx.escopo === 'neutra' ? 'selected' : ''}>Neutra (Transferência)</option>
            </select></div></label>
          <label class="col c6 gpc-m-4e9156"><span>Categoria</span>
            <div class="campo"><select id="fe-cat">${todasCats.map(c => `<option ${c === tx.categoria ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div></label>
        </div>
        <label class="col gpc-m-4e9156"><span>Notas</span><div class="campo"><input id="fe-notas" value="${esc(tx.notas || '')}" placeholder="Observação opcional…"></div></label>
        <div class="linha sep gpc-m-b3adbc"><span>Aprender regra para futuros lançamentos semelhantes</span><button type="button" class="chave on" id="fe-regra" role="switch" aria-checked="true"></button></div>
        <div class="acoes gpc-m-0d69e4">
          <button type="button" class="bt fin-bt-txt perigo" id="fe-excluir">Excluir</button>
          <button type="button" class="bt fin-bt-txt cheio" id="fe-salvar">Salvar</button>
        </div>
      </div>`, raizF => {
      const ch = raizF.querySelector('#fe-regra');
      ch.addEventListener('click', () => { const on = !ch.classList.contains('on'); ch.classList.toggle('on', on); ch.setAttribute('aria-checked', on); });
      raizF.querySelector('#fe-salvar').addEventListener('click', async () => {
        try {
          const r = await pedir('financas_editar', {
            id: tx.id,
            escopo: raizF.querySelector('#fe-escopo').value,
            categoria: raizF.querySelector('#fe-cat').value,
            notas: raizF.querySelector('#fe-notas').value,
            criar_regra: ch.classList.contains('on'),
          });
          api.fecharFolha();
          api.aviso('ok', r && r.regra_criada ? `Salvo + regra criada (${r.aplicadas_retro || 0} semelhantes atualizados)` : 'Movimentação atualizada!');
          recarregar();
        } catch (e) { api.erro(e); }
      });
      raizF.querySelector('#fe-excluir').addEventListener('click', async () => {
        try {
          await pedir('financas_excluir', { id: tx.id });
          api.fecharFolha();
          api.aviso('ok', 'Lançamento excluído');
          recarregar();
        } catch (e) { api.erro(e); }
      });
    });
  }

  function abrirNovaRecorrente() {
    const api = state._api;
    const catObj = (state.dados && state.dados.categorias_catalogo) || {};
    const todasCats = Array.from(new Set([...(catObj.pessoal || []), ...(catObj.negocio || [])]));
    api.folha(`
      <div class="linha sep gpc-m-39ae4d"><span class="linha">${I('agendar', 'g')}<h3>Nova Conta Recorrente</h3></span><button type="button" class="bt p r" data-folha="nao">✕</button></div>
      <div class="col peq gpc-m-1e6890">
        <label class="col gpc-m-4e9156"><span>Nome</span><div class="campo"><input id="fr-nome" placeholder="Ex.: Aluguel, Internet, DAS MEI, Contrato…"></div></label>
        <div class="grade gpc-m-f17001">
          <label class="col c6 gpc-m-4e9156"><span>Tipo</span><div class="campo"><select id="fr-tipo"><option value="despesa">Despesa fixa</option><option value="receita">Receita fixa</option></select></div></label>
          <label class="col c6 gpc-m-4e9156"><span>Escopo</span><div class="campo"><select id="fr-escopo"><option value="pessoal">Pessoal</option><option value="negocio">Negócio</option></select></div></label>
        </div>
        <div class="grade gpc-m-f17001">
          <label class="col c6 gpc-m-4e9156"><span>Valor mensal (R$)</span><div class="campo"><input id="fr-valor" type="number" step="0.01" min="0.01" placeholder="0,00"></div></label>
          <label class="col c6 gpc-m-4e9156"><span>Dia vencimento (1–31)</span><div class="campo"><input id="fr-dia" type="number" min="1" max="31" value="10"></div></label>
        </div>
        <label class="col gpc-m-4e9156"><span>Categoria</span><div class="campo"><select id="fr-cat">${todasCats.map(c => `<option>${esc(c)}</option>`).join('')}</select></div></label>
        <div class="acoes gpc-m-0d69e4">
          <button type="button" class="bt fin-bt-txt" data-folha="nao">Cancelar</button>
          <button type="button" class="bt fin-bt-txt cheio" id="fr-salvar">Salvar Conta</button>
        </div>
      </div>`, raizF => {
      raizF.querySelector('#fr-salvar').addEventListener('click', async () => {
        try {
          await pedir('financas_recorrente_salvar', {
            nome: raizF.querySelector('#fr-nome').value,
            tipo: raizF.querySelector('#fr-tipo').value,
            escopo: raizF.querySelector('#fr-escopo').value,
            valor: raizF.querySelector('#fr-valor').value,
            dia_vencimento: Number(raizF.querySelector('#fr-dia').value || 10),
            categoria: raizF.querySelector('#fr-cat').value,
          });
          api.fecharFolha();
          api.aviso('ok', 'Conta recorrente adicionada à projeção de 30 dias!');
          recarregar();
        } catch (e) { api.erro(e); }
      });
    });
  }

  function abrirImportarArquivo() {
    const api = state._api;
    api.folha(`
      <div class="linha sep gpc-m-39ae4d"><span class="linha">${I('upload', 'g')}<h3>Importar Extrato CSV / OFX</h3></span><button type="button" class="bt p r" data-folha="nao">✕</button></div>
      <div class="col peq gpc-m-1e6890">
        <span class="suave">Importe o extrato CSV do Mercado Pago ou arquivos OFX/CSV de outros bancos. Duplicados são ignorados automaticamente.</span>
        <input class="gpc-m-4ff15a" id="fi-arq" type="file" accept=".csv,.ofx,.qfx,.txt">
        <div class="acoes gpc-m-0d69e4">
          <button type="button" class="bt fin-bt-txt" data-folha="nao">Cancelar</button>
          <button type="button" class="bt fin-bt-txt cheio" id="fi-enviar">Importar</button>
        </div>
      </div>`, raizF => {
      raizF.querySelector('#fi-enviar').addEventListener('click', async () => {
        const inp = raizF.querySelector('#fi-arq');
        const arq = inp && inp.files && inp.files[0];
        if (!arq) return api.aviso('alerta', 'Selecione um arquivo CSV ou OFX primeiro.');
        try {
          const texto = await arq.text();
          const res = await pedir('financas_importar', { conteudo: texto, nome: arq.name }, 25000);
          api.fecharFolha();
          api.aviso('ok', `Importação concluída: ${res.importados} novos (${res.duplicados} duplicados ignorados)`);
          recarregar();
        } catch (e) { api.erro(e); }
      });
    });
  }

  /* ------------------------------------------------------------------ Eventos DOM */
  function ligarEventosDOM(raiz) {
    const api = state._api;
    raiz.querySelectorAll('[data-fin-escopo]').forEach(b => b.addEventListener('click', () => {
      state.escopo = b.dataset.finEscopo;
      state.categoria = '';
      recarregar(true);
    }));
    const selPer = raiz.querySelector('#fin-periodo-sel');
    if (selPer) selPer.addEventListener('change', () => { state.periodo = selPer.value; recarregar(true); });

    const inpBusca = raiz.querySelector('#fin-busca-inp');
    let tBusca = null;
    if (inpBusca) inpBusca.addEventListener('input', () => {
      state.busca = inpBusca.value;
      clearTimeout(tBusca);
      tBusca = setTimeout(() => recarregar(true), 220);
    });

    raiz.querySelectorAll('[data-fin-cat]').forEach(b => b.addEventListener('click', () => {
      state.categoria = state.categoria === b.dataset.finCat ? '' : b.dataset.finCat;
      recarregar(true);
    }));

    raiz.querySelectorAll('[data-fin-tx]').forEach(b => b.addEventListener('click', () => abrirEditarTx(Number(b.dataset.finTx))));

    raiz.querySelectorAll('[data-fin-rec-pagar]').forEach(b => b.addEventListener('click', async () => {
      if (state.dados && state.dados.modo_demo) return api.aviso('info', 'No modo demonstração, conecte ou desative o demo para marcar contas reais.');
      try {
        const res = await pedir('financas_recorrente_pagar', { id: Number(b.dataset.finRecPagar), lancar: true });
        api.aviso('ok', res.pago ? 'Conta marcada como paga e lançada no extrato!' : 'Pagamento desmarcado.');
        recarregar(true);
      } catch (e) { api.erro(e); }
    }));

    raiz.querySelectorAll('[data-fin-acao]').forEach(b => b.addEventListener('click', async () => {
      const a = b.dataset.finAcao;
      if (a === 'discreto') {
        state.discreto = !state.discreto;
        try {
          localStorage.setItem(CHAVE_DISCRETO, state.discreto ? '1' : '0');
          if (state.discreto) localStorage.removeItem(CHAVE_SNAP);
        } catch (_) { }
        desenhar();
      } else if (a === 'config-mp') abrirConfigMP(false);
      else if (a === 'config-saldo') abrirConfigMP(true);
      else if (a === 'novo-lancamento') abrirNovoLancamento();
      else if (a === 'nova-recorrente') abrirNovaRecorrente();
      else if (a === 'importar') abrirImportarArquivo();
      else if (a === 'limpar-cat') { state.categoria = ''; recarregar(true); }
      else if (a === 'limpar-busca') { state.busca = ''; recarregar(true); }
      else if (a === 'limpar-ia') { state.analiseIA = ''; desenhar(); }
      else if (a === 'sair-demo') {
        try { await pedir('financas_modo_demo', { ativo: false }); recarregar(); } catch (e) { api.erro(e); }
      } else if (a === 'sincronizar') {
        if (!state.dados || !state.dados.config || !state.dados.config.tem_token) return abrirConfigMP();
        state.sincronizando = true; desenhar();
        try {
          const r = await pedir('financas_sincronizar', { dias: 180 }, 35000);
          const repTxt = r.reparados ? `, ${r.reparados} corrigidos` : '';
          const balTxt = r.saldo_bloqueado_api && (!state.dados || !state.dados.config || state.dados.config.saldo_manual == null)
            ? ' · Informe seu saldo atual em Ajustes (API MP retornou 403 no saldo).' : '';
          api.aviso('ok', `Mercado Pago sincronizado: ${r.novos || 0} novos${repTxt} (${r.total_entradas || 0} entradas, ${r.total_saidas || 0} saídas)${balTxt}`, 5000);
          await recarregar(true);
        } catch (e) { api.erro(e); }
        finally { state.sincronizando = false; desenhar(); }
      } else if (a === 'classificar-ia') {
        state.classificandoIA = true; desenhar();
        try {
          const r = await pedir('financas_classificar_ia', {}, 28000);
          api.aviso('ok', r.mensagem || `${r.classificados || 0} movimentações classificadas com IA!`);
          await recarregar(true);
        } catch (e) { api.erro(e); }
        finally { state.classificandoIA = false; desenhar(); }
      } else if (a === 'analisar-ia') {
        state.analisandoIA = true; desenhar();
        try {
          const r = await pedir('financas_analisar_ia', { escopo: state.escopo, periodo: state.periodo }, 28000);
          state.analiseIA = (r && r.analise) || '';
        } catch (e) { api.erro(e); }
        finally { state.analisandoIA = false; desenhar(); }
      }
    }));
  }

  function montar(raiz, cx, api) {
    state._raiz = raiz;
    state._cx = cx;
    state._api = api;
    if (!state.dados) {
      const snap = lerSnapFin();
      if (snap) state.dados = snap;
    }
    desenhar();
    recarregar(!!state.dados);
  }

  window.GPCFinancas = { montar, discreto: () => state.discreto };
})();
