/* NOPC — Módulo Ponte Android/ESP32, Conectar Celular e Diagnóstico Inteligente */
(function () {
  'use strict';
  window.GPCMod = window.GPCMod || {};
  window.GPCMod.criarPonteDiag = function (ctx) {
    const {
      $, I, cache, esc, bytes, btn, barra, cab, aviso, erro,
      folha, fecharFolha, confirmar, perguntar, pcLigado, espOnline,
      b64url,
    } = ctx;

  /* ------------------------------------------------------------------ Ajustes: ponte ESP32 */
  function cartaoPonte() {
    const e = ctx.cx && ctx.cx.esp, android = e && e.tipo === 'android';
    return `<section class="cartao vidro c6">${cab('ponte', 'Ponte de ligação', `<span class="chip">${android ? I('android', 'p') : ''}${espOnline() ? 'online' : 'offline'}${e && e.versao ? ' · ' + esc(String(e.versao).replace(/^android-/, 'v')) : ''}</span>`)}
      <div class="col peq"><span class="suave">Aparelho que fica em casa e liga o PC desligado: a placa ESP32 (aperta o botão) ou um celular Android antigo (manda o Wake-on-LAN).</span>
      ${e && e.aviso ? `<div class="linha">${I('info', 'p')}${esc(e.aviso)}</div>` : ''}
      <div class="linha gpc-u-2ae29d">
        ${btn('android', 'Instalar no Celular via USB', '', 'data-a="ponte-instalar-usb"')}
        ${btn('codigo', 'Copiar código da ponte', '', 'data-a="ponte-codigo"')}
        ${btn('firmware', 'Atualizar a placa ESP32', '', 'data-a="ponte-firmware"' + (espOnline() && !android ? '' : ' disabled'))}
        ${btn('android', 'Manual do Android', '', 'data-a="ponte-android"')}
        ${btn('ponte_config', 'Configurar a placa ESP32', '', 'data-a="ponte-config"')}
      </div></div></section>`;
  }
  const servidorLocal = () => !!(ctx.par && /^(127\.0\.0\.1|localhost)$/i.test(ctx.par.h || ''));

  let folhaConectarAtiva = false;
  async function folhaConectarCelular() {
    folhaConectarAtiva = true;
    let codigo = '';
    let link = '';
    if (ctx.par) {
      try {
        const obj = { v: 1, d: ctx.par.d, n: ctx.par.n, h: ctx.par.h, p: ctx.par.p || 8884, w: ctx.par.w || '/mqtt', u: ctx.par.u || '', s: ctx.par.s || '', k: ctx.par.k, t: ctx.par.t !== false, o: ctx.par.o || 8883 };
        const str = unescape(encodeURIComponent(JSON.stringify(obj)));
        codigo = btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      } catch (e) { }
    }

    async function buscarDadosConexao(garantir) {
      const url = '/api/local' + (garantir ? '?garantir=1' : '') + (garantir ? '&' : '?') + 't=' + Date.now();
      try {
        const r = await (await fetch(url, { cache: 'no-store' })).json();
        if (r.codigo) codigo = r.codigo;
        if (r.link) link = r.link;
      } catch (e) { }
      if (!link && codigo) {
        const base = location.href.split('#')[0].split('?')[0];
        link = base + '#par=' + codigo;
      }
    }

    // Busca dados imediatamente e em seguida valida/garante túnel ativo
    await buscarDadosConexao(false);

    const qrImg = link ? ('/api/qr?t=' + encodeURIComponent(link) + '&v=' + Date.now()) : ('img/qrcode_celular.png?v=' + Date.now());

    const pFolha = folha(`
      <div class="linha sep u-mb12">
        <span class="linha"><span class="titulo-folha">${I('qrcode', 'g')}</span><h3>Conectar Celular</h3></span>
        ${btn('confirmar', 'Pronto', 'r cheio', 'data-folha="ok"')}
      </div>
      <div class="col u-tc u-items-center">
        <div id="qr-box-container" class="u-qr-card">
          <img id="qr-img-tag" src="${qrImg}" alt="QR Code Conectar Celular" class="u-qr-img">
        </div>
        <p class="suave peq u-mb14-lh">Aponte a <b>câmera do seu iPhone 16</b> ou <b>Android</b> para este QR Code para conectar e controlar o PC imediatamente.</p>
        
        <div class="u-w100 u-tl u-mb10">
          <span class="rotulo-campo peq suave">Link direto (copiar e abrir no celular)</span>
          <div class="campo u-mt4">
            <input class="gpc-u-267805" readonly value="${esc(link)}" id="qr-input-link" aria-label="Link de conexão">
            ${btn('copiar', 'Copiar', 'p r cheio', 'id="bt-copiar-link"')}
          </div>
        </div>

        <div class="u-w100 u-tl">
          <span class="rotulo-campo peq suave">Código de pareamento manual</span>
          <div class="campo u-mt4">
            <input class="gpc-u-b65790" readonly value="${esc(codigo)}" id="qr-input-cod" aria-label="Código de pareamento">
            ${btn('copiar', 'Copiar', 'p r', 'id="bt-copiar-cod"')}
          </div>
        </div>

        <div class="linha u-g8 u-w100 u-mt14">
          ${btn('ponte', 'Ligar / Conectar Ponte USB', 'p r cheio u-f1', 'id="bt-ligar-ponte"')}
          ${btn('nuvem', 'Atualizar QR Code & Rota', 'p r u-f1', 'id="bt-atualizar-servidor"')}
        </div>

        <div class="col peq suave gpc-u-d8306d">
          <b class="u-col-txt">Dica para iPhone (virar app na tela):</b>
          <span>1. Abra o link no <b>Safari</b>.</span>
          <span>2. Toque em <b>Compartilhar</b> (ícone do quadrado com seta para cima).</span>
          <span>3. Selecione <b>"Adicionar à Tela de Início"</b>.</span>
        </div>
      </div>
    `, raiz => {
      const imgInit = raiz.querySelector('#qr-img-tag');
      if (imgInit && link) {
        imgInit.addEventListener('error', () => {
          imgInit.src = '/api/qr?t=' + encodeURIComponent(link);
        }, { once: true });
      }
      function aplicarDados(novoLink, novoCod) {
        const inpL = raiz.querySelector('#qr-input-link');
        const inpC = raiz.querySelector('#qr-input-cod');
        const imgTag = raiz.querySelector('#qr-img-tag');
        if (inpL && novoLink) inpL.value = novoLink;
        if (inpC && novoCod) inpC.value = novoCod;
        if (imgTag && novoLink) {
          imgTag.src = '/api/qr?t=' + encodeURIComponent(novoLink) + '&v=' + Date.now();
        }
      }

      async function revalidarModal() {
        await buscarDadosConexao(true);
        aplicarDados(link, codigo);
      }

      // Revalida em segundo plano logo após abrir
      setTimeout(revalidarModal, 300);

      const bL = raiz.querySelector('#bt-copiar-link');
      if (bL) bL.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(link); aviso('copiar', 'Link copiado!'); } catch (e) {
          const inp = raiz.querySelector('#qr-input-link'); if (inp) { inp.select(); document.execCommand('copy'); aviso('copiar', 'Link copiado!'); }
        }
      });
      const bC = raiz.querySelector('#bt-copiar-cod');
      if (bC) bC.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(codigo); aviso('copiar', 'Código copiado!'); } catch (e) {
          const inp = raiz.querySelector('#qr-input-cod'); if (inp) { inp.select(); document.execCommand('copy'); aviso('copiar', 'Código copiado!'); }
        }
      });
      const bPonte = raiz.querySelector('#bt-ligar-ponte');
      if (bPonte) bPonte.addEventListener('click', async () => {
        try {
          aviso('ponte', 'Verificando e ligando ponte no celular USB...');
          const hdrPonte = typeof window.gpcAuthHeaders === 'function'
            ? window.gpcAuthHeaders({ 'Content-Type': 'application/json' })
            : { 'Content-Type': 'application/json' };
          const r = await (await fetch('/api/ponte/instalar', { method: 'POST', headers: hdrPonte, body: JSON.stringify({}) })).json();
          if (r.erro) throw new Error(r.erro);
          aviso('ok', 'Ponte USB ligada com sucesso!');
        } catch (e) { aviso('alerta', e.message || 'Falha ao ligar ponte USB'); }
      });
      const bSrv = raiz.querySelector('#bt-atualizar-servidor');
      if (bSrv) bSrv.addEventListener('click', async () => {
        try {
          aviso('nuvem', 'Garantindo túnel ativo e gerando novo QR Code...');
          bSrv.disabled = true;
          await buscarDadosConexao(true);
          aplicarDados(link, codigo);
          aviso('ok', 'QR Code e rota sincronizados!');
        } catch (e) {
          aviso('alerta', e.message || 'Falha ao sincronizar servidor');
        } finally {
          bSrv.disabled = false;
        }
      });
    }, 'media');

    try {
      await pFolha;
    } finally {
      folhaConectarAtiva = false;
      // Ao fechar a folha, revalida em segundo plano para a próxima abertura estar 100% pronta
      buscarDadosConexao(false).catch(() => {});
    }
  }

  async function folhaDiagnosticoRecursos() {
    if (!pcLigado()) {
      return aviso('alerta', 'O PC precisa estar ligado para ver o diagnóstico de recursos.');
    }

    aviso('ram', 'Carregando diagnóstico de processos…', 1500);

    let diag = null;
    try {
      diag = await ctx.cx.pedir('diagnostico_recursos', {}, { tempo: 15000 });
    } catch (e) {
      return erro('Não foi possível obter os dados de diagnóstico: ' + (e.message || e));
    }

    if (!diag || !diag.processos) {
      return aviso('alerta', 'Nenhum dado de diagnóstico retornado.');
    }

    function renderConteudo(d, raiz) {
      const ram = d.ram || {};
      const cpu = d.cpu || {};
      const procs = d.processos || [];

      const html = `
        <div class="linha sep u-mb12 u-items-start">
          <div class="linha u-g10">
            <div class="titulo-folha">${I('ram')}</div>
            <div>
              <h3 class="u-m0 u-fs-md">Diagnóstico de Recursos & Memória</h3>
              <span class="suave peq">Consumo detalhado de memória RAM e processador com sugestões inteligentes.</span>
            </div>
          </div>
          <button class="bt" data-folha-fechar="sim" aria-label="Fechar">${I('cancelar')}</button>
        </div>

        <div class="banner-otimizacao">
          <div class="col gpc-u-443efd">
            <div class="linha u-g8 u-wrap">
              <b>Uso Total de RAM:</b>
              <span class="chip on gpc-u-c5fae6">${ram.pct}%</span>
              <span class="suave peq">(${bytes(ram.usada)} de ${bytes(ram.total)})</span>
            </div>
            ${barra(ram.pct, 'fina')}
            <div class="linha peq suave gpc-u-4aabe1">
              <span>Disponível: <b>${bytes(ram.livre)}</b></span>
              <span>Uso do Processador: <b>${cpu.pct}%</b></span>
            </div>
          </div>
          <div>
            <button class="bt cheio gpc-u-f17001" id="bt-otimizar-ram">
              ${I('energia', 'p')}<span>Otimizar & Liberar RAM</span>
            </button>
          </div>
        </div>

        <div class="linha sep gpc-u-55c2f8">
          <b class="peq">Softwares que mais consomem Recursos (${procs.length})</b>
          <div class="chips u-g6">
            <span class="badge-seguro">🟢 Seguro fechar</span>
            <span class="badge-atencao">🟡 Cuidado: Utilitário</span>
            <span class="badge-sistema">🔴 Sistema Windows</span>
          </div>
        </div>

        <div class="lista proc-diag-lista">
          ${procs.map((p) => {
            const badgeClass = p.categoria === 'sistema' ? 'badge-sistema' : p.categoria === 'atencao' ? 'badge-atencao' : 'badge-seguro';
            const sugestaoClass = p.categoria;
            const ehSeguro = p.pode_encerrar;

            return `
              <div class="item proc-diag-item">
                <div class="proc-diag-topo">
                  <div class="proc-diag-cab">
                    <div class="proc-diag-titulo-linha">
                      <b class="proc-diag-nome">${esc(p.nome)}</b>
                      <span class="${badgeClass} proc-diag-badge">${esc(p.badge)}</span>
                    </div>
                    <span class="proc-diag-exe">(${esc(p.nome_exe)}${p.pids.length > 1 ? ` · ${p.pids.length} instâncias` : ''})</span>
                  </div>
                  <div class="proc-diag-met">
                    <div class="proc-diag-nums">
                      <div class="gpc-u-48dfc2">${bytes(p.mem)}</div>
                      <div class="peq suave">${p.mem_pct}% RAM · ${p.cpu}% CPU</div>
                    </div>
                    ${ehSeguro ? `
                      <button class="bt p gpc-u-a2e3a7" data-encerrar-nome="${esc(p.nome_exe)}" data-encerrar-titulo="${esc(p.nome)}" data-pids="${p.pids.join(',')}">
                        ${I('cancelar', 'p')}<span>Encerrar</span>
                      </button>
                    ` : ''}
                  </div>
                </div>
                <div class="sugestao-box ${sugestaoClass}">
                  <b>Sugestão do sistema:</b> ${esc(p.sugestao)}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;

      raiz.innerHTML = html;

      const btFechar = raiz.querySelector('[data-folha-fechar]');
      if (btFechar) btFechar.addEventListener('click', () => fecharFolha(true));

      const btOtimizar = raiz.querySelector('#bt-otimizar-ram');
      if (btOtimizar) {
        btOtimizar.addEventListener('click', async () => {
          btOtimizar.disabled = true;
          btOtimizar.innerHTML = '<span>Otimizando…</span>';
          try {
            const res = await ctx.cx.pedir('liberar_memoria', {}, { tempo: 10000 });
            if (res && res.ok) {
              const libMb = (res.liberado_bytes / (1024 * 1024)).toFixed(0);
              aviso('ok', `Memória otimizada! ${libMb > 0 ? libMb + ' MB' : 'Vários MB'} de RAM liberados.`);
              const novoDiag = await ctx.cx.pedir('diagnostico_recursos', {}, { tempo: 10000 });
              if (novoDiag) renderConteudo(novoDiag, raiz);
            } else {
              erro(res && res.erro ? res.erro : 'Não foi possível otimizar a memória.');
              btOtimizar.disabled = false;
              btOtimizar.innerHTML = `${I('energia', 'p')}<span>Otimizar & Liberar RAM</span>`;
            }
          } catch (err) {
            erro('Erro ao liberar memória: ' + (err.message || err));
            btOtimizar.disabled = false;
            btOtimizar.innerHTML = `${I('energia', 'p')}<span>Otimizar & Liberar RAM</span>`;
          }
        });
      }

      raiz.querySelectorAll('[data-encerrar-nome]').forEach(b => {
        b.addEventListener('click', async () => {
          const nomeExe = b.getAttribute('data-encerrar-nome');
          const titulo = b.getAttribute('data-encerrar-titulo');
          const pids = (b.getAttribute('data-pids') || '').split(',').filter(Boolean);

          const ok = await perguntar('cancelar', `Deseja encerrar ${titulo}?`, `Isso vai fechar o processo (${nomeExe}) imediatamente. Dados não salvos nele podem ser perdidos.`);
          if (!ok) return;

          b.disabled = true;
          try {
            const res = await ctx.cx.pedir('encerrar', { nome: nomeExe, pids: pids }, { tempo: 10000 });
            if (res && !res.erro) {
              aviso('ok', `${titulo} foi encerrado com sucesso.`);
              const novoDiag = await ctx.cx.pedir('diagnostico_recursos', {}, { tempo: 10000 });
              if (novoDiag) renderConteudo(novoDiag, raiz);
            } else {
              erro(res && res.erro ? res.erro : 'Falha ao encerrar processo.');
              b.disabled = false;
            }
          } catch (err) {
            erro('Erro ao encerrar: ' + (err.message || err));
            b.disabled = false;
          }
        });
      });
    }

    folha('<div id="area-diagnostico-recursos"></div>', raiz => {
      const area = raiz.querySelector('#area-diagnostico-recursos');
      if (area) renderConteudo(diag, area);
    }, 'larga');
  }

  async function folhaPonteInstalarUSB() {
    if (!pcLigado()) {
      return aviso('alerta', 'O PC precisa estar ligado para instalar a ponte no celular.');
    }

    aviso('android', 'Procurando celulares conectados via USB ou Wi-Fi…', 2000);

    let res = null;
    try {
      if (window.location.protocol.startsWith('http')) {
        try {
          const hdrDisp = typeof window.gpcAuthHeaders === 'function' ? window.gpcAuthHeaders() : {};
          const r = await fetch('/api/ponte/dispositivos', { headers: hdrDisp });
          if (r.ok) res = await r.json();
        } catch (_) {}
      }
      if (!res || !res.aparelhos) {
        res = await ctx.cx.pedir('ponte_dispositivos', {}, { tempo: 10000 });
      }
    } catch (e) {
      return erro('Erro ao buscar celulares: ' + (e.message || e));
    }

    const aparelhos = (res && res.aparelhos) || [];

    if (!aparelhos.length) {
      return folha(`
        <div class="grande">
          <div class="ico">${I('android')}</div>
          <h3>Nenhum Celular Conectado</h3>
          <div class="suave peq gpc-u-c18ae5">
            Não foi encontrado nenhum celular Android via USB ou Wi-Fi.<br><br>
            <b>Como conectar:</b><br>
            1. Conecte o celular Android ao PC pelo <b>cabo USB</b>.<br>
            2. Ative a <b>Depuração USB</b> em <i>Configurações &gt; Opções do Desenvolvedor</i> no Android.<br>
            3. Se aparecer na tela do celular, marque <b>"Sempre permitir a partir deste computador"</b> e toque em OK.
          </div>
        </div>
        <div class="acoes">
          ${btn('cancelar', 'Fechar', 'g r cheio', 'data-folha-fechar="sim"')}
        </div>
      `, raiz => {
        const bF = raiz.querySelector('[data-folha-fechar]');
        if (bF) bF.addEventListener('click', () => fecharFolha(false));
      });
    }

    let selecionado = aparelhos[0].id;
    const listaHtml = aparelhos.map((a, idx) => `
      <label class="item gpc-u-8011c5">
        <input class="gpc-u-593c77" type="radio" name="aparelho-ponte" value="${esc(a.id)}" ${idx === 0 ? 'checked' : ''}>
        <div class="ico gpc-u-216f28">${I('android')}</div>
        <div class="meio">
          <b>${esc(a.nome)}</b>
          <div class="suave peq">${esc(a.id)} · <span class="badge-seguro">${esc(a.conexao)}</span></div>
        </div>
      </label>
    `).join('');

    folha(`
      <div class="linha sep u-mb12 u-items-start">
        <div class="linha u-g10">
          <div class="titulo-folha">${I('android')}</div>
          <div>
            <h3 class="u-m0 u-fs-md">Instalar Ponte no Celular</h3>
            <span class="suave peq">Configure este celular para ligar seu PC à distância via Wake-on-LAN.</span>
          </div>
        </div>
        <button class="bt" data-folha-fechar="sim" aria-label="Fechar">${I('cancelar')}</button>
      </div>

      <div class="col u-g12">
        <div class="sugestao-box seguro u-lh145">
          <b>O que isso faz:</b> O sistema copia o script da ponte e o código criptografado do PC para o celular via conexão USB/ADB e aciona o <b>Termux</b> para que ele fique ouvindo os comandos de ligar enviados pelo seu iPhone.
        </div>

        <b class="peq">Escolha o celular conectado:</b>
        <div class="lista">${listaHtml}</div>

        <div class="linha peq suave gpc-u-954f91">
          ${I('info', 'p')}<span><b>Importante:</b> Desbloqueie a tela do celular Android antes de confirmar.</span>
        </div>
      </div>

      <div class="acoes u-mt16">
        ${btn('cancelar', 'Cancelar (Não instalar)', 'g r', 'data-folha-fechar="sim"')}
        <button class="bt g r cheio gpc-u-35ecb1" id="bt-confirmar-instalacao-ponte">
          ${I('confirmar', 'p')}<span>Confirmar e Instalar</span>
        </button>
      </div>
    `, raiz => {
      const bFechar = raiz.querySelectorAll('[data-folha-fechar]');
      bFechar.forEach(b => b.addEventListener('click', () => fecharFolha(false)));

      const radios = raiz.querySelectorAll('input[name="aparelho-ponte"]');
      radios.forEach(r => r.addEventListener('change', () => { selecionado = r.value; }));

      const btConfirmar = raiz.querySelector('#bt-confirmar-instalacao-ponte');
      if (btConfirmar) {
        btConfirmar.addEventListener('click', async () => {
          const ap = aparelhos.find(x => x.id === selecionado) || aparelhos[0];
          btConfirmar.disabled = true;
          btConfirmar.innerHTML = '<span>Instalando no celular…</span>';

          try {
            let resInst = null;
            if (window.location.protocol.startsWith('http')) {
              try {
                const hdrInst = typeof window.gpcAuthHeaders === 'function'
                  ? window.gpcAuthHeaders({ 'Content-Type': 'application/json' })
                  : { 'Content-Type': 'application/json' };
                const postR = await fetch('/api/ponte/instalar', {
                  method: 'POST',
                  headers: hdrInst,
                  body: JSON.stringify({ id: ap.id })
                });
                if (postR.ok) resInst = await postR.json();
              } catch (_) {}
            }
            if (!resInst) {
              resInst = await ctx.cx.pedir('ponte_instalar_usb', { id: ap.id }, { tempo: 25000 });
            }

            if (resInst && resInst.ok) {
              fecharFolha(true);
              aviso('ok', `Ponte enviada com sucesso para ${ap.nome}! Em instantes o status mudará para Online.`, 7000);
            } else {
              erro(resInst && resInst.erro ? resInst.erro : 'Falha na instalação da ponte.');
              btConfirmar.disabled = false;
              btConfirmar.innerHTML = `${I('confirmar', 'p')}<span>Confirmar e Instalar</span>`;
            }
          } catch (err) {
            erro('Erro ao instalar: ' + (err.message || err));
            btConfirmar.disabled = false;
            btConfirmar.innerHTML = `${I('confirmar', 'p')}<span>Confirmar e Instalar</span>`;
          }
        });
      }
    }, 'media');
  }

  function folhaPonteAndroid() {
    const passos = [
      ['celular', 'Use um Android que fique <b>em casa</b>, ligado no carregador e no mesmo Wi-Fi do PC. Pode ser um aparelho antigo.'],
      ['baixar', 'Instale o app <b>Termux</b> e o <b>Termux:Boot</b> pela loja <b>F-Droid</b> (a versão da Play Store está desatualizada).'],
      ['pasta', 'Ligue o Android no PC pelo cabo USB (modo "Transferência de arquivos") e copie <b>GERENCIADOR PC\\android\\instalar_ponte.sh</b> para a pasta <b>Download</b> do celular.'],
      ['teclado', 'Abra o Termux e digite <b>termux-setup-storage</b> (toque em Permitir). Depois: <b>bash ~/storage/downloads/instalar_ponte.sh</b>'],
      ['codigo', 'Quando pedir, cole o <b>código da ponte</b> (botão abaixo; mande para o Android por e-mail ou WhatsApp para você mesmo).'],
      ['bateria', 'Em Configurações do Android > Apps > Termux > Bateria, escolha <b>Sem restrições</b>. Abra o Termux:Boot uma vez.'],
      ['ok', 'Em até 1 minuto o ícone da ponte acende aqui. Teste desligando o PC e tocando em Ligar.']];
    folha(`<div class="grande"><div class="ico">${I('android')}</div><h3>Ponte com celular Android</h3>
        <div class="suave">O iPhone (ou qualquer celular) manda "ligar" pela internet, e o Android em casa acorda o PC pela rede com Wake-on-LAN.</div></div>
      ${servidorLocal() ? `<div class="alerta u-mt14">${I('alerta')}<div>Seu servidor atual (<b>${esc(ctx.par.h)}</b>) só funciona dentro deste PC: quando o PC desliga, ele desliga junto. Para ligar à distância, configure um servidor na internet (ex.: HiveMQ Cloud, grátis) em <b>localhost:8765/configurar</b> e pareie de novo.</div></div>` : ''}
      <div class="col u-mt14">${passos.map((p, i) => `<div class="item"><div class="ico">${I(p[0])}</div><div class="u-f1-min0">${i + 1}. ${p[1]}</div></div>`).join('')}</div>
      <div class="linha peq suave u-mt12">${I('info', 'p')}O Wake-on-LAN precisa estar ativo na BIOS do PC ("Wake on LAN" ou "Power on by PCI-E") e o PC ligado por cabo de rede.</div>
      <div class="acoes">${btn('codigo', 'Copiar código da ponte', 'g r', 'data-a="ponte-codigo"')}${btn('ok', 'Pronto', 'g r cheio', 'data-folha="ok"')}</div>`);
  }
  function codigoPonte() {
    if (!ctx.par || !ctx.cx || !ctx.cx.espHex) throw new Error('Pareie com o PC primeiro');
    const d = { v: 1, h: ctx.par.h, o: ctx.par.o || (ctx.infoPC && ctx.infoPC.porta_tls) || 8883, u: ctx.par.u, s: ctx.par.s, d: ctx.par.d, k: ctx.cx.espHex, m: (ctx.infoPC && ctx.infoPC.mac_pc) || '', t: ctx.par.t !== false };
    return b64url(new TextEncoder().encode(JSON.stringify(d)));
  }
  async function copiarCodigoPonte() {
    try {
      const c = codigoPonte();
      try { await navigator.clipboard.writeText(c); aviso('codigo', 'Código da ponte copiado'); }
      catch (e) { await folha(`<div class="grande"><div class="ico">${I('codigo')}</div><h3>Código da ponte</h3></div><textarea class="campo gpc-u-4bb900" readonly>${esc(c)}</textarea><div class="acoes">${btn('ok', 'Fechar', 'g r cheio', 'data-folha="ok"')}</div>`); }
      if (!(ctx.infoPC && ctx.infoPC.mac_pc)) aviso('info', 'Sem o endereço da placa de rede: o Wake-on-LAN fica desligado na ponte. Abra Ajustes com o PC ligado.', 6000);
    } catch (e) { erro(e); }
  }
  function folhaPonte() {
    const passos = [
      ['ligar', 'Ligue a placa na tomada. Na primeira vez (ou segurando o botão BOOT por 5 segundos) ela cria a rede Wi-Fi <b>GerenciadorPC-Ponte</b>.'],
      ['codigo', 'Copie o código da ponte no botão abaixo.'],
      ['wifi', 'Nas configurações de Wi-Fi do celular, conecte em <b>GerenciadorPC-Ponte</b> (senha <b>gerenciador</b>).'],
      ['site', 'A página da ponte abre sozinha. Se não abrir, acesse <b>192.168.4.1</b>.'],
      ['ponte_config', 'Escolha o Wi-Fi da sua casa, digite a senha, cole o código e toque em salvar.'],
      ['ok', 'Volte para o Wi-Fi de casa. Em até 1 minuto o ícone da ponte acende aqui.']];
    folha(`<div class="grande"><div class="ico">${I('ponte_config')}</div><h3>Configurar a ponte</h3></div>
      <div class="col u-mt14">${passos.map((p, i) => `<div class="item"><div class="ico">${I(p[0])}</div><div class="u-f1-min0">${i + 1}. ${p[1]}</div></div>`).join('')}</div>
      <div class="acoes">${btn('codigo', 'Copiar código da ponte', 'g r', 'data-a="ponte-codigo"')}${btn('ok', 'Pronto', 'g r cheio', 'data-folha="ok"')}</div>`);
  }
  async function atualizarPonte() {
    if (location.protocol !== 'https:') return erro(new Error('Use o painel publicado (https) para atualizar a ponte.'));
    try {
      const r = await fetch('firmware/ponte.json', { cache: 'no-store' });
      if (!r.ok) return erro(new Error('Nenhum firmware publicado em firmware/ponte.json (veja o guia).'));
      const info = await r.json(), atual = ctx.cx.esp && ctx.cx.esp.versao;
      if (atual && atual === info.versao && !await perguntar('firmware', 'A ponte já está na versão ' + atual, 'Enviar de novo mesmo assim?')) return;
      if (atual !== info.versao && !await confirmar('firmware', 'Atualizar a ponte para ' + info.versao + '?', 'A placa reinicia sozinha em cerca de 1 minuto. Não tire da tomada.')) return;
      const bin = await (await fetch('firmware/' + info.arquivo, { cache: 'no-store' })).arrayBuffer();
      const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bin)), x => x.toString(16).padStart(2, '0')).join('');
      if (info.sha256 && sha !== info.sha256) throw new Error('O arquivo do firmware não confere. Publique de novo.');
      await ctx.cx.comandoEsp('atualizar', { url: new URL('firmware/' + info.arquivo, location.href).href, sha256: sha, tamanho: bin.byteLength });
      aviso('firmware', 'Atualização enviada para a ponte', 6000);
    } catch (e) { erro(e); }
  }


    return {
      cartaoPonte,
      folhaConectarAtiva: () => folhaConectarAtiva,
      folhaConectarCelular,
      folhaDiagnosticoRecursos,
      folhaPonteInstalarUSB,
      folhaPonteAndroid,
      copiarCodigoPonte,
      folhaPonte,
      atualizarPonte,
    };
  };
})();
