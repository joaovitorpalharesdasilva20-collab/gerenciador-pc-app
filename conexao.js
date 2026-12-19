/* Conexão segura painel <-> agente (MQTT pela internet + AES-256-GCM ponta a ponta) */
(function () {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = { de: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), para: u => { let s = ''; const b = new Uint8Array(u); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); } };
  const aleatorio = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2, '0')).join('');

  function lerPareamento(codigo) {
    codigo = String(codigo || '').trim().replace(/^.*#par=/, '').replace(/\s+/g, '');
    const pad = codigo + '==='.slice((codigo.length + 3) % 4);
    const json = JSON.parse(dec.decode(b64.de(pad.replace(/-/g, '+').replace(/_/g, '/'))));
    if (json.v !== 1 || !json.d || !json.k || !json.h) throw new Error('Código de pareamento inválido');
    return json;
  }

  class Emissor {
    constructor() { this._h = {}; }
    on(ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return () => this.off(ev, fn); }
    off(ev, fn) { this._h[ev] = (this._h[ev] || []).filter(f => f !== fn); }
    emit(ev, ...a) { (this._h[ev] || []).forEach(f => { try { f(...a); } catch (e) { console.error(e); } }); }
  }

  class Conexao extends Emissor {
    constructor(par) {
      super();
      this.par = par;
      this.dev = par.d;
      // QoS 0 não grava nada; isto limpa o que versões antigas deixaram no navegador (pode lotar o armazenamento)
      try { Object.keys(localStorage).filter(k => /^(Sent|Received):/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (e) { }
      let cid = null;
      try { cid = localStorage.getItem('gpc_cid'); } catch (e) { }
      if (!cid) { cid = 'web-' + aleatorio(5); try { localStorage.setItem('gpc_cid', cid); } catch (e) { } }
      this.cid = cid + '-' + aleatorio(2);
      this.esperando = new Map();
      this.pedacos = new Map();
      this.online = false;
      this.httpAtivo = false;
      this.mqttOnline = false;
      this._timerPulso = null;
      this._timerReconc = null;
      this._ultimoReconc = 0;
      this._encerrado = false;
      this._falhasHttp = 0;
      this._httpEstavel404 = false;
      this.modoRemotoEstatico = (typeof location !== 'undefined') && (
        /\.(pages\.dev|github\.io|vercel\.app|netlify\.app)$/i.test(location.hostname) ||
        new URLSearchParams(location.search).get('remoto') === '1'
      );
      this.estado = null;
      this.resumo = null;
      this.esp = null;
      this.espNos = {};
      this.espTesteWol = {};
      this.agendamentos = [];
      this.agendamentosRev = 0;
      this.temaRemoto = null;
      this.demo = false;
    }
    t(s) { return 'gpc/' + this.dev + '/' + s; }

    async preparar() {
      if (!window.crypto || !crypto.subtle) throw new Error('Este navegador bloqueou a criptografia. Abra o painel por um endereço https:// ou pelo próprio PC (localhost).');
      const bruta = b64.de(this.par.k);
      this.chave = await crypto.subtle.importKey('raw', bruta, 'AES-GCM', false, ['encrypt', 'decrypt']);
      const mestre = await crypto.subtle.importKey('raw', bruta, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const espHex = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', mestre, enc.encode('esp32'))), x => x.toString(16).padStart(2, '0')).join('');
      this.chaveEsp = await crypto.subtle.importKey('raw', enc.encode(espHex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      this.espHex = espHex;
      const localHex = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', mestre, enc.encode('gpc-ipc-local-v1'))), x => x.toString(16).padStart(2, '0')).join('');
      this.tokenLocal = localHex;
      if (typeof window !== 'undefined') {
        window.__gpcTokenLocal = localHex;
        window.gpcAuthHeaders = (extra) => Object.assign(
          window.__gpcTokenLocal ? { 'X-GPC-Local-Token': window.__gpcTokenLocal } : {},
          extra || {}
        );
      }
    }

    async selar(obj) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.chave, enc.encode(JSON.stringify(Object.assign({ ts: Date.now() }, obj))));
      return JSON.stringify({ v: 1, iv: b64.para(iv), ct: b64.para(ct) });
    }
    async abrir(texto) {
      const e = JSON.parse(texto);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.de(e.iv) }, this.chave, b64.de(e.ct));
      return JSON.parse(dec.decode(pt));
    }

    async _tentarPulso() {
      if (typeof location === 'undefined' || location.protocol === 'file:' || this.modoRemotoEstatico) return false;
      // Só silencia /api/pulso quando o servidor realmente retornou 404/405 (hospedagem estática);
      // em localhost/LAN/túnel, falhas temporárias (ex: reinício do servidor NOPC) sempre se auto-recuperam!
      if (this._httpEstavel404 && this.mqttOnline) return false;
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const tmr = ctrl ? setTimeout(() => ctrl.abort(), 3500) : null;
      try {
        const resp = await fetch('/api/pulso?t=' + Date.now(), { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
        if (resp.status === 404 || resp.status === 405) {
          this._falhasHttp += 2;
          if (this._falhasHttp >= 2) this._httpEstavel404 = true;
          throw new Error('HTTP ' + resp.status);
        }
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const d = await resp.json();
        if (!d || !d.ok || !d.estado || !d.resumo) throw new Error('Pulso inválido');
        this._falhasHttp = 0;
        this._httpEstavel404 = false;
        const decRes = await this.abrir(d.resumo);
        this.httpAtivo = true;
        if (!this.online) {
          this.online = true;
          this.emit('conexao', true);
        }
        const estAnt = this.estado;
        const estMudou = !estAnt || estAnt.estado !== d.estado.estado || estAnt.nome !== d.estado.nome || !!estAnt.pausado !== !!d.estado.pausado || estAnt.versao !== d.estado.versao || estAnt.ip !== d.estado.ip;
        this.estado = d.estado;
        if (estMudou) this.emit('estado', this.estado);
        if (d.esp && (!this.esp || !this.mqttOnline)) {
          const espAnt = this.esp;
          const espMudou = !espAnt || !!espAnt.online !== !!d.esp.online || !!espAnt.android !== !!d.esp.android || espAnt.led !== d.esp.led;
          this.esp = d.esp;
          if (espMudou) this.emit('esp', this.esp);
        }
        if (Array.isArray(d.agendamentos)) {
          const revH = Number(d.agendamentos_rev || 0);
          if (revH > (this.agendamentosRev || 0) || (revH === 0 && !this.mqttOnline)) {
            const antJson = JSON.stringify(this.agendamentos || []);
            const novJson = JSON.stringify(d.agendamentos);
            this.agendamentos = d.agendamentos;
            if (revH > (this.agendamentosRev || 0)) this.agendamentosRev = revH;
            if (antJson !== novJson) this.emit('agendamentos', this.agendamentos);
          }
        }
        if (decRes && decRes.resumo) {
          this.resumo = decRes.resumo;
          this.emit('resumo', this.resumo);
        }
        return true;
      } catch (e) {
        this._falhasHttp = Math.min(10, (this._falhasHttp || 0) + 1);
        this.httpAtivo = false;
        if (!this.mqttOnline && this.online) {
          this.online = false;
          this.emit('conexao', false);
        }
        return false;
      } finally {
        if (tmr) clearTimeout(tmr);
      }
    }

    async forcarReconexaoHttp() {
      this._falhasHttp = 0;
      this._httpEstavel404 = false;
      return this._tentarPulso();
    }

    _reconectarRedeImediata(forcarReabertura) {
      if (this._encerrado) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const agora = Date.now();
      if (agora - (this._ultimoReconc || 0) < 1200) return;
      this._ultimoReconc = agora;

      this._falhasHttp = 0;
      if (!this.modoRemotoEstatico && !this._httpEstavel404) {
        this._tentarPulso();
      }
      if (!this.cliente || !this.par) return;
      const p = this.par;
      const conectarAgora = () => {
        if (this._encerrado || !this.cliente) return;
        try {
          if (typeof this.cliente.isConnected === 'function' && this.cliente.isConnected()) return;
          this.cliente.connect({
            useSSL: p.t !== false, userName: p.u, password: p.s,
            keepAliveInterval: 30, timeout: 20, cleanSession: true, reconnect: true,
            onFailure: () => {
              this.mqttOnline = false;
              if (!this.httpAtivo && this.online) {
                this.online = false;
                this.emit('conexao', false);
              }
            }
          });
        } catch (_) { }
      };
      try {
        const conectado = typeof this.cliente.isConnected === 'function' && this.cliente.isConnected();
        if (forcarReabertura && conectado) {
          this.mqttOnline = false;
          try { this.cliente.disconnect(); } catch (_) { }
          if (this._timerReconc) clearTimeout(this._timerReconc);
          this._timerReconc = setTimeout(() => {
            this._timerReconc = null;
            conectarAgora();
          }, 220);
        } else if (!conectado) {
          conectarAgora();
        }
      } catch (_) { }
    }

    async conectar() {
      this._encerrado = false;
      await this.preparar();
      const okHttp = this.modoRemotoEstatico ? false : await this._tentarPulso();
      if (this._timerPulso) clearInterval(this._timerPulso);
      if (!this.modoRemotoEstatico) {
        this._timerPulso = setInterval(() => {
          if (typeof document === 'undefined' || !document.hidden) this._tentarPulso();
        }, 3500);
      }
      if (typeof document !== 'undefined' && !this._visListener) {
        this._visListener = () => {
          if (document.hidden) return;
          // Ao voltar do segundo plano no iPhone (PWA standalone), garante reconexao imediata do MQTT/HTTP
          this._reconectarRedeImediata(false);
        };
        document.addEventListener('visibilitychange', this._visListener);
        window.addEventListener('focus', this._visListener);
      }
      if (typeof window !== 'undefined' && !this._onlineListener) {
        this._onlineListener = () => this._reconectarRedeImediata(true);
        this._offlineListener = () => {
          this.mqttOnline = false;
          this.httpAtivo = false;
          if (this._timerReconc) { clearTimeout(this._timerReconc); this._timerReconc = null; }
          if (this.online) {
            this.online = false;
            this.emit('conexao', false, 'Sem conexão de rede');
          }
        };
        window.addEventListener('online', this._onlineListener);
        window.addEventListener('offline', this._offlineListener);
      }
      if (typeof navigator !== 'undefined' && navigator.connection && typeof navigator.connection.addEventListener === 'function' && !this._netChangeListener) {
        this._netChangeListener = () => {
          if (navigator.onLine === false) {
            if (this._offlineListener) this._offlineListener();
            return;
          }
          this._reconectarRedeImediata(true);
        };
        navigator.connection.addEventListener('change', this._netChangeListener);
      }

      const p = this.par;
      this.cliente = new Paho.Client(p.h, Number(p.p || 8884), p.w || '/mqtt', this.cid);
      this.cliente.onMessageArrived = m => this._chegou(m.destinationName, m.payloadString).catch(e => console.warn('mensagem ignorada', e));
      this.cliente.onConnectionLost = r => {
        this.mqttOnline = false;
        if (!this.httpAtivo) {
          this.online = false;
          this.emit('conexao', false, r && r.errorMessage);
        }
      };
      this.cliente.onConnected = () => {
        this.mqttOnline = true;
        const jaOnline = this.online;
        this.online = true;
        ['estado', 'resumo', 'tema', 'esp/estado', 'esp/agendamentos', 'esp/nos/+', 'esp/teste_wol/+', 'res/' + this.cid].forEach(s => this.cliente.subscribe(this.t(s), { qos: 1 }));
        if (!jaOnline) this.emit('conexao', true);
      };
      const promMqtt = new Promise((ok, falha) => {
        this.cliente.connect({
          useSSL: p.t !== false, userName: p.u, password: p.s, keepAliveInterval: 30, timeout: 30, cleanSession: true, reconnect: true,
          onSuccess: () => ok(),
          onFailure: e => {
            this.mqttOnline = false;
            if (!this.httpAtivo) {
              this.emit('conexao', false, e.errorMessage);
              falha(new Error(e.errorMessage || 'Falha ao conectar no servidor'));
            } else {
              ok();
            }
          }
        });
      });
      if (okHttp) {
        promMqtt.catch(() => { });
        return;
      }
      return promMqtt;
    }

    async _chegou(topico, texto) {
      if (topico === this.t('estado')) {
        const est = JSON.parse(texto);
        if (this.httpAtivo && est.estado === 'sem_sinal') return;
        if (this.estado && est.ts && this.estado.ts && est.ts < this.estado.ts) return;
        this.estado = est;
        this.emit('estado', this.estado);
        return;
      }
      if (topico === this.t('esp/estado')) {
        this.esp = JSON.parse(texto);
        if (Array.isArray(this.esp.agendamentos) && Number(this.esp.agendamentos_rev || 0) > (this.agendamentosRev || 0)) {
          this.agendamentos = this.esp.agendamentos;
          this.agendamentosRev = Number(this.esp.agendamentos_rev || 0);
          this.emit('agendamentos', this.agendamentos);
        }
        this.emit('esp', this.esp);
        return;
      }
      if (topico === this.t('esp/agendamentos')) {
        try {
          const env = JSON.parse(texto);
          const p = env && env.p, s = env && env.s;
          if (!p || !s || !this.chaveEsp) return;
          const sig = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', this.chaveEsp, enc.encode(p))), x => x.toString(16).padStart(2, '0')).join('');
          if (sig.length !== s.length) return;
          let diff = 0;
          for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ s.charCodeAt(i);
          if (diff !== 0) return;
          const dados = JSON.parse(p);
          const rev = Number(dados.rev || 0);
          if (rev > (this.agendamentosRev || 0)) {
            this.agendamentosRev = rev;
            this.agendamentos = Array.isArray(dados.itens) ? dados.itens : [];
            this.emit('agendamentos', this.agendamentos);
          }
        } catch (_) { }
        return;
      }
      const prefNos = this.t('esp/nos/');
      if (topico.startsWith(prefNos)) {
        const noId = topico.slice(prefNos.length);
        if (noId) {
          this.espNos[noId] = JSON.parse(texto);
          this.emit('esp', this.esp);
        }
        return;
      }
      const prefTw = this.t('esp/teste_wol/');
      if (topico.startsWith(prefTw)) {
        const noId = topico.slice(prefTw.length);
        if (noId) {
          const obj = JSON.parse(texto);
          this.espTesteWol[noId] = obj;
          this.emit('teste_wol', obj);
        }
        return;
      }
      if (topico === this.t('resumo')) { const o = await this.abrir(texto); this.resumo = o.resumo; this.emit('resumo', this.resumo); return; }
      if (topico === this.t('tema')) {
        if (!texto || !texto.trim()) return;
        const o = await this.abrir(texto);
        if (o && o.tema) {
          this.temaRemoto = o.tema;
          this.emit('tema', this.temaRemoto);
        }
        return;
      }
      if (topico === this.t('res/' + this.cid)) {
        let env = JSON.parse(texto);
        if (env.pedaco) {
          const { id, i, n, d } = env.pedaco;
          const lista = this.pedacos.get(id) || new Array(n);
          lista[i] = d; this.pedacos.set(id, lista);
          const e = this.esperando.get(id);
          if (e && e.progresso) e.progresso(lista.filter(Boolean).length / n);
          if (lista.filter(x => x !== undefined).length < n) return;
          this.pedacos.delete(id);
          texto = lista.join('');
        }
        const r = await this.abrir(texto);
        const e = this.esperando.get(r.id);
        if (!e) return;
        // Se receber erro de acao desconhecida (agente principal antigo), aguarda 500ms pelo daemon de suporte
        if (!r.ok && r.dados && typeof r.dados.erro === 'string' && r.dados.erro.includes('ação desconhecida')) {
          if (!e._tentativa_espera) {
            e._tentativa_espera = true;
            setTimeout(() => {
              const ainda_esperando = this.esperando.get(r.id);
              if (ainda_esperando) {
                this.esperando.delete(r.id);
                clearTimeout(ainda_esperando.timer);
                ainda_esperando.falha(new Error(r.dados.erro));
              }
            }, 600);
            return;
          }
        }
        this.esperando.delete(r.id);
        clearTimeout(e.timer);
        if (r.ok) e.ok(r.dados); else e.falha(new Error((r.dados && r.dados.erro) || 'Falha'));
      }
    }

    pedir(acao, args, opcoes) {
      opcoes = opcoes || {};
      const id = aleatorio(8);
      const tempo = opcoes.tempo || 25000;
      return new Promise(async (ok, falha) => {
        if (!this.online) return falha(new Error('Sem conexão com o servidor'));
        if (this.httpAtivo) {
          const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const tmrHttp = ctrl ? setTimeout(() => ctrl.abort(), tempo) : null;
          try {
            const corpoSelado = await this.selar({ id, de: this.cid, acao, args: args || {} });
            const resp = await fetch('/api/cmd', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: corpoSelado,
              cache: 'no-store',
              signal: ctrl ? ctrl.signal : undefined
            });
            if (!resp.ok) throw new Error('HTTP ' + resp.status);
            const r = await this.abrir(await resp.text());
            if (r.ok) return ok(r.dados);
            return falha(new Error((r.dados && r.dados.erro) || 'Falha'));
          } catch (errHttp) {
            if (!this.mqttOnline) {
              this.httpAtivo = false;
              const msgHttp = errHttp && errHttp.name === 'AbortError'
                ? 'O PC não respondeu a tempo'
                : (/failed to fetch|networkerror|load failed/i.test(String((errHttp && errHttp.message) || ''))
                  ? 'Sem conexão com o servidor local do PC'
                  : ((errHttp && errHttp.message) || 'Falha de comunicação com o PC'));
              return falha(new Error(msgHttp));
            }
          } finally {
            if (tmrHttp) clearTimeout(tmrHttp);
          }
        }
        const timer = setTimeout(() => { this.esperando.delete(id); falha(new Error('O PC não respondeu a tempo')); }, tempo);
        this.esperando.set(id, { ok, falha, timer, progresso: opcoes.progresso });
        try {
          const msg = new Paho.Message(await this.selar({ id, de: this.cid, acao, args: args || {} }));
          msg.destinationName = this.t('cmd'); msg.qos = 0;
          this.cliente.send(msg);
        } catch (e) { clearTimeout(timer); this.esperando.delete(id); falha(e); }
      });
    }

    // Sinalização WebRTC criptografada AES-256-GCM: tenta porta local 8767 (LAN/localhost) e cai automaticamente para HiveMQ MQTT (4G/Túnel)
    pedirWebrtc(acao, args, opcoes) {
      opcoes = opcoes || {};
      const id = aleatorio(8);
      const tempo = opcoes.tempo || 10000;
      return new Promise(async (ok, falha) => {
        if (!this.online) return falha(new Error('Sem conexão com o servidor'));
        const corpoSelado = await this.selar({ id, de: this.cid, acao, args: args || {} });

        // 1. Em HTTP local (localhost ou LAN), tenta handshake direto na porta 8767 (<5ms)
        const host = (typeof location !== 'undefined' && location.hostname) || '';
        const ehHttpLocal = typeof location !== 'undefined' && location.protocol === 'http:' &&
          /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
        if (ehHttpLocal) {
          const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const tmr = ctrl ? setTimeout(() => ctrl.abort(), Math.min(tempo, 9000)) : null;
          try {
            const resp = await fetch(`http://${host}:8767/offer`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: corpoSelado,
              cache: 'no-store',
              signal: ctrl ? ctrl.signal : undefined
            });
            if (resp.ok) {
              const r = await this.abrir(await resp.text());
              if (r.ok) return ok(r.dados);
              return falha(new Error((r.dados && r.dados.erro) || 'Falha WebRTC'));
            }
          } catch (e) {
            // Cai silenciosamente para sinalização MQTT criptografada
          } finally {
            if (tmr) clearTimeout(tmr);
          }
        }

        // 2. Sinalização universal via HiveMQ MQTT (funciona em HTTPS Cloudflare Tunnel e 4G/5G!)
        if (!this.mqttOnline || !this.cliente) {
          return falha(new Error('Canal MQTT indisponível para sinalização WebRTC'));
        }
        const timer = setTimeout(() => { this.esperando.delete(id); falha(new Error('Serviço WebRTC não respondeu a tempo')); }, tempo);
        this.esperando.set(id, { ok, falha, timer });
        try {
          const msg = new Paho.Message(corpoSelado);
          msg.destinationName = this.t('webrtc/cmd'); msg.qos = 1;
          this.cliente.send(msg);
        } catch (e) { clearTimeout(timer); this.esperando.delete(id); falha(e); }
      });
    }

    async tarefa(acao, args, aoAndar) {
      const r = await this.pedir(acao, args);
      if (!r || !r.tarefa) return r;
      const inicio = Date.now();
      while (Date.now() - inicio < 3600e3) {
        await new Promise(s => setTimeout(s, 2000));
        const t = await this.pedir('tarefa', { id: r.tarefa });
        if (aoAndar) aoAndar(t);
        if (t.estado !== 'rodando') {
          if (t.estado === 'erro') throw new Error((t.resultado && t.resultado.erro) || 'Falha');
          return t.resultado;
        }
      }
      throw new Error('Tempo esgotado');
    }

    async _garantirMqtt(tempoMs) {
      const limite = tempoMs || 6000;
      if (this.mqttOnline && this.cliente && typeof this.cliente.isConnected === 'function' && this.cliente.isConnected()) {
        return true;
      }
      if (!this.cliente) {
        await this.conectar();
      } else {
        try {
          if (typeof this.cliente.isConnected === 'function' && !this.cliente.isConnected()) {
            const p = this.par;
            this.cliente.connect({
              useSSL: p.t !== false, userName: p.u, password: p.s,
              keepAliveInterval: 30, timeout: 20, cleanSession: true, reconnect: true
            });
          }
        } catch (_) { }
      }
      const inicio = Date.now();
      while (Date.now() - inicio < limite) {
        if (this.mqttOnline && this.cliente && typeof this.cliente.isConnected === 'function' && this.cliente.isConnected()) {
          return true;
        }
        await new Promise(r => setTimeout(r, 180));
      }
      return Boolean(this.mqttOnline && this.cliente && typeof this.cliente.isConnected === 'function' && this.cliente.isConnected());
    }

    async comandoEsp(acao, extra) {
      const mqttOk = await this._garantirMqtt(6000);
      if (!mqttOk) throw new Error('Sem conexão MQTT com a ponte de ligação. Verifique a internet ou use o App Permanente.');
      const p = JSON.stringify(Object.assign({}, extra || {}, { acao, ts: Math.floor(Date.now() / 1000), id: aleatorio(6) }));
      const s = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', this.chaveEsp, enc.encode(p))), x => x.toString(16).padStart(2, '0')).join('');
      const msg = new Paho.Message(JSON.stringify({ p, s }));
      msg.destinationName = this.t('esp/cmd'); msg.qos = 1;
      this.cliente.send(msg);
    }

    sair() {
      this._encerrado = true;
      if (this._timerPulso) { clearInterval(this._timerPulso); this._timerPulso = null; }
      if (this._timerReconc) { clearTimeout(this._timerReconc); this._timerReconc = null; }
      if (typeof document !== 'undefined' && this._visListener) {
        try { document.removeEventListener('visibilitychange', this._visListener); } catch (_) { }
      }
      if (typeof window !== 'undefined') {
        if (this._visListener) try { window.removeEventListener('focus', this._visListener); } catch (_) { }
        if (this._onlineListener) try { window.removeEventListener('online', this._onlineListener); } catch (_) { }
        if (this._offlineListener) try { window.removeEventListener('offline', this._offlineListener); } catch (_) { }
      }
      if (typeof navigator !== 'undefined' && navigator.connection && typeof navigator.connection.removeEventListener === 'function' && this._netChangeListener) {
        try { navigator.connection.removeEventListener('change', this._netChangeListener); } catch (_) { }
      }
      this._visListener = null;
      this._onlineListener = null;
      this._offlineListener = null;
      this._netChangeListener = null;
      try { this.cliente && this.cliente.disconnect(); } catch (e) { }
    }
  }

  /* ---------------------------------------------------------------- modo demonstração */
  class Demo extends Emissor {
    constructor() {
      super();
      this.demo = true; this.online = true; this.dev = 'demo';
      this.estado = { estado: 'ligado', ts: Date.now(), nome: 'PC da Sala', versao: '1.0.0' };
      const agoraS = Math.floor(Date.now() / 1000);
      this.esp = { online: true, led: true, tipo: 'android', modelo: 'Moto G10', bateria_nivel: 23, bateria_carregando: false, fonte_energia: 'bateria', bateria_temp: 32.4, bateria_ts: agoraS, ts: agoraS, versao: 'android-1.6', ip: '192.168.15.13', papel: 'primaria', prioridade: 0 };
      this.espNos = {
        'moto-g-10': { online: true, tipo: 'android', no_id: 'moto-g-10', modelo: 'Moto G10', papel: 'primaria', prioridade: 0, bateria_nivel: 23, bateria_carregando: false, fonte_energia: 'bateria', bateria_temp: 32.4, bateria_ts: agoraS, ts: agoraS, versao: 'android-1.6', ip: '192.168.15.13', bot_failover_ativo: false },
        'realme-rmx3834': { online: true, tipo: 'android', no_id: 'realme-rmx3834', modelo: 'Realme RMX3834', papel: 'reserva', prioridade: 1, bateria_nivel: 82, bateria_carregando: true, fonte_energia: 'usb', bateria_temp: 32.9, bateria_ts: agoraS, ts: agoraS, versao: 'android-1.6', ip: '192.168.15.10', bot_failover_ativo: false },
        'realme-rmx3938': { online: true, tipo: 'android', no_id: 'realme-rmx3938', modelo: 'Realme RMX3938', papel: 'reserva', prioridade: 2, bateria_nivel: 56, bateria_carregando: false, fonte_energia: 'bateria', bateria_temp: 32.3, bateria_ts: agoraS, ts: agoraS, versao: 'android-1.6', ip: '192.168.15.3', bot_failover_ativo: false }
      };
      this.espTesteWol = {};
      this.agendamentos = [];
      this.agendamentosRev = 0;
      this.t0 = Date.now() / 1000 - 3600 * 5.3;
      this.resumo = this._resumo();
      this.apps = [
        ['Google Chrome', '131.0.6778.86', 'Google LLC', 410], ['Spotify', '1.2.52.442', 'Spotify AB', 340], ['Discord', '1.0.9172', 'Discord Inc.', 380],
        ['Steam', '2.10.91.91', 'Valve Corporation', 980], ['Visual Studio Code', '1.95.3', 'Microsoft Corporation', 420], ['WinRAR 7.01', '7.01.0', 'win.rar GmbH', 9],
        ['OBS Studio', '30.2.3', 'OBS Project', 520], ['VLC media player', '3.0.21', 'VideoLAN', 160], ['Microsoft Office 365', '16.0.18129', 'Microsoft Corporation', 3900],
        ['NVIDIA App', '11.0.1.163', 'NVIDIA Corporation', 610], ['WhatsApp', '2.2445.4', 'WhatsApp Inc.', 280], ['CapCut', '5.1.0', 'Bytedance Pte. Ltd.', 1200]
      ].map((a, i) => ({ id: 'demo:' + i, nome: a[0], versao: a[1], editor: a[2], tamanho: a[3] * 1048576, instalado: '12/09/2026', desinstalavel: true }));
      setInterval(() => { this.resumo = this._resumo(); this.estado.ts = Date.now(); this.emit('resumo', this.resumo); }, 5000);
    }
    _onda(base, amp, per) { return Math.max(1, Math.min(99, base + amp * Math.sin(Date.now() / per) + (Math.random() - .5) * amp * .6)); }
    _resumo() {
      return {
        nome: 'PC da Sala', maquina: 'DESKTOP-SALA', sistema: 'Windows 11', processador: 'AMD Ryzen 7 5700X 8-Core Processor', nucleos: 8, threads: 16,
        ram_total: 32 * 2 ** 30, ligado_desde: this.t0, uptime_s: Date.now() / 1000 - this.t0,
        cpu: +this._onda(24, 14, 9000).toFixed(1), ram_pct: +this._onda(46, 4, 30000).toFixed(1), ram_usada: 14.8 * 2 ** 30,
        temp_cpu: +this._onda(57, 5, 15000).toFixed(1), disco_sistema_pct: 71.4, rede_down: this._onda(40, 30, 7000) * 1e5, rede_up: this._onda(8, 6, 5000) * 1e5, bateria: null
      };
    }
    _historico() {
      const a = [], agora = Date.now() / 1000;
      for (let i = 287; i >= 0; i--) {
        const t = agora - i * 300, h = new Date(t * 1000).getHours();
        const uso = (h >= 9 && h <= 23 ? 30 : 8) + 18 * Math.sin(i / 9) * Math.sin(i / 23) + Math.random() * 6;
        a.push({ t, cpu: +Math.max(2, uso).toFixed(1), ram: +(40 + 10 * Math.sin(i / 30) + Math.random() * 3).toFixed(1), temp: +(44 + uso * .45).toFixed(1), disco: 71 });
      }
      return { amostras: a };
    }
    async pedir(acao, args) {
      await new Promise(s => setTimeout(s, 250 + Math.random() * 350));
      const r = this.resumo, G = 2 ** 30;
      switch (acao) {
        case 'ping': return { pong: true };
        case 'info': return Object.assign({}, r, { versao_agente: '1.0.0', ia: true, modelo: 'demo', mac_pc: 'A8:A1:59:3C:22:10' });
        case 'resumo': return r;
        case 'historico': return this._historico();
        case 'saude': return Object.assign({}, r, {
          pontuacao: 88, alertas: [{ icone: 'disco', texto: 'Disco D:\\ com pouco espaço (89%)' }],
          cpu: { uso: r.cpu, nucleos: Array.from({ length: 16 }, () => Math.round(Math.random() * 60 + 5)), freq_mhz: 4120, freq_max_mhz: 4600, temp: r.temp_cpu },
          ram: { total: 32 * G, usada: 14.8 * G, pct: r.ram_pct, swap_total: 4 * G, swap_pct: 12 },
          temperaturas: [{ nome: 'CPU Package', grupo: 'AMD Ryzen 7', valor: r.temp_cpu }, { nome: 'GPU Core', grupo: 'NVIDIA GeForce RTX 3060', valor: 49 }, { nome: 'Composite', grupo: 'Samsung SSD 980', valor: 41 }],
          gpu: [{ nome: 'NVIDIA GeForce RTX 3060', temp: 49, uso: 12, mem_usada_mb: 2310, mem_total_mb: 12288 }],
          discos: [{ nome: 'Samsung SSD 980 1TB', tipo: 'SSD', saude: 'Healthy', tamanho: 1e12, barramento: 'NVMe', temp: 41, desgaste: 6, horas: 5210 }, { nome: 'Seagate ST2000DM008', tipo: 'HDD', saude: 'Healthy', tamanho: 2e12, barramento: 'SATA', temp: 36, desgaste: null, horas: 18200 }],
          particoes: this._particoes(), rede: { down: r.rede_down, up: r.rede_up }, bateria: null,
          processos: [['chrome.exe', 6.2, 2.1], ['Discord.exe', 2.4, .6], ['obs64.exe', 3.1, .4], ['Spotify.exe', 1.1, .3], ['explorer.exe', .6, .2], ['Code.exe', .9, .8]].map(p => ({ nome: p[0], pids: [1], cpu: p[1], mem: p[2] * G }))
        });
        case 'armazenamento': return { particoes: this._particoes(), fisicos: [{ nome: 'Samsung SSD 980 1TB', tipo: 'SSD', saude: 'Healthy', tamanho: 1e12, temp: 41, desgaste: 6, horas: 5210 }, { nome: 'Seagate ST2000DM008', tipo: 'HDD', saude: 'Healthy', tamanho: 2e12, temp: 36, horas: 18200 }], lixeira: { tamanho: 1.7 * G, itens: 213 }, temporarios: 3.2 * G };
        case 'analisar_pasta': return { tarefa: 'pasta:' + (args.caminho || 'C:\\Users\\Voce') };
        case 'atualizacoes': return { tarefa: 'upd' };
        case 'limpar_temp': case 'atualizar_app': case 'atualizar_todos': case 'desinstalar': return { tarefa: acao };
        case 'tarefa': return { estado: 'ok', resultado: this._tarefa(args.id) };
        case 'apps': return { lista: this.apps, winget: true };
        case 'atalhos': return { lista: ['Calculadora', 'Discord', 'Google Chrome', 'OBS Studio', 'Spotify', 'Steam', 'Visual Studio Code', 'VLC media player', 'WhatsApp', 'Word', 'Excel', 'Bloco de Notas'].map(n => ({ nome: n, id: n })) };
        case 'processos': return { lista: [] };
        case 'tela': return { jpeg: null, demo: true, largura: 1280, altura: 720, monitor: 1, monitores: 2 };
        case 'webcam': {
          const w = (args && args.largura) || 640, h = Math.round(w * 9 / 16);
          let b64 = '';
          try {
            const cv = document.createElement('canvas');
            cv.width = 480; cv.height = 270;
            const ctx = cv.getContext('2d');
            const g = ctx.createLinearGradient(0, 0, 480, 270);
            g.addColorStop(0, '#0f172a'); g.addColorStop(1, '#1e293b');
            ctx.fillStyle = g; ctx.fillRect(0, 0, 480, 270);
            ctx.fillStyle = '#ff670a'; ctx.beginPath(); ctx.arc(44, 34, 8, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 20px sans-serif'; ctx.fillText('WEBCAM DEMO · AO VIVO', 62, 41);
            ctx.fillStyle = '#94a3b8'; ctx.font = '15px monospace';
            ctx.fillText(new Date().toLocaleTimeString('pt-BR') + ` · ${w}x${h}`, 62, 68);
            b64 = cv.toDataURL('image/jpeg', 0.8).split(',')[1] || '';
          } catch (_) {}
          return { jpeg: b64, largura: w, altura: h, fullhd: !!(args && args.fullhd), ts: Math.floor(Date.now() / 1000) };
        }
        case 'sentinela_status':
          this._sent = this._sent || { ok: true, ativo: false, sensibilidade: 'media', cooldown_s: 45, deteccoes: 0, ultimo_alerta_ts: 0, ultimo_pct: 0, ultimo_erro: '', telegram_pronto: true };
          return Object.assign({}, this._sent);
        case 'sentinela_definir':
          this._sent = this._sent || { ok: true, ativo: false, sensibilidade: 'media', cooldown_s: 45, deteccoes: 0, ultimo_alerta_ts: 0, ultimo_pct: 0, ultimo_erro: '', telegram_pronto: true };
          if (args && args.ativo != null) this._sent.ativo = !!args.ativo;
          if (args && args.sensibilidade) this._sent.sensibilidade = args.sensibilidade;
          return Object.assign({}, this._sent);
        case 'assistente': {
          const m = (args.mensagens || []).slice(-1)[0] || {}; const t = (m.texto || '').toLowerCase();
          if (/deslig/.test(t)) return { texto: 'Certo. Toque em confirmar para desligar o PC.', pendentes: [{ acao: 'desligar', descricao: 'Desligar o PC agora' }] };
          return { texto: 'Modo demonstração: o processador está em ' + r.cpu + '%, a memória em ' + r.ram_pct + '% e a temperatura em ' + r.temp_cpu + ' graus. Está tudo saudável.', pendentes: [] };
        }
        case 'clipboard_ler': return { ok: true, texto: 'https://gerenciador-pc.demo/exemplo' };
        case 'clipboard_colar': return { ok: true };
        case 'agendamento_listar': return { ok: true, rev: this.agendamentosRev, agendamentos: this.agendamentos.slice() };
        case 'agendamento_salvar': {
          const ag = Object.assign({ id: 'ag-demo-' + Date.now(), ativo: true, criado_em: Math.floor(Date.now() / 1000) }, args || {});
          const agora = Math.floor(Date.now() / 1000);
          if (ag.modo !== 'ligar' && !ag.desligar_em && ag.minutos_desligar) ag.desligar_em = agora + (+ag.minutos_desligar) * 60;
          if (ag.modo !== 'desligar' && !ag.ligar_em && ag.minutos_ligar) ag.ligar_em = agora + (+ag.minutos_ligar) * 60;
          this.agendamentos = this.agendamentos.filter(x => x.id !== ag.id).concat([ag]).slice(-10);
          this.agendamentosRev = Date.now();
          this.emit('agendamentos', this.agendamentos);
          return { ok: true, agendamento: ag, agendamentos: this.agendamentos.slice(), rev: this.agendamentosRev };
        }
        case 'agendamento_cancelar': {
          const alvo = (args && (args.id || args.alvo_id)) || 'todos';
          this.agendamentos = alvo === 'todos' ? [] : this.agendamentos.filter(x => x.id !== alvo);
          this.agendamentosRev = Date.now();
          this.emit('agendamentos', this.agendamentos);
          return { ok: true, agendamentos: this.agendamentos.slice(), rev: this.agendamentosRev };
        }
        default: return { ok: true };
      }
    }
    _particoes() { const T = 1e9; return [{ unidade: 'C:\\', sistema: 'NTFS', total: 999 * T, usado: 713 * T, livre: 286 * T, pct: 71.4 }, { unidade: 'D:\\', sistema: 'NTFS', total: 2000 * T, usado: 1780 * T, livre: 220 * T, pct: 89 }]; }
    _tarefa(id) {
      const G = 2 ** 30;
      if (String(id).startsWith('pasta:')) {
        const c = String(id).slice(6);
        return { caminho: c, pai: c.includes('\\Users\\Voce\\') ? 'C:\\Users\\Voce' : null, parcial: false, itens: [['Videos', 182], ['Downloads', 64], ['AppData', 41], ['Documents', 22], ['Pictures', 9.4], ['Desktop', 3.1], ['Music', 1.2]].map(x => ({ nome: x[0], caminho: c + '\\' + x[0], tamanho: x[1] * G, pasta: true })) };
      }
      if (id === 'upd') return { lista: [{ nome: 'Google Chrome', id: 'Google.Chrome', versao: '131.0.6778.86', nova: '131.0.6778.109' }, { nome: 'Discord', id: 'Discord.Discord', versao: '1.0.9172', nova: '1.0.9173' }, { nome: 'VLC media player', id: 'VideoLAN.VLC', versao: '3.0.21', nova: '3.0.22' }] };
      if (id === 'limpar_temp') return { liberado: 2.9 * G, arquivos: 4812 };
      return { ok: true };
    }
    async tarefa(acao, args, aoAndar) { const r = await this.pedir(acao, args); if (r && r.tarefa) { await new Promise(s => setTimeout(s, 900)); return this._tarefa(r.tarefa); } return r; }
    async comandoEsp(acao, extra) {
      if (acao === 'testar_wol') {
        this.espTesteWol = {};
        const t0 = (extra && extra.t0) || Date.now();
        Object.values(this.espNos || {}).forEach((n, idx) => {
          setTimeout(() => {
            const resp = {
              no_id: n.no_id, modelo: n.modelo, prioridade: n.prioridade, papel: n.papel,
              pacotes: 12, duracao_ms: 110 + idx * 45, t0, ts: Math.floor(Date.now() / 1000),
              bateria_nivel: n.bateria_nivel, fonte_energia: n.fonte_energia
            };
            this.espTesteWol[n.no_id] = resp;
            this.emit('teste_wol', resp);
          }, 120 + idx * 110);
        });
        return;
      }
      if (acao === 'agendar_energia' && extra && extra.agendamento) {
        const ag = extra.agendamento;
        this.agendamentos = this.agendamentos.filter(x => x.id !== ag.id).concat([ag]).slice(-10);
        this.agendamentosRev = Date.now();
        this.emit('agendamentos', this.agendamentos);
        return;
      }
      if (acao === 'cancelar_agendamento') {
        const alvo = (extra && (extra.alvo_id || extra.id_agendamento)) || 'todos';
        this.agendamentos = alvo === 'todos' ? [] : this.agendamentos.filter(x => x.id !== alvo);
        this.agendamentosRev = Date.now();
        this.emit('agendamentos', this.agendamentos);
        return;
      }
      if (acao === 'ligar' || acao === 'pulso' || acao === 'wol') {
        this.estado = { estado: 'ligando', ts: Date.now(), nome: 'PC da Sala' };
        setTimeout(() => { this.estado = { estado: 'ligado', ts: Date.now(), nome: 'PC da Sala' }; this.emit('estado', this.estado); }, 4000);
      }
    }
    async conectar() { setTimeout(() => { this.emit('conexao', true); this.emit('estado', this.estado); this.emit('esp', this.esp); this.emit('resumo', this.resumo); }, 50); }
    sair() { }
  }

  window.GPC = { Conexao, Demo, lerPareamento };
})();
