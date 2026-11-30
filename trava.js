/* Trava do app: PIN de 6 números + Face ID / digital / Windows Hello (WebAuthn).
 *
 * Os dados sensíveis (código de pareamento e conversa) ficam criptografados no aparelho com
 * uma chave de dados (DK). A DK só é liberada:
 *  - pelo PIN (PBKDF2 com 310 mil rodadas), ou
 *  - pela biometria: com a extensão PRF (iPhone 18+, Android, Chrome recente) a própria
 *    biometria gera a chave; sem PRF, a DK fica guardada numa chave não exportável do
 *    navegador e a biometria funciona como porta de entrada.
 */
(function () {
  'use strict';
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = { para: b => btoa(String.fromCharCode(...new Uint8Array(b))), de: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)) };
  const LS = { ler: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, gravar: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }, apagar: k => { try { localStorage.removeItem(k); } catch (e) { } } };
  const COFRE = 'gpc_cofre', TENT = 'gpc_tentativas', CHAVES = ['par', 'chat'];
  const ITER = 310000;

  // IndexedDB só para guardar a chave não exportável do modo "porta" (sem PRF)
  function idb(modo, valor) {
    return new Promise((ok, falha) => {
      const r = indexedDB.open('gpc_trava', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('k');
      r.onerror = () => falha(r.error);
      r.onsuccess = () => {
        const tx = r.result.transaction('k', modo === 'ler' ? 'readonly' : 'readwrite'), st = tx.objectStore('k');
        const q = modo === 'ler' ? st.get('kek') : modo === 'apagar' ? st.delete('kek') : st.put(valor, 'kek');
        q.onsuccess = () => ok(q.result); q.onerror = () => falha(q.error);
      };
    });
  }

  async function chavePin(pin, sal) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
  }
  async function chavePrf(saida) {
    const base = await crypto.subtle.importKey('raw', saida, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('gpc-trava'), info: enc.encode('dk') }, base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
  }
  async function embrulhar(dk, kek) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv: b64.para(iv), dk: b64.para(await crypto.subtle.wrapKey('raw', dk, kek, { name: 'AES-GCM', iv })) };
  }
  const desembrulhar = (pacote, kek) => crypto.subtle.unwrapKey('raw', b64.de(pacote.dk), kek, { name: 'AES-GCM', iv: b64.de(pacote.iv) }, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);

  const Trava = {
    dk: null,
    ativa() { return !!LS.ler(COFRE); },
    destravada() { return !this.ativa() || !!this.dk; },
    temBiometria() { const c = LS.ler(COFRE); return !!(c && c.bio); },
    modoBiometria() { const c = LS.ler(COFRE); return c && c.bio ? c.bio.modo : null; },
    suportaBiometria: async () => !!(window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false)),

    /* ---------------------------------------------------------------- dados */
    async ler(chave) {
      if (!this.ativa()) return LS.ler('gpc_' + chave);
      if (!this.dk) throw new Error('travado');
      const e = LS.ler('gpc_s_' + chave);
      if (!e) return null;
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.de(e.iv) }, this.dk, b64.de(e.ct));
      return JSON.parse(dec.decode(pt));
    },
    async salvar(chave, valor) {
      if (!this.ativa()) { if (valor == null) LS.apagar('gpc_' + chave); else LS.gravar('gpc_' + chave, valor); return; }
      if (!this.dk) return;
      if (valor == null) { LS.apagar('gpc_s_' + chave); return; }
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.dk, enc.encode(JSON.stringify(valor)));
      LS.gravar('gpc_s_' + chave, { iv: b64.para(iv), ct: b64.para(ct) });
    },

    /* ---------------------------------------------------------------- PIN */
    async configurar(pin) {
      const dk = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
      const sal = crypto.getRandomValues(new Uint8Array(16));
      const atuais = {};
      for (const k of CHAVES) atuais[k] = LS.ler('gpc_' + k);
      LS.gravar(COFRE, { v: 1, sal: b64.para(sal), pin: await embrulhar(dk, await chavePin(pin, sal)) });
      this.dk = dk;
      for (const k of CHAVES) { if (atuais[k] != null) await this.salvar(k, atuais[k]); LS.apagar('gpc_' + k); }
      LS.apagar(TENT);
    },
    espera() { const t = LS.ler(TENT) || { n: 0, ate: 0 }; return Math.max(0, t.ate - Date.now()); },
    async destravarPin(pin) {
      const c = LS.ler(COFRE);
      if (this.espera()) throw new Error('Aguarde ' + Math.ceil(this.espera() / 1000) + ' s');
      try {
        this.dk = await desembrulhar(c.pin, await chavePin(pin, b64.de(c.sal)));
        LS.apagar(TENT);
        return true;
      } catch (e) {
        const t = LS.ler(TENT) || { n: 0, ate: 0 };
        t.n++;
        if (t.n >= 5) t.ate = Date.now() + 30000 * Math.pow(2, Math.min(t.n - 5, 6));
        LS.gravar(TENT, t);
        throw new Error(t.n >= 5 ? 'PIN errado. Aguarde ' + Math.ceil((t.ate - Date.now()) / 1000) + ' s' : 'PIN errado');
      }
    },
    async trocarPin(novo) {
      if (!this.dk) throw new Error('travado');
      const c = LS.ler(COFRE), sal = crypto.getRandomValues(new Uint8Array(16));
      c.sal = b64.para(sal); c.pin = await embrulhar(this.dk, await chavePin(novo, sal));
      LS.gravar(COFRE, c);
    },
    async desativar() {
      if (!this.dk) throw new Error('travado');
      const dados = {};
      for (const k of CHAVES) dados[k] = await this.ler(k);
      for (const k of CHAVES) { LS.apagar('gpc_s_' + k); if (dados[k] != null) LS.gravar('gpc_' + k, dados[k]); }
      LS.apagar(COFRE); LS.apagar(TENT); idb('apagar').catch(() => { });
      this.dk = null;
    },
    apagarTudo() {
      for (const k of CHAVES) { LS.apagar('gpc_s_' + k); LS.apagar('gpc_' + k); }
      LS.apagar(COFRE); LS.apagar(TENT); idb('apagar').catch(() => { });
      this.dk = null;
    },
    bloquear() { if (this.ativa()) this.dk = null; },

    /* ---------------------------------------------------------------- biometria */
    async ativarBiometria() {
      if (!this.dk) throw new Error('travado');
      const sal = crypto.getRandomValues(new Uint8Array(32));
      const cred = await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: 'Gerenciador PC' },
          user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'gerenciador-pc', displayName: 'Gerenciador PC' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
          timeout: 60000,
          extensions: { prf: { eval: { first: sal } } }
        }
      });
      const id = b64.para(cred.rawId);
      const ext = cred.getClientExtensionResults ? cred.getClientExtensionResults() : {};
      let saidaPrf = ext.prf && ext.prf.results && ext.prf.results.first;
      if (!saidaPrf && ext.prf && ext.prf.enabled) {
        try { saidaPrf = await this._assercao(id, sal); } catch (e) { saidaPrf = null; }
      }
      const c = LS.ler(COFRE);
      if (saidaPrf) {
        c.bio = { modo: 'prf', id, sal: b64.para(sal), pacote: await embrulhar(this.dk, await chavePrf(saidaPrf)) };
      } else {
        const kek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
        await idb('gravar', kek);
        c.bio = { modo: 'porta', id, pacote: await embrulhar(this.dk, kek) };
      }
      LS.gravar(COFRE, c);
      return c.bio.modo;
    },
    desativarBiometria() { const c = LS.ler(COFRE); if (c) { delete c.bio; LS.gravar(COFRE, c); } idb('apagar').catch(() => { }); },

    async _assercao(id, sal) {
      const opcoes = {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: b64.de(id), transports: ['internal', 'hybrid'] }],
        userVerification: 'required', timeout: 60000
      };
      if (sal) opcoes.extensions = { prf: { eval: { first: sal } } };
      const a = await navigator.credentials.get({ publicKey: opcoes });
      if (!a) throw new Error('cancelado');
      const ext = a.getClientExtensionResults ? a.getClientExtensionResults() : {};
      return sal ? (ext.prf && ext.prf.results && ext.prf.results.first) : true;
    },
    async destravarBiometria() {
      const c = LS.ler(COFRE);
      if (!c || !c.bio) throw new Error('biometria não configurada');
      if (c.bio.modo === 'prf') {
        const saida = await this._assercao(c.bio.id, b64.de(c.bio.sal));
        if (!saida) throw new Error('A biometria não liberou a chave. Use o PIN.');
        this.dk = await desembrulhar(c.bio.pacote, await chavePrf(saida));
      } else {
        await this._assercao(c.bio.id);
        const kek = await idb('ler');
        if (!kek) throw new Error('Chave da biometria não encontrada. Use o PIN.');
        this.dk = await desembrulhar(c.bio.pacote, kek);
      }
      LS.apagar(TENT);
      return true;
    },
    /** Confirmação de identidade antes de uma ação perigosa (não mexe na DK). */
    async confirmarBiometria() {
      const c = LS.ler(COFRE);
      await this._assercao(c.bio.id);
      return true;
    },
    async confirmarPin(pin) {
      const c = LS.ler(COFRE);
      await desembrulhar(c.pin, await chavePin(pin, b64.de(c.sal)));
      return true;
    }
  };

  window.Trava = Trava;
})();
