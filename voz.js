/* Voz: reconhecimento (fala -> texto), síntese (texto -> fala) e comandos diretos em português */
(function () {
  'use strict';
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;

  const normalizar = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();

  const Voz = {
    suportaOuvir: !!Rec,
    suportaFalar: 'speechSynthesis' in window,
    ouvindo: false,
    _rec: null,
    _vozEscolhida: null,

    vozes() {
      if (!this.suportaFalar) return [];
      return speechSynthesis.getVoices().filter(v => /^pt/i.test(v.lang));
    },

    escolherVoz(nome) { this._vozEscolhida = nome || null; },

    /* ---- voz nuvem (Google AI Studio TTS via streaming PCM16 ~480ms TTFB + fallback neural nativo) ---- */
    provedor: null,
    provedorStream: null,
    usarProvedorNuvem: true,
    micGanhoDb: 6,
    definirGanhoDb(db) {
      const n = Number(db);
      this.micGanhoDb = isFinite(n) ? Math.max(0, Math.min(18, Math.round(n))) : 6;
    },
    _cache: new Map(),
    _el: null,
    _playCtx: null,
    _streamAbort: null,
    _streamSources: [],
    _seq: 0,
    _fim: null,
    falando: false,
    _filaFala: [],
    _filaAtiva: false,
    _filaEncerrada: false,
    _filaFim: null,
    _sessaoStream: null,
    _sessaoCtx: null,
    _sessaoAtiva: false,

    _dataUrlAudio(b64) {
      const s = String(b64 || '');
      return (s.startsWith('UklGR') ? 'data:audio/wav;base64,' : 'data:audio/mpeg;base64,') + s;
    },

    _garantirPlayCtx() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this._playCtx || this._playCtx.state === 'closed') {
        this._playCtx = new AC();
      }
      if (this._playCtx.state === 'suspended') {
        this._playCtx.resume().catch(() => { });
      }
      return this._playCtx;
    },

    /** iPhone/Safari só tocam som depois de um toque: este toque destrava o tocador + Web Audio para sempre. */
    desbloquear() {
      this._garantirPlayCtx();
      if (this._el) return;
      this._el = new Audio();
      this._el.setAttribute('playsinline', '');
      this._el.src = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//NwwAAAAAAAAAAAAEluZm8AAAAPAAAACAAAA/oAR0dHR0dHR0dHR0dHYmJiYmJiYmJiYmJifHx8fHx8fHx8fHx8fJaWlpaWlpaWlpaWlrGxsbGxsbGxsbGxsbHLy8vLy8vLy8vLy8vl5eXl5eXl5eXl5eXl////////////////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQC1AAAAAAAAAP6yysejgAAAAAAAAAAAAAAAAD/80DEAAAAA0gAAAAATEFNRTMuMTAwVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQsRbAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQMSkAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxKMAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NAxKQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80LEowAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80DEpAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQsSjAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQ==';
      this._el.play().then(() => this._el.pause()).catch(() => { });
    },

    guardarAudio(texto, mp3) {
      if (!texto || !mp3) return;
      this._cache.set(texto, mp3);
      while (this._cache.size > 8) this._cache.delete(this._cache.keys().next().value);
    },

    pararFala() {
      this._seq++;
      this._filaFala = [];
      this._filaAtiva = false;
      this._filaEncerrada = true;
      this._filaFim = null;
      if (this._streamAbort) { try { this._streamAbort.abort(); } catch (_) { } this._streamAbort = null; }
      if (this._streamSources && this._streamSources.length) {
        this._streamSources.forEach(s => { try { s.stop(); } catch (_) { } });
        this._streamSources = [];
      }
      if (this._el) { try { this._el.pause(); } catch (e) { } }
      if (this.suportaFalar) speechSynthesis.cancel();
      this.falando = false;
      const f = this._fim; this._fim = null; f && f();
    },

    /** Streaming real PCM16 24kHz via Web Audio API: áudio Google AI Studio começa a tocar em ~480ms! */
    async _tocarStreamPCM(texto, seq) {
      if (typeof this.provedorStream !== 'function' || typeof ReadableStream === 'undefined') return false;
      const ctx = this._garantirPlayCtx();
      if (!ctx) return false;
      const ctrl = new AbortController();
      this._streamAbort = ctrl;
      try {
        const resp = await this.provedorStream(texto, ctrl.signal);
        if (seq !== this._seq || !resp || !resp.ok || !resp.body) return false;
        const rate = Number(resp.headers && resp.headers.get && resp.headers.get('X-GPC-Audio-Rate')) || 24000;
        const reader = resp.body.getReader();
        let sobra = null;
        let proxTempo = ctx.currentTime + 0.04;
        let tocouAlgo = false;
        let ultimoSrc = null;

        while (true) {
          const { value, done } = await reader.read();
          if (seq !== this._seq) {
            try { reader.cancel(); } catch (_) { }
            return true;
          }
          if (done) break;
          if (!value || !value.length) continue;
          let bytes = value;
          if (sobra !== null) {
            const comb = new Uint8Array(1 + value.length);
            comb[0] = sobra;
            comb.set(value, 1);
            bytes = comb;
            sobra = null;
          }
          if (bytes.length % 2 === 1) {
            sobra = bytes[bytes.length - 1];
            bytes = bytes.subarray(0, bytes.length - 1);
          }
          const numAmostras = bytes.length >> 1;
          if (numAmostras <= 0) continue;
          const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          const audioBuf = ctx.createBuffer(1, numAmostras, rate);
          const ch = audioBuf.getChannelData(0);
          for (let i = 0; i < numAmostras; i++) {
            ch[i] = dv.getInt16(i << 1, true) / 32768;
          }
          const src = ctx.createBufferSource();
          src.buffer = audioBuf;
          src.connect(ctx.destination);
          const agora = ctx.currentTime + 0.015;
          if (proxTempo < agora) proxTempo = agora;
          src.start(proxTempo);
          proxTempo += audioBuf.duration;
          tocouAlgo = true;
          this.falando = true;
          ultimoSrc = src;
          this._streamSources.push(src);
          src.onended = () => {
            this._streamSources = this._streamSources.filter(x => x !== src);
          };
        }

        if (!tocouAlgo) return false;
        const faltaMs = Math.max(0, Math.round((proxTempo - ctx.currentTime) * 1000));
        if (faltaMs > 0) {
          await new Promise(resolve => {
            const t = setTimeout(resolve, faltaMs + 30);
            if (ultimoSrc) {
              const prev = ultimoSrc.onended;
              ultimoSrc.onended = () => { clearTimeout(t); prev && prev(); resolve(); };
            }
          });
        }
        return true;
      } catch (_) {
        return false;
      } finally {
        if (this._streamAbort === ctrl) this._streamAbort = null;
      }
    },

    _escolherMelhorVozPt() {
      const vs = this.vozes();
      return (
        vs.find(x => x.name === this._vozEscolhida) ||
        vs.find(x => /pt-BR/i.test(x.lang) && /Online \(Natural\)|Antonio|Thalita|Francisca/i.test(x.name)) ||
        vs.find(x => /pt-BR/i.test(x.lang) && /Google|Luciana|Natural|Neural/i.test(x.name)) ||
        vs.find(x => /pt-BR/i.test(x.lang)) ||
        vs[0]
      );
    },

    /** Fala imediata (<50ms) na voz neural nativa do navegador; só consulta nuvem se vozPremium estiver ativa. */
    falar(texto, aoTerminar) {
      if (!texto) { aoTerminar && aoTerminar(); return; }
      this.pararFala();
      const seq = ++this._seq;
      this._fim = aoTerminar || null;
      const terminar = () => { if (seq !== this._seq) return; this.falando = false; const f = this._fim; this._fim = null; f && f(); };
      const navegador = () => { if (seq === this._seq) this.falarNavegador(texto, terminar, true); };
      const tocar = mp3 => {
        if (seq !== this._seq) return;
        if (!this._el) { this._el = new Audio(); this._el.setAttribute('playsinline', ''); }
        const el = this._el;
        el.onended = terminar;
        el.onerror = navegador;
        el.src = this._dataUrlAudio(mp3);
        this.falando = true;
        el.play().catch(navegador);
      };
      const pronto = this._cache.get(texto);
      if (pronto) return tocar(pronto);
      const querNuvem = typeof this.usarProvedorNuvem === 'function' ? !!this.usarProvedorNuvem() : !!this.usarProvedorNuvem;
      if (querNuvem && typeof this.provedorStream === 'function') {
        const limpo = String(texto).replace(/[*_#`>~]/g, '').replace(/https?:\/\/\S+/g, 'o link').trim();
        if (limpo) {
          this._tocarStreamPCM(limpo, seq).then(ok => {
            if (seq !== this._seq) return;
            if (ok) return terminar();
            // Se streaming PCM indisponível (ex.: remoto estático), usa provedor JSON/MP3 com fallback nativo
            if (this.provedor) {
              let caiu = false;
              const tmr = this.suportaFalar ? setTimeout(() => { caiu = true; navegador(); }, 8500) : null;
              Promise.resolve().then(() => this.provedor(limpo)).then(mp3 => {
                if (tmr) clearTimeout(tmr);
                if (caiu || seq !== this._seq) return;
                if (mp3) { this.guardarAudio(texto, mp3); tocar(mp3); }
                else navegador();
              }).catch(() => { if (tmr) clearTimeout(tmr); if (!caiu) navegador(); });
            } else {
              navegador();
            }
          });
          return;
        }
      }
      if (this.provedor && (querNuvem || !this.suportaFalar)) {
        // Em modo remoto (sem HTTP stream), quebra textos longos em frases com prefetch paralelo para falar a 1ª frase 2x mais rápido
        const frases = String(texto).replace(/[*_#`>~]/g, '').match(/[^.!?\n]+[.!?\n]*/g);
        if (frases && frases.length > 1) {
          this.iniciarFilaFala(aoTerminar);
          frases.forEach(fr => this.enfileirarFala(fr));
          this.finalizarFilaFala();
          return;
        }
        let caiu = false;
        const tmr = this.suportaFalar ? setTimeout(() => { caiu = true; navegador(); }, 8500) : null;
        Promise.resolve()
          .then(() => this.provedor(texto))
          .then(mp3 => {
            if (tmr) clearTimeout(tmr);
            if (caiu || seq !== this._seq) return;
            if (mp3) { this.guardarAudio(texto, mp3); tocar(mp3); }
            else navegador();
          })
          .catch(() => {
            if (tmr) clearTimeout(tmr);
            if (!caiu) navegador();
          });
        return;
      }
      navegador();
    },

    /** Fila de fala em streaming com PCM16 (~480ms) ou prefetch paralelo: começa a falar a 1ª frase enquanto o resto ainda chega! */
    iniciarFilaFala(aoTerminar) {
      this.pararFala();
      this._seq++;
      this._filaFala = [];
      this._filaAtiva = false;
      this._filaEncerrada = false;
      this._filaFim = aoTerminar || null;
    },

    enfileirarFala(trecho) {
      const querNuvem = typeof this.usarProvedorNuvem === 'function' ? !!this.usarProvedorNuvem() : !!this.usarProvedorNuvem;
      const usarStream = !!(querNuvem && typeof this.provedorStream === 'function');
      const usarNuvem = !!(this.provedor && (querNuvem || !this.suportaFalar));
      if (!usarStream && !usarNuvem && !this.suportaFalar) return;
      const limpo = String(trecho || '').replace(/[*_#`>~]/g, '').replace(/https?:\/\/\S+/g, 'o link').trim();
      if (!limpo) return;
      let promAudio = null;
      const usarStreamNeste = usarStream && !this._filaAtiva && !this._filaFala.length && !this._cache.get(limpo);
      if (usarNuvem && !usarStreamNeste) {
        const emCache = this._cache.get(limpo);
        promAudio = emCache
          ? Promise.resolve(emCache)
          : Promise.resolve().then(() => this.provedor(limpo)).then(mp3 => {
              if (mp3) this.guardarAudio(limpo, mp3);
              return mp3 || null;
            }).catch(() => null);
      }
      this._filaFala.push({ texto: limpo, promAudio, usarStream: usarStreamNeste });
      if (!this._filaAtiva) this._drenarFilaFala(this._seq);
    },

    finalizarFilaFala() {
      this._filaEncerrada = true;
      if (!this._filaAtiva && !this._filaFala.length) {
        const f = this._filaFim; this._filaFim = null;
        this.falando = false;
        f && f();
      }
    },

    _drenarFilaFala(seq) {
      if (seq !== this._seq) return;
      if (!this._filaFala.length) {
        this._filaAtiva = false;
        if (this._filaEncerrada) {
          this.falando = false;
          const f = this._filaFim; this._filaFim = null; f && f();
        }
        return;
      }
      this._filaAtiva = true;
      this.falando = true;
      const item = this._filaFala.shift();
      const frase = typeof item === 'string' ? item : item.texto;
      const promAudio = typeof item === 'string' ? null : item.promAudio;
      const usarStreamItem = !!(typeof item === 'object' && item && item.usarStream);

      const falarNativo = () => {
        if (seq !== this._seq) return;
        if (!this.suportaFalar) { this._drenarFilaFala(seq); return; }
        const u = new SpeechSynthesisUtterance(frase);
        u.lang = 'pt-BR';
        const v = this._escolherMelhorVozPt();
        if (v) u.voice = v;
        u.rate = 1.10;
        u.onend = () => this._drenarFilaFala(seq);
        u.onerror = () => this._drenarFilaFala(seq);
        speechSynthesis.speak(u);
      };

      if (usarStreamItem) {
        this._tocarStreamPCM(frase, seq).then(ok => {
          if (seq !== this._seq) return;
          if (ok) return this._drenarFilaFala(seq);
          if (this.provedor) {
            Promise.resolve().then(() => this.provedor(frase)).then(mp3 => {
              if (seq !== this._seq) return;
              if (!mp3) return falarNativo();
              if (!this._el) { this._el = new Audio(); this._el.setAttribute('playsinline', ''); }
              const el = this._el;
              el.onended = () => this._drenarFilaFala(seq);
              el.onerror = () => falarNativo();
              el.src = this._dataUrlAudio(mp3);
              el.play().catch(falarNativo);
            }).catch(falarNativo);
          } else {
            falarNativo();
          }
        });
        return;
      }

      if (promAudio) {
        let jaFoi = false;
        const tmr = setTimeout(() => {
          if (jaFoi || seq !== this._seq) return;
          jaFoi = true;
          falarNativo();
        }, 8500);
        promAudio.then(mp3 => {
          clearTimeout(tmr);
          if (jaFoi || seq !== this._seq) return;
          jaFoi = true;
          if (!mp3) return falarNativo();
          if (!this._el) { this._el = new Audio(); this._el.setAttribute('playsinline', ''); }
          const el = this._el;
          el.onended = () => this._drenarFilaFala(seq);
          el.onerror = () => falarNativo();
          el.src = this._dataUrlAudio(mp3);
          this.falando = true;
          el.play().catch(falarNativo);
        }).catch(() => {
          clearTimeout(tmr);
          if (!jaFoi && seq === this._seq) { jaFoi = true; falarNativo(); }
        });
        return;
      }

      falarNativo();
    },

    /** Voz do próprio aparelho (neural nativa, <50ms, gratuita). */
    falarNavegador(texto, aoTerminar, interno) {
      if (!this.suportaFalar || !texto) { aoTerminar && aoTerminar(); return; }
      if (!interno) this.pararFala();
      speechSynthesis.cancel();
      const limpo = String(texto).replace(/[*_#`>]/g, '').replace(/https?:\/\/\S+/g, 'o link').slice(0, 900);
      const u = new SpeechSynthesisUtterance(limpo);
      u.lang = 'pt-BR';
      const v = this._escolherMelhorVozPt();
      if (v) u.voice = v;
      u.rate = 1.10;
      this.falando = true;
      u.onend = () => { this.falando = false; aoTerminar && aoTerminar(); };
      u.onerror = () => { this.falando = false; aoTerminar && aoTerminar(); };
      speechSynthesis.speak(u);
    },

    /** Mantém o stream do microfone aquecido durante a conversa contínua (economiza ~300ms/turno e não corta a 1ª sílaba). */
    async iniciarSessaoMic() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
      this._sessaoAtiva = true;
      if (this._sessaoStream && this._sessaoStream.getAudioTracks().some(t => t.readyState === 'live')) {
        this.definirMicMudo(false);
        return true;
      }
      try {
        this._sessaoStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
        return true;
      } catch (_) {
        this._sessaoAtiva = false;
        this._sessaoStream = null;
        return false;
      }
    },

    definirMicMudo(mudo) {
      try {
        if (this._sessaoStream) this._sessaoStream.getAudioTracks().forEach(t => { t.enabled = !mudo; });
      } catch (_) { }
    },

    encerrarSessaoMic() {
      this._sessaoAtiva = false;
      try { if (this._sessaoStream) this._sessaoStream.getTracks().forEach(t => t.stop()); } catch (_) { }
      try { if (this._sessaoCtx) this._sessaoCtx.close(); } catch (_) { }
      this._sessaoStream = null;
      this._sessaoCtx = null;
    },

    _deveUsarGravadorDireto() {
      const temMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined');
      if (!temMedia) return false;
      // Quando o PC está conectado (não-demo), usa SEMPRE captura de áudio direta -> Gemini 3.1 Flash Lite (100% precisão PT-BR em vez de SpeechRecognition trocando palavras!)
      const pcOnline = !!(window.cx && !window.cx.demo && window.cx.online);
      if (pcOnline) return true;
      if (!Rec || this._prefGravador) return true;
      const ehEdge = /Edg\//i.test(navigator.userAgent || '');
      return ehEdge;
    },

    parar() {
      try { this._rec && this._rec.abort(); } catch (e) { }
      this.pararFala();
      this.ouvindo = false;
      this._cancelado = true;
      try { if (this._mediaRec && this._mediaRec.state === 'recording') this._mediaRec.stop(); } catch (_) { }
      try { if (this._streamAtivo && this._streamAtivo !== this._sessaoStream) this._streamAtivo.getTracks().forEach(t => t.stop()); } catch (_) { }
      try { if (this._vadTimer) clearInterval(this._vadTimer); } catch (_) { }
      try { if (this._vadCtx) this._vadCtx.close(); } catch (_) { }
      this._mediaRec = null;
      this._streamAtivo = null;
      this._vadTimer = null;
      this._vadCtx = null;
      this.encerrarSessaoMic();
      if (window.GPCNexus && window.GPCNexus.definirNivelAudio) window.GPCNexus.definirNivelAudio(0, 'mic');
    },

    /** Ouve uma frase. Tenta Web Speech API nativa (microfone exclusivo) e cai automaticamente para gravação VAD + Gemini Flash Lite. */
    ouvir(aoParcial, aoStatus) {
      this.pararFala();
      this._cancelado = false;
      const statusCb = typeof aoStatus === 'function' ? aoStatus : null;
      return new Promise(async (resolve, reject) => {
        let terminou = false;
        let timerSilencio = null;
        const limparTimer = () => { if (timerSilencio) { clearTimeout(timerSilencio); timerSilencio = null; } };
        const encerrarComSucesso = (txt) => {
          if (terminou) return;
          terminou = true;
          limparTimer();
          this.ouvindo = false;
          resolve((txt || '').trim());
        };
        const encerrarComFalha = async (err, lembrarGravador) => {
          if (terminou) return;
          terminou = true;
          limparTimer();
          this.ouvindo = false;
          if (lembrarGravador) this._prefGravador = true;
          if (this._cancelado) return resolve('');
          // Fallback automático para gravação de áudio com detecção de voz (VAD) + Gemini Flash Lite
          if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined') {
            try {
              const txtGravado = await this.gravarETranscrever(aoParcial, statusCb);
              return resolve(txtGravado);
            } catch (eg) {
              return reject(eg || err);
            }
          }
          reject(err);
        };

        if (!Rec || this._prefGravador || this._deveUsarGravadorDireto()) {
          return encerrarComFalha(new Error('Usando gravador VAD direto'), false);
        }

        let final = '';
        let ultimoParcial = '';
        try {
          const r = new Rec();
          this._rec = r;
          r.lang = 'pt-BR';
          r.interimResults = true;
          r.continuous = false;
          r.maxAlternatives = 1;

          r.onresult = ev => {
            let parcial = '';
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              if (ev.results[i].isFinal) final += ev.results[i][0].transcript;
              else parcial += ev.results[i][0].transcript;
            }
            const atual = (final + ' ' + parcial).trim();
            if (atual) {
              ultimoParcial = atual;
              limparTimer();
              aoParcial && aoParcial(atual);
              // Encerramento adaptativo: evita esperar 1,5-2,5s extras do endpointing do Chrome após fim da frase
              const esperaFim = atual.length > 60 ? 1050 : 720;
              timerSilencio = setTimeout(() => {
                if (!terminou && ultimoParcial) {
                  try { r.stop(); } catch (_) { encerrarComSucesso(ultimoParcial); }
                }
              }, esperaFim);
            }
          };

          r.onerror = ev => {
            if (this._cancelado) return encerrarComSucesso('');
            if (ev.error === 'not-allowed') {
              limparTimer();
              terminou = true;
              this.ouvindo = false;
              return reject(new Error('Permita o uso do microfone no navegador para falar com o NEXUS.'));
            }
            const travouMotor = ['network', 'service-not-allowed', 'audio-capture'].includes(ev.error);
            encerrarComFalha(new Error('Erro no microfone: ' + ev.error), travouMotor);
          };

          r.onend = () => {
            const capturado = (final || ultimoParcial).trim();
            if (capturado) {
              encerrarComSucesso(capturado);
            } else {
              encerrarComFalha(new Error('Nenhum texto detectado'), true);
            }
          };

          this.ouvindo = true;
          r.start();

          // Timeout enxuto de 2.2s se Web Speech não iniciar (evita 4.5s mortos no Edge/WebView!)
          timerSilencio = setTimeout(() => {
            if (!(final || ultimoParcial).trim()) {
              try { r.abort(); } catch (_) {}
              encerrarComFalha(new Error('Tempo esgotado'), true);
            }
          }, 2200);

        } catch (e) {
          encerrarComFalha(e, true);
        }
      });
    },

    /** Modo Conversa Ultra-Fluida: retorna { tipo: 'texto', texto } se Web Speech captou na hora, ou { tipo: 'audio', b64, formato } para envio 1-hop ao Gemini! */
    ouvirOuAudio(aoParcial, aoStatus) {
      this.pararFala();
      this._cancelado = false;
      const statusCb = typeof aoStatus === 'function' ? aoStatus : null;
      return new Promise(async (resolve, reject) => {
        let terminou = false;
        let timerSilencio = null;
        const limparTimer = () => { if (timerSilencio) { clearTimeout(timerSilencio); timerSilencio = null; } };
        const usarAudioDireto = async (lembrar) => {
          if (terminou) return;
          terminou = true;
          limparTimer();
          this.ouvindo = false;
          if (lembrar) this._prefGravador = true;
          if (this._cancelado) return resolve({ tipo: 'vazio' });
          try {
            const cap = await this.capturarAudioVAD(statusCb);
            if (!cap || !cap.b64) return resolve({ tipo: 'vazio' });
            resolve({ tipo: 'audio', b64: cap.b64, formato: cap.formato });
          } catch (e) {
            reject(e);
          }
        };

        if (!Rec || this._prefGravador || this._deveUsarGravadorDireto()) {
          return usarAudioDireto(false);
        }

        let final = '';
        let ultimoParcial = '';
        try {
          const r = new Rec();
          this._rec = r;
          r.lang = 'pt-BR';
          r.interimResults = true;
          r.continuous = false;
          r.maxAlternatives = 1;
          r.onresult = ev => {
            let parcial = '';
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              if (ev.results[i].isFinal) final += ev.results[i][0].transcript;
              else parcial += ev.results[i][0].transcript;
            }
            const atual = (final + ' ' + parcial).trim();
            if (atual) {
              ultimoParcial = atual;
              limparTimer();
              aoParcial && aoParcial(atual);
              // Encerramento adaptativo: fecha rápido em comandos curtos e dá folga para raciocínios longos
              const esperaFim = atual.length > 60 ? 1050 : 720;
              timerSilencio = setTimeout(() => {
                if (!terminou && ultimoParcial) {
                  try { r.stop(); } catch (_) {
                    terminou = true; this.ouvindo = false;
                    resolve({ tipo: 'texto', texto: ultimoParcial });
                  }
                }
              }, esperaFim);
            }
          };
          r.onerror = ev => {
            if (this._cancelado) { terminou = true; limparTimer(); this.ouvindo = false; return resolve({ tipo: 'vazio' }); }
            if (ev.error === 'not-allowed') {
              limparTimer(); terminou = true; this.ouvindo = false;
              return reject(new Error('Permita o uso do microfone no navegador para falar com o NEXUS.'));
            }
            usarAudioDireto(true);
          };
          r.onend = () => {
            if (terminou) return;
            const capTxt = (final || ultimoParcial).trim();
            if (capTxt) {
              terminou = true; limparTimer(); this.ouvindo = false;
              return resolve({ tipo: 'texto', texto: capTxt });
            }
            usarAudioDireto(true);
          };
          this.ouvindo = true;
          r.start();
          timerSilencio = setTimeout(() => {
            if (!(final || ultimoParcial).trim()) {
              try { r.abort(); } catch (_) {}
              usarAudioDireto(true);
            }
          }, 1200);
        } catch (_) {
          usarAudioDireto(true);
        }
      });
    },

    /** Captura áudio com VAD turbo (para 480ms após fim da frase, reusa stream aquecido e anima a Esfera Neural). */
    async capturarAudioVAD(aoStatus) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Microfone não suportado neste navegador.');
      }
      if (this._cancelado) return null;
      aoStatus && aoStatus('Ouvindo você…');
      let stream = null;
      let reutilizado = false;
      if (this._sessaoAtiva && this._sessaoStream && this._sessaoStream.getAudioTracks().some(t => t.readyState === 'live')) {
        stream = this._sessaoStream;
        reutilizado = true;
        this.definirMicMudo(false);
      } else {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      }
      this._streamAtivo = stream;
      return new Promise((resolve, reject) => {
        let formato = 'webm';
        let mimeType = 'audio/webm;codecs=opus';
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
          formato = 'webm';
          mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/mp4')) {
          formato = 'mp4';
          mimeType = 'audio/mp4';
        } else if (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) {
          formato = 'ogg';
          mimeType = 'audio/ogg;codecs=opus';
        } else {
          formato = 'webm';
          mimeType = '';
        }

        const pedacos = [];
        let falouAlgo = false;
        let inicioMs = Date.now();
        let inicioFalaMs = 0;
        let ultimoSomMs = Date.now();
        let actx = null;
        let actxReutilizado = false;
        let nosAudio = [];
        let streamGravacao = stream;
        let an = null;

        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) {
            if (reutilizado && this._sessaoCtx && this._sessaoCtx.state !== 'closed') {
              actx = this._sessaoCtx;
              actxReutilizado = true;
              if (actx.state === 'suspended') actx.resume().catch(() => { });
            } else {
              actx = new AC();
              if (reutilizado) { this._sessaoCtx = actx; actxReutilizado = true; }
            }
            this._vadCtx = actxReutilizado ? null : actx;
            const srcNode = actx.createMediaStreamSource(stream);
            nosAudio.push(srcNode);

            // Cadeia vocal de estúdio: Passa-alta 85Hz -> Ganho digital (+dB) -> Compressor anti-clipping -> Analyser + MediaRecorder
            let cauda = srcNode;
            if (typeof actx.createBiquadFilter === 'function') {
              const hp = actx.createBiquadFilter();
              hp.type = 'highpass';
              hp.frequency.value = 85;
              cauda.connect(hp);
              cauda = hp;
              nosAudio.push(hp);
            }
            if (typeof actx.createGain === 'function') {
              const g = actx.createGain();
              const db = Math.max(0, Math.min(18, Number(this.micGanhoDb) || 0));
              g.gain.value = Math.pow(10, db / 20);
              cauda.connect(g);
              cauda = g;
              nosAudio.push(g);
            }
            if (typeof actx.createDynamicsCompressor === 'function') {
              const comp = actx.createDynamicsCompressor();
              comp.threshold.value = -18;
              comp.knee.value = 12;
              comp.ratio.value = 4;
              comp.attack.value = 0.005;
              comp.release.value = 0.12;
              cauda.connect(comp);
              cauda = comp;
              nosAudio.push(comp);
            }
            an = actx.createAnalyser();
            an.fftSize = 256;
            cauda.connect(an);
            nosAudio.push(an);

            if (typeof actx.createMediaStreamDestination === 'function') {
              const dest = actx.createMediaStreamDestination();
              cauda.connect(dest);
              nosAudio.push(dest);
              if (dest.stream && dest.stream.getAudioTracks().length) {
                streamGravacao = dest.stream;
              }
            }
          }
        } catch (_) { }

        let mediaRecorder;
        try {
          mediaRecorder = new MediaRecorder(streamGravacao, mimeType ? { mimeType } : undefined);
        } catch (_) {
          mediaRecorder = new MediaRecorder(streamGravacao);
        }
        this._mediaRec = mediaRecorder;

        if (an) {
          const buf = new Uint8Array(an.fftSize);
          let pisoRuido = 0;
          let amostrasPiso = 0;
          this._vadTimer = setInterval(() => {
            if (mediaRecorder.state !== 'recording') return;
            an.getByteTimeDomainData(buf);
            let s = 0;
            for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; s += v * v; }
            const rms = Math.sqrt(s / buf.length);
            const agora = Date.now();
            const decorrido = agora - inicioMs;

            // Calibração rápida do piso de ruído nos primeiros 200ms para trabalhar com ganho alto em dB sem travar
            if (amostrasPiso < 4 && decorrido < 220) {
              pisoRuido = amostrasPiso === 0 ? rms : (pisoRuido * 0.6 + rms * 0.4);
              amostrasPiso++;
            }
            const limiar = Math.max(0.012, Math.min(0.18, pisoRuido * 1.72));
            const ehVoz = rms > limiar;
            if (!ehVoz && !falouAlgo) {
              pisoRuido = pisoRuido * 0.88 + rms * 0.12;
            }
            if (window.GPCNexus && window.GPCNexus.definirNivelAudio) {
              const normViz = Math.max(0, (rms - pisoRuido * 0.85) * 6.2);
              window.GPCNexus.definirNivelAudio(Math.min(1, normViz), 'mic');
            }
            if (ehVoz) {
              if (!falouAlgo) {
                inicioFalaMs = agora;
                aoStatus && aoStatus('Captando fala…');
              }
              falouAlgo = true;
              ultimoSomMs = agora;
            }
            const silencio = agora - ultimoSomMs;
            const tempoFalado = inicioFalaMs ? (ultimoSomMs - inicioFalaMs) : 0;
            // VAD adaptativo com ganho em dB: 620ms em comandos curtos (<2,2s); 900ms em raciocínios longos (até 16s)!
            const silAlvo = tempoFalado >= 2200 ? 900 : 620;
            if ((falouAlgo && decorrido >= 600 && silencio >= silAlvo) || (!falouAlgo && decorrido >= 4500) || decorrido >= 16000) {
              if (mediaRecorder.state === 'recording') mediaRecorder.stop();
            }
          }, 50);
        }

        const limparRec = () => {
          try { if (this._vadTimer) clearInterval(this._vadTimer); } catch (_) { }
          nosAudio.forEach(n => { try { n && typeof n.disconnect === 'function' && n.disconnect(); } catch (_) { } });
          nosAudio = [];
          if (!actxReutilizado) {
            try { if (actx) actx.close(); } catch (_) { }
          }
          if (!reutilizado) {
            try { stream.getTracks().forEach(t => t.stop()); } catch (_) { }
          }
          this._vadTimer = null;
          this._vadCtx = null;
          this._streamAtivo = null;
          this._mediaRec = null;
          if (window.GPCNexus && window.GPCNexus.definirNivelAudio) window.GPCNexus.definirNivelAudio(0, 'mic');
        };

        mediaRecorder.ondataavailable = ev => {
          if (ev.data && ev.data.size > 0) pedacos.push(ev.data);
        };

        mediaRecorder.onstop = () => {
          limparRec();
          if (this._cancelado || !pedacos.length) return resolve(null);
          if (actx && !falouAlgo) return resolve(null);
          const blob = new Blob(pedacos, { type: mimeType || 'audio/webm' });
          if (blob.size < 400) return resolve(null);
          const reader = new FileReader();
          reader.readAsDataURL(blob);
          reader.onloadend = () => {
            const b64 = String(reader.result || '').split(',')[1] || '';
            resolve(b64 ? { b64, formato } : null);
          };
          reader.onerror = () => resolve(null);
        };

        mediaRecorder.start(100);
        setTimeout(() => {
          if (mediaRecorder.state === 'recording') mediaRecorder.stop();
        }, 16300);
      });
    },

    /** Grava áudio com VAD e transcreve no Gemini Flash Lite (para o botão Ditar texto) */
    async gravarETranscrever(aoParcial, aoStatus) {
      const cap = await this.capturarAudioVAD(aoStatus);
      if (!cap || !cap.b64) return '';
      aoStatus && aoStatus('Transcrevendo…');
      if (!window.cx || typeof window.cx.pedir !== 'function') return '';
      const r = await window.cx.pedir('voz_transcrever', { audio: cap.b64, formato: cap.formato }, { tempo: 18000 });
      if (r && r.texto) {
        aoParcial && aoParcial(r.texto);
        return r.texto.trim();
      }
      if (r && r.erro) throw new Error(r.erro);
      return '';
    },

    /** Entende comandos diretos sem precisar da IA. */
    interpretar(frase) {
      const t = normalizar(frase);
      if (!t) return null;
      const alvo = '(a |o )?(maquina|pc|computador|micro)';
      if (new RegExp('\\b(ligar|liga|ligue|acordar|acorda|acorde|despertar)\\b.*\\b' + alvo).test(t) || /^(ligar|liga)$/.test(t)) return { tipo: 'ligar' };
      if (/\b(desligar|desliga|desligue)\b/.test(t)) {
        const m = t.match(/\b(\d+)\s*(minuto|min|hora)/);
        if (m) return { tipo: 'energia', modo: 'agendar', minutos: m[2].startsWith('hora') ? +m[1] * 60 : +m[1] };
        return { tipo: 'energia', modo: 'desligar' };
      }
      if (/\b(reiniciar|reinicia|reinicie|reboot)\b/.test(t)) return { tipo: 'energia', modo: 'reiniciar' };
      if (/\b(hibernar|hiberna|hiberne)\b/.test(t)) return { tipo: 'energia', modo: 'hibernar' };
      if (/\b(suspender|suspende|suspenda|dormir|repouso)\b/.test(t)) return { tipo: 'energia', modo: 'suspender' };
      if (/\b(desbloquear|desbloqueia|desbloqueie|digitar senha|digite a senha)\b/.test(t)) return { tipo: 'energia', modo: 'desbloquear' };
      if (/\b(bloquear|bloqueia|bloqueie|travar a tela)\b/.test(t)) return { tipo: 'energia', modo: 'bloquear' };
      if (/\bcancelar (o )?(desligamento|timer)\b/.test(t)) return { tipo: 'energia', modo: 'cancelar' };
      const volNum = t.match(/\b(?:volume|som)\s+(?:em|no|para|a)?\s*(\d{1,3})\b|\b(?:coloca|poe|deixa|ajusta|define|bota)\s+(?:o\s+)?(?:volume|som)\s+(?:em|no|para|a)?\s*(\d{1,3})\b/);
      if (volNum) return { tipo: 'volume', nivel: Math.max(0, Math.min(100, +(volNum[1] || volNum[2]))) };
      const brilhoNum = t.match(/\bbrilho\s+(?:em|no|para|a)?\s*(\d{1,3})\b|\b(?:coloca|poe|deixa|ajusta|define|bota)\s+(?:o\s+)?brilho\s+(?:em|no|para|a)?\s*(\d{1,3})\b/);
      if (brilhoNum) return { tipo: 'brilho', nivel: Math.max(5, Math.min(100, +(brilhoNum[1] || brilhoNum[2]))) };
      if (/\b(aumentar|aumenta|aumente|subir|sobe)\b.*\bvolume\b|\bvolume (mais|alto)\b/.test(t)) return { tipo: 'midia', tecla: 'vol_mais' };
      if (/\b(diminuir|diminui|diminua|baixar|abaixa|abaixar)\b.*\bvolume\b|\bvolume (menos|baixo)\b/.test(t)) return { tipo: 'midia', tecla: 'vol_menos' };
      if (/\b(mudo|silenciar|tirar o som|sem som)\b/.test(t)) return { tipo: 'midia', tecla: 'mudo' };
      if (/^(pausar|pausa|tocar|toca|continuar|play)\b/.test(t)) return { tipo: 'midia', tecla: 'play' };
      if (/\b(proxima|pular)( musica| faixa)?\b/.test(t)) return { tipo: 'midia', tecla: 'proxima' };
      if (/\b(anterior|voltar musica|musica anterior)\b/.test(t)) return { tipo: 'midia', tecla: 'anterior' };
      if (/\b(otimizar|liberar)\s+(a\s+)?(memoria|ram|pc)\b|\botimizar agora\b/.test(t)) return { tipo: 'otimizar' };
      if (/\b(mostrar|exibir)\s+(a\s+)?area de trabalho\b|\bminimizar tudo\b/.test(t)) return { tipo: 'desktop' };
      const pesq = t.match(/^(?:pesquisar|pesquisa|pesquise|buscar|busca|procurar)\s+(?:no\s+google\s+|na\s+internet\s+)?(.+)$/);
      if (pesq && pesq[1]) return { tipo: 'pesquisar', termo: pesq[1].trim() };
      const fechar = t.match(/^(?:fechar|fecha|feche|encerrar|encerra)\s+(?:o\s+|a\s+)?(.+)$/);
      if (fechar && fechar[1]) return { tipo: 'fechar', alvo: fechar[1].trim() };
      if (/\b(como (esta|ta) (o |a )?(pc|maquina|computador)|status|saude do (pc|computador))\b/.test(t)) return { tipo: 'status' };
      // Agendamento direto por voz sem IA: "daqui a 30 min abra o app X" ou "abra em 10 minutos o X"
      const agendarApp = t.match(/(?:daqui a|em|apos)\s+(\d+)\s*(minutos?|mins?|horas?)\s*(?:abra|abrir|iniciar?|execute?)\s+(?:o |a )?(?:aplicativo |app |programa )?(.+)/) ||
                         t.match(/(?:abra|abrir|iniciar?|execute?)\s+(?:o |a )?(?:aplicativo |app |programa )?(.+?)\s+(?:daqui a|em|apos)\s+(\d+)\s*(minutos?|mins?|horas?)/);
      if (agendarApp) {
        let mins = 0, nomeApp = '';
        if (/^\d+$/.test(agendarApp[1])) {
          mins = agendarApp[2].startsWith('hora') ? +agendarApp[1] * 60 : +agendarApp[1];
          nomeApp = agendarApp[3];
        } else {
          nomeApp = agendarApp[1];
          mins = agendarApp[3].startsWith('hora') ? +agendarApp[2] * 60 : +agendarApp[2];
        }
        nomeApp = nomeApp.replace(/\b(na minha area de trabalho|no desktop|na area de trabalho)\b/g, '').trim();
        return { tipo: 'agendar_app', nome: nomeApp, minutos: mins };
      }
      const abrir = t.match(/^(abrir|abre|abra|iniciar|inicia|executar)\s+(o |a )?(.+)$/);
      if (abrir && !/\b(site|pagina|www|ponto com)\b/.test(abrir[3])) return { tipo: 'abrir', nome: abrir[3] };
      return null;
    },

    confirmou(frase) {
      const t = normalizar(frase);
      if (/\b(sim|confirmo|confirma|pode|claro|isso|ok|positivo|manda)\b/.test(t)) return true;
      if (/\b(nao|cancela|cancelar|negativo|para)\b/.test(t)) return false;
      return null;
    },

    normalizar
  };

  if (Voz.suportaFalar) speechSynthesis.onvoiceschanged = () => { };
  window.Voz = Voz;
})();
