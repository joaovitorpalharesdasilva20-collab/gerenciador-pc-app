/* NOPC — Módulo Agendador de Energia (Ligar / Desligar / Ciclo) */
(function () {
  'use strict';
  window.GPCMod = window.GPCMod || {};
  window.GPCMod.criarAgendador = function (ctx) {
    const {
      $, I, esc, duracao, btnRow, cab, aviso, erro, confirmar,
      pcLigado, espOnline, repetir, render, usuarioEditando, falarSe,
    } = ctx;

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
    if (!ctx.cx || !pcLigado() || agCarregando) return;
    if (silencioso && (Date.now() - agCarregadoTs < 15000)) return;
    agCarregando = true;
    try {
      const r = await ctx.cx.pedir('agendamento_listar');
      agCarregadoTs = Date.now();
      if (r && Array.isArray(r.agendamentos)) {
        const mudou = JSON.stringify(ctx.cx.agendamentos || []) !== JSON.stringify(r.agendamentos);
        ctx.cx.agendamentos = r.agendamentos;
        if (r.rev) ctx.cx.agendamentosRev = r.rev;
        if (mudou && ctx.pagina === 'controle' && !usuarioEditando()) render();
      }
    } catch (e) {
      if (!silencioso) erro(e);
    } finally {
      agCarregando = false;
    }
  }

  async function salvarAgendamentoEnergia() {
    if (!ctx.cx) return;
    const on = pcLigado();
    const bridgeOn = espOnline();
    if (agModo === 'desligar' && !on && !bridgeOn) {
      aviso('alerta', 'Ligue o PC ou a Ponte Android para agendar');
      return;
    }
    if (agModo !== 'desligar' && !bridgeOn && !ctx.cx.demo) {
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
        const res = await ctx.cx.pedir('agendamento_salvar', ag);
        if (res && res.erro) throw new Error(res.erro);
        if (res && Array.isArray(res.agendamentos)) ctx.cx.agendamentos = res.agendamentos;
      } else {
        const rev = Date.now();
        await ctx.cx.comandoEsp('agendar_energia', { agendamento: ag, rev });
        ctx.cx.agendamentos = (ctx.cx.agendamentos || []).filter(x => x.id !== ag.id).concat([ag]).slice(-10);
        ctx.cx.agendamentosRev = rev;
      }
      aviso('agendar', resumoTextoAgendamento(ag));
      falarSe(resumoTextoAgendamento(ag));
      render();
    } catch (e) { erro(e); }
  }

  async function cancelarAgendamentoEnergia(alvoId) {
    if (!ctx.cx) return;
    const todos = !alvoId || alvoId === 'todos';
    if (todos && !await confirmar('cancelar', 'Cancelar todos os agendamentos?', 'Remove todos os timers de ligar e desligar ativos no PC e na Ponte.')) return;
    try {
      if (pcLigado()) {
        const res = await ctx.cx.pedir('agendamento_cancelar', { id: alvoId || 'todos' });
        if (res && Array.isArray(res.agendamentos)) ctx.cx.agendamentos = res.agendamentos;
      } else if (espOnline() || ctx.cx.demo) {
        const rev = Date.now();
        await ctx.cx.comandoEsp('cancelar_agendamento', { alvo_id: alvoId || 'todos', rev });
        ctx.cx.agendamentos = todos ? [] : (ctx.cx.agendamentos || []).filter(x => x.id !== alvoId);
        ctx.cx.agendamentosRev = rev;
      } else {
        throw new Error('PC e Ponte Android offline');
      }
      aviso('cancelar', todos ? 'Agendamentos cancelados' : 'Agendamento removido');
      render();
    } catch (e) { erro(e); }
  }

  function htmlCardAgendamento(on, bridgeOn) {
    const lista = (ctx.cx && Array.isArray(ctx.cx.agendamentos)) ? ctx.cx.agendamentos : [];
    const ordemEf = agOrdemManual ? agOrdem : (on ? 'desligar_ligar' : 'ligar_desligar');
    const podeAgendar = agModo === 'desligar' ? (on || bridgeOn) : (bridgeOn || (ctx.cx && ctx.cx.demo));
    const podeCancelar = lista.length > 0 || on;
    const previa = resumoTextoAgendamento(montarPayloadAgendamento());
    const avisoPonte = (agModo !== 'desligar' && !bridgeOn && !(ctx.cx && ctx.cx.demo))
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

    function montarEventosAgendador() {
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
    }

    return {
      htmlCardAgendamento,
      montarEventosAgendador,
      carregarAgendamentos,
      salvarAgendamentoEnergia,
      cancelarAgendamentoEnergia,
      atualizarPreviaAgendamentoDom,
      atualizarContadoresAgendamento,
    };
  };
})();
