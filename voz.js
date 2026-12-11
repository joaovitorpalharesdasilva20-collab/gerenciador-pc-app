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

    /* ---- voz premium (ElevenLabs pelo PC). provedor(texto) -> Promise<mp3 base64 | null> */
    provedor: null,
    _cache: new Map(),
    _el: null,
    _seq: 0,
    _fim: null,
    falando: false,

    /** iPhone/Safari só tocam som depois de um toque: este toque destrava o tocador para sempre. */
    desbloquear() {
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
      if (this._el) { try { this._el.pause(); } catch (e) { } }
      if (this.suportaFalar) speechSynthesis.cancel();
      this.falando = false;
      const f = this._fim; this._fim = null; f && f();
    },

    /** Fala com a voz premium quando houver; senão, com a voz do aparelho. */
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
        el.src = 'data:audio/mpeg;base64,' + mp3;
        this.falando = true;
        el.play().catch(navegador);
      };
      const pronto = this._cache.get(texto);
      if (pronto) return tocar(pronto);
      if (this.provedor) {
        Promise.resolve().then(() => this.provedor(texto)).then(mp3 => mp3 ? tocar(mp3) : navegador()).catch(navegador);
        return;
      }
      navegador();
    },

    /** Voz do próprio aparelho (gratuita). */
    falarNavegador(texto, aoTerminar, interno) {
      if (!this.suportaFalar || !texto) { aoTerminar && aoTerminar(); return; }
      if (!interno) this.pararFala();
      speechSynthesis.cancel();
      const limpo = String(texto).replace(/[*_#`>]/g, '').replace(/https?:\/\/\S+/g, 'o link').slice(0, 900);
      const u = new SpeechSynthesisUtterance(limpo);
      u.lang = 'pt-BR';
      const vs = this.vozes();
      const v = vs.find(x => x.name === this._vozEscolhida) || vs.find(x => /pt-BR/i.test(x.lang) && /Google|Luciana|Francisca|Thalita|Natural/i.test(x.name)) || vs.find(x => /pt-BR/i.test(x.lang)) || vs[0];
      if (v) u.voice = v;
      u.rate = 1.05;
      this.falando = true;
      u.onend = () => { this.falando = false; aoTerminar && aoTerminar(); };
      u.onerror = () => { this.falando = false; aoTerminar && aoTerminar(); };
      speechSynthesis.speak(u);
    },

    parar() {
      try { this._rec && this._rec.abort(); } catch (e) { }
      this.pararFala();
      this.ouvindo = false;
      this._cancelado = true;
      try { if (this._mediaRec && this._mediaRec.state === 'recording') this._mediaRec.stop(); } catch (_) { }
      try { if (this._streamAtivo) this._streamAtivo.getTracks().forEach(t => t.stop()); } catch (_) { }
      try { if (this._vadTimer) clearInterval(this._vadTimer); } catch (_) { }
      try { if (this._vadCtx) this._vadCtx.close(); } catch (_) { }
      this._mediaRec = null;
      this._streamAtivo = null;
      this._vadTimer = null;
      this._vadCtx = null;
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

        if (!Rec || this._prefGravador) {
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

        if (!Rec || this._prefGravador) {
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
          }, 2000);
        } catch (_) {
          usarAudioDireto(true);
        }
      });
    },

    /** Captura áudio com VAD ultra-responsivo (para 700ms após fim da frase) e anima a Esfera Neural em tempo real. */
    async capturarAudioVAD(aoStatus) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Microfone não suportado neste navegador.');
      }
      if (this._cancelado) return null;
      aoStatus && aoStatus('Ouvindo você…');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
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
        let mediaRecorder;
        try {
          mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        } catch (_) {
          mediaRecorder = new MediaRecorder(stream);
        }
        this._mediaRec = mediaRecorder;

        let falouAlgo = false;
        let inicioMs = Date.now();
        let ultimoSomMs = Date.now();
        let actx = null;
        try {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) {
            actx = new AC();
            this._vadCtx = actx;
            const src = actx.createMediaStreamSource(stream);
            const an = actx.createAnalyser();
            an.fftSize = 256;
            src.connect(an);
            const buf = new Uint8Array(an.fftSize);
            this._vadTimer = setInterval(() => {
              if (mediaRecorder.state !== 'recording') return;
              an.getByteTimeDomainData(buf);
              let s = 0;
              for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; s += v * v; }
              const rms = Math.sqrt(s / buf.length);
              if (window.GPCNexus && window.GPCNexus.definirNivelAudio) {
                window.GPCNexus.definirNivelAudio(Math.min(1, rms * 5.8), 'mic');
              }
              const agora = Date.now();
              if (rms > 0.015) {
                if (!falouAlgo) aoStatus && aoStatus('Captando fala…');
                falouAlgo = true;
                ultimoSomMs = agora;
              }
              const decorrido = agora - inicioMs;
              const silencio = agora - ultimoSomMs;
              // Para 700ms depois que você terminar de falar (fluido estilo ChatGPT Voice!)
              if ((falouAlgo && decorrido >= 800 && silencio >= 700) || (!falouAlgo && decorrido >= 4200) || decorrido >= 8000) {
                if (mediaRecorder.state === 'recording') mediaRecorder.stop();
              }
            }, 65);
          }
        } catch (_) { }

        const limparRec = () => {
          try { if (this._vadTimer) clearInterval(this._vadTimer); } catch (_) { }
          try { if (actx) actx.close(); } catch (_) { }
          try { stream.getTracks().forEach(t => t.stop()); } catch (_) { }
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
          if (blob.size < 650) return resolve(null);
          const reader = new FileReader();
          reader.readAsDataURL(blob);
          reader.onloadend = () => {
            const b64 = String(reader.result || '').split(',')[1] || '';
            resolve(b64 ? { b64, formato } : null);
          };
          reader.onerror = () => resolve(null);
        };

        mediaRecorder.start(200);
        setTimeout(() => {
          if (mediaRecorder.state === 'recording') mediaRecorder.stop();
        }, 8300);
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
      if (/\b(aumentar|aumenta|aumente|subir|sobe)\b.*\bvolume\b|\bvolume (mais|alto)\b/.test(t)) return { tipo: 'midia', tecla: 'vol_mais' };
      if (/\b(diminuir|diminui|diminua|baixar|abaixa|abaixar)\b.*\bvolume\b|\bvolume (menos|baixo)\b/.test(t)) return { tipo: 'midia', tecla: 'vol_menos' };
      if (/\b(mudo|silenciar|tirar o som|sem som)\b/.test(t)) return { tipo: 'midia', tecla: 'mudo' };
      if (/^(pausar|pausa|tocar|toca|continuar|play)\b/.test(t)) return { tipo: 'midia', tecla: 'play' };
      if (/\b(proxima|pular)( musica| faixa)?\b/.test(t)) return { tipo: 'midia', tecla: 'proxima' };
      if (/\b(anterior|voltar musica|musica anterior)\b/.test(t)) return { tipo: 'midia', tecla: 'anterior' };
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
