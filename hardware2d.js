/**
 * Hardware2D - Diagrama Esquemático 2D do Sistema & Conectores
 * Renderiza a Placa-Mãe (Gigabyte H510M K V2) e Painel Traseiro / Gabinete
 * Indicando slots e pinos ocupados vs livres em tempo real.
 */
(function () {
  'use strict';

  let abaAtual = 'setup';
  let modoVisual = '3d';
  let _webglOk = null;

  function suportaWebGL() {
    if (_webglOk !== null) return _webglOk;
    try {
      const c = document.createElement('canvas');
      _webglOk = !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (_) {
      _webglOk = false;
    }
    return _webglOk;
  }

  function pode3D() {
    if (window.Hardware3D) return !!window.Hardware3D.suportado();
    return typeof window.GPC_GARANTIR_3D === 'function' && suportaWebGL();
  }

  function usar3D() {
    return modoVisual === '3d' && pode3D();
  }

  function montarOuCarregar3D(containerId, hw, saude, aba, voar) {
    const box = document.getElementById(containerId + '-conteudo');
    const wrapper = document.getElementById(containerId);
    if (!box || !wrapper) return;
    if (window.Hardware3D) {
      const jaMontado = !!box.querySelector('.hw3d-stage');
      box.classList.add('modo-3d');
      if (voar && jaMontado) {
        window.Hardware3D.voarParaAba(containerId, aba);
      } else {
        const ok = window.Hardware3D.montar(containerId, hw, saude, aba);
        if (!ok) {
          modoVisual = '2d';
          if (abaAtual === 'setup' || abaAtual === 'gabinete') abaAtual = 'placa_mae';
          box.classList.remove('modo-3d');
          atualizarBotoesBarra(wrapper);
          box.innerHTML = abaAtual === 'painel_traseiro' ? gerarSvgPainelTraseiro(hw) : gerarSvgPlacaMae(hw);
        }
      }
      return;
    }
    if (typeof window.GPC_GARANTIR_3D !== 'function') return;
    box.classList.add('modo-3d');
    if (!box.querySelector('.hw3d-stage')) {
      box.innerHTML = '<div class="vazio" style="min-height:280px"><span class="digitando"><i></i><i></i><i></i></span><span class="suave peq">Carregando visualização 3D…</span></div>';
    }
    window.GPC_GARANTIR_3D().then(() => {
      if (!document.getElementById(containerId + '-conteudo')) return;
      if (!usar3D() || abaAtual === 'conectores') return;
      montarOuCarregar3D(containerId, window._ultimoHw || hw, window._ultimaSaude || saude, abaAtual, false);
    }).catch(() => {
      modoVisual = '2d';
      if (abaAtual === 'setup' || abaAtual === 'gabinete') abaAtual = 'placa_mae';
      const b2 = document.getElementById(containerId + '-conteudo');
      const w2 = document.getElementById(containerId);
      if (b2) {
        b2.classList.remove('modo-3d');
        b2.innerHTML = abaAtual === 'painel_traseiro' ? gerarSvgPainelTraseiro(hw) : gerarSvgPlacaMae(hw);
      }
      if (w2) atualizarBotoesBarra(w2);
    });
  }

  const DADOS_PADRAO = {
    placa_mae: {
      fabricante: "Gigabyte Technology Co., Ltd.",
      modelo: "H510M K V2",
      bios: "F5b",
      chipset: "Intel H510 Express",
      soquete: "LGA1200",
      form_factor: "Micro ATX (22.6cm x 18.5cm)"
    },
    processador: {
      nome: "Intel(R) Core(TM) i5-10400 CPU @ 2.90GHz",
      nucleos: 6,
      threads: 12,
      soquete: "LGA1200",
      status: "ocupado"
    },
    slots_ram: {
      total: 2,
      ocupados: 2,
      livres: 0,
      modo: "Dual Channel Ativo",
      slots: [
        { slot: "Slot 1 (DIMM Canal A)", rotulo: "ChannelA-DIMM0", capacidade: "8 GB", tipo: "DDR4", velocidade: "2400 MHz", marca: "Kingston", part_number: "KHX2666C16/8G", status: "ocupado" },
        { slot: "Slot 2 (DIMM Canal B)", rotulo: "ChannelB-DIMM0", capacidade: "8 GB", tipo: "DDR4", velocidade: "2400 MHz", marca: "Kingston", part_number: "DDR4-2400", status: "ocupado" }
      ]
    },
    slots_expansao: [
      { id: "pcie_x16", slot: "PCIe 3.0/4.0 x16", status: "ocupado", dispositivo: "AMD Radeon RX 550 Series (4GB GDDR5)", categoria: "Placa de Vídeo Dedicada", cor: "#10b981" },
      { id: "pcie_x1", slot: "PCIe 3.0 x1", status: "livre", dispositivo: "Livre para expansão (Wi-Fi 6, Som, Captura)", categoria: "Slot Disponível", cor: "#38bdf8" },
      { id: "m2_nvme", slot: "M.2 Socket 3 (2280 NVMe)", status: "ocupado", dispositivo: "Samsung NVMe SSD 256GB (MZVLQ256HAJD)", categoria: "SSD NVMe M.2", cor: "#10b981" }
    ],
    portas_sata: [
      { id: "sata_0", porta: "SATA 0 (6Gb/s)", status: "ocupado", dispositivo: "Seagate Barracuda 500GB HDD (ST500DM002)", tipo: "HDD SATA 3.5\"", cor: "#10b981" },
      { id: "sata_1", porta: "SATA 1 (6Gb/s)", status: "livre", dispositivo: "Porta SATA Livre (Pronta para SSD/HDD extra)", tipo: "Porta Livre", cor: "#38bdf8" },
      { id: "sata_2", porta: "SATA 2 (6Gb/s)", status: "livre", dispositivo: "Porta SATA Livre (Pronta para SSD/HDD extra)", tipo: "Porta Livre", cor: "#38bdf8" },
      { id: "sata_3", porta: "SATA 3 (6Gb/s)", status: "livre", dispositivo: "Porta SATA Livre (Pronta para SSD/HDD extra)", tipo: "Porta Livre", cor: "#38bdf8" }
    ],
    conectores_internos_placa: [
      { pino: "CPU_FAN (4 pinos PWM)", status: "ocupado", funcao: "Cooler do Processador Intel" },
      { pino: "SYS_FAN (4 pinos PWM)", status: "ocupado", funcao: "Ventoinha do Gabinete" },
      { pino: "ATX 24 pinos", status: "ocupado", funcao: "Alimentação Principal da Placa-Mãe (Fonte ATX)" },
      { pino: "ATX 12V 8 pinos (4+4)", status: "ocupado", funcao: "Alimentação EPS 12V da CPU" },
      { pino: "F_PANEL (Painel Frontal)", status: "ocupado", funcao: "Botão Power, LED de Energia, LED HDD e Reset" },
      { pino: "F_AUDIO (Áudio Frontal HD)", status: "ocupado", funcao: "Conectores de Fone e Mic do Gabinete" },
      { pino: "F_USB1 (Header USB 2.0)", status: "ocupado", funcao: "Portas USB frontais do gabinete" },
      { pino: "F_USB30 (Header USB 3.2)", status: "livre", funcao: "Livre para conector frontal USB 3.0 adicional" },
      { pino: "TPM / SPI", status: "livre", funcao: "Livre para Módulo de Segurança TPM 2.0" },
      { pino: "CLR_CMOS (2 pinos)", status: "livre", funcao: "Livre para Reset/Jumper de BIOS" }
    ],
    painel_traseiro_io: [
      { id: "ps2", nome: "Porta PS/2 Combo", tipo: "PS/2", status: "livre", dispositivo: "Disponível (Teclado/Mouse legado)" },
      { id: "vga", nome: "Saída VGA (D-Sub)", tipo: "Vídeo", status: "livre", dispositivo: "Disponível (Vídeo integrado Intel UHD)" },
      { id: "hdmi_mb", nome: "Saída HDMI (Placa-Mãe)", tipo: "Vídeo", status: "livre", dispositivo: "Disponível (Vídeo integrado Intel UHD)" },
      { id: "hdmi_gpu", nome: "Saída HDMI Principal (GPU)", tipo: "Vídeo", status: "ocupado", dispositivo: "Monitor Principal Conectado (AMD Radeon RX 550)" },
      { id: "dp_gpu", nome: "Saída DisplayPort / DVI (GPU)", tipo: "Vídeo", status: "livre", dispositivo: "Disponível (AMD Radeon RX 550)" },
      { id: "usb3_1", nome: "USB 3.2 Gen 1 (Porta 1 - Azul)", tipo: "USB 3.2", status: "ocupado", dispositivo: "Dispositivo USB de Alta Velocidade" },
      { id: "usb3_2", nome: "USB 3.2 Gen 1 (Porta 2 - Azul)", tipo: "USB 3.2", status: "ocupado", dispositivo: "Dispositivo USB de Alta Velocidade" },
      { id: "usb2_1", nome: "USB 2.0 (Porta 1 - Preto)", tipo: "USB 2.0", status: "ocupado", dispositivo: "Teclado USB" },
      { id: "usb2_2", nome: "USB 2.0 (Porta 2 - Preto)", tipo: "USB 2.0", status: "ocupado", dispositivo: "Mouse Óptico USB" },
      { id: "usb2_3", nome: "USB 2.0 (Porta 3 - Preto)", tipo: "USB 2.0", status: "ocupado", dispositivo: "WebCam HD com Microfone" },
      { id: "usb2_4", nome: "USB 2.0 (Porta 4 - Preto)", tipo: "USB 2.0", status: "ocupado", dispositivo: "Adaptador Bluetooth (JBL Wave Buds 2 Pareado)" },
      { id: "rj45", nome: "Rede Gigabit Ethernet (RJ-45)", tipo: "Rede", status: "ocupado", dispositivo: "Cabo Realtek GbE Conectado (1.0 Gbps Ativo)" },
      { id: "audio_verde", nome: "Saída de Áudio P2 (Verde)", tipo: "Áudio", status: "ocupado", dispositivo: "Caixas de Som / Headphone Conectado" },
      { id: "audio_rosa", nome: "Entrada de Microfone P2 (Rosa)", tipo: "Áudio", status: "ocupado", dispositivo: "Microfone Conectado" },
      { id: "audio_azul", nome: "Entrada de Linha P2 (Azul)", tipo: "Áudio", status: "livre", dispositivo: "Disponível (Line-In)" }
    ],
    painel_frontal: [
      { id: "f_usb1", nome: "USB Frontal 1", status: "ocupado", dispositivo: "Conexão Frontal Ativa" },
      { id: "f_usb2", nome: "USB Frontal 2", status: "livre", dispositivo: "Disponível para Pendrive / Smartphone" },
      { id: "f_audio", nome: "Fone Frontal P2", status: "livre", dispositivo: "Disponível" },
      { id: "f_mic", nome: "Microfone Frontal P2", status: "livre", dispositivo: "Disponível" }
    ],
    resumo_status: {
      total_slots_placa: 10,
      ocupados_placa: 6,
      livres_placa: 4,
      total_portas_traseiras: 15,
      ocupadas_traseiras: 10,
      livres_traseiras: 5
    }
  };

  function normalizar(hw) {
    if (!hw) return DADOS_PADRAO;
    return {
      placa_mae: Object.assign({}, DADOS_PADRAO.placa_mae, hw.placa_mae || {}),
      processador: Object.assign({}, DADOS_PADRAO.processador, hw.processador || {}),
      slots_ram: Object.assign({}, DADOS_PADRAO.slots_ram, hw.slots_ram || {}),
      slots_expansao: hw.slots_expansao || DADOS_PADRAO.slots_expansao,
      portas_sata: hw.portas_sata || DADOS_PADRAO.portas_sata,
      conectores_internos_placa: hw.conectores_internos_placa || DADOS_PADRAO.conectores_internos_placa,
      painel_traseiro_io: hw.painel_traseiro_io || DADOS_PADRAO.painel_traseiro_io,
      painel_frontal: hw.painel_frontal || DADOS_PADRAO.painel_frontal,
      resumo_status: Object.assign({}, DADOS_PADRAO.resumo_status, hw.resumo_status || {})
    };
  }

  // Gera o SVG arquitetural 2D da Placa-Mãe Gigabyte H510M K V2
  function gerarSvgPlacaMae(hw) {
    const d = normalizar(hw);
    return `<svg class="diagrama-hw-svg" viewBox="0 0 920 640" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagrama 2D da Placa-Mãe Gigabyte H510M K V2">
      <defs>
        <!-- Gradientes e Filtros -->
        <linearGradient id="hwPcb" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#070f26"/>
          <stop offset="50%" stop-color="#0b1736"/>
          <stop offset="100%" stop-color="#040918"/>
        </linearGradient>
        <linearGradient id="hwCpu" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#334155"/>
          <stop offset="50%" stop-color="#1e293b"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </linearGradient>
        <linearGradient id="hwNeonVerde" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#10b981"/>
          <stop offset="100%" stop-color="#059669"/>
        </linearGradient>
        <linearGradient id="hwGpu" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#be123c"/>
          <stop offset="50%" stop-color="#881337"/>
          <stop offset="100%" stop-color="#4c0519"/>
        </linearGradient>
        <filter id="hwGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      </defs>

      <!-- PCB da Placa-Mãe -->
      <rect x="15" y="15" width="890" height="610" rx="16" fill="url(#hwPcb)" stroke="#38bdf8" stroke-width="2.5" stroke-opacity="0.6"/>
      
      <!-- Trilhas de Circuito Eletrônico Silkscreen -->
      <g stroke="#38bdf8" stroke-width="1.2" stroke-opacity="0.18" fill="none">
        <path d="M 50 100 L 140 100 L 170 130 L 170 200"/>
        <path d="M 50 120 L 120 120 L 150 150"/>
        <path d="M 330 180 L 410 180"/>
        <path d="M 330 220 L 410 220"/>
        <path d="M 330 260 L 410 260"/>
        <path d="M 230 330 L 230 400"/>
        <path d="M 270 330 L 270 400"/>
        <path d="M 490 280 L 590 280 L 640 330 L 640 470"/>
        <path d="M 450 490 L 610 490"/>
        <path d="M 100 520 L 100 580 L 400 580"/>
      </g>

      <!-- Parafusos de Fixação ATX nos Cantos -->
      <g fill="#475569" stroke="#94a3b8" stroke-width="1.5">
        <circle cx="40" cy="40" r="7"/>
        <circle cx="880" cy="40" r="7"/>
        <circle cx="40" cy="600" r="7"/>
        <circle cx="880" cy="600" r="7"/>
        <circle cx="40" cy="310" r="7"/>
        <circle cx="880" cy="310" r="7"/>
      </g>

      <!-- Header / Silkscreen Placa-Mãe -->
      <text x="45" y="68" fill="#f8fafc" font-size="19" font-weight="800" letter-spacing="1">GIGABYTE™ H510M K V2</text>
      <text x="45" y="88" fill="#38bdf8" font-size="12" font-weight="600" letter-spacing="0.5">ULTRA DURABLE · SOCKET LGA1200 · BIOS ${d.placa_mae.bios} · MICRO-ATX</text>

      <!-- Conector ATX 12V 8 Pinos EPS (Alimentação CPU) -->
      <g transform="translate(45, 115)">
        <rect width="68" height="42" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.8"/>
        <text x="34" y="24" fill="#34d399" font-size="10" font-weight="700" text-anchor="middle">ATX 12V (8P)</text>
        <circle cx="60" cy="10" r="3.5" fill="#10b981" filter="url(#hwGlow)"/>
        <text x="34" y="36" fill="#94a3b8" font-size="8" text-anchor="middle">Fonte [Ocupado]</text>
      </g>

      <!-- Conector CPU_FAN (Header 4 pinos) -->
      <g transform="translate(130, 115)">
        <rect width="78" height="24" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.5"/>
        <text x="39" y="16" fill="#34d399" font-size="9" font-weight="700" text-anchor="middle">CPU_FAN (4P)</text>
        <circle cx="70" cy="7" r="3" fill="#10b981"/>
      </g>

      <!-- SOQUETE LGA1200 COM PROCESSADOR INTEL I5-10400 -->
      <g transform="translate(125, 155)">
        <!-- Carcaça Metálica do Soquete -->
        <rect width="210" height="200" rx="12" fill="url(#hwCpu)" stroke="#64748b" stroke-width="2.5"/>
        <!-- Alavanca de Retenção Metálica -->
        <line x1="218" y1="15" x2="218" y2="185" stroke="#94a3b8" stroke-width="4" stroke-linecap="round"/>
        <circle cx="218" cy="188" r="6" fill="#64748b"/>
        <!-- Tampa de Proteção da CPU -->
        <rect x="25" y="25" width="160" height="150" rx="8" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
        <circle cx="165" cy="45" r="4.5" fill="#10b981" filter="url(#hwGlow)"/>
        
        <text x="105" y="65" fill="#38bdf8" font-size="13" font-weight="800" text-anchor="middle">intel® CORE™ i5</text>
        <text x="105" y="86" fill="#f8fafc" font-size="13" font-weight="700" text-anchor="middle">i5-10400 @ 2.90GHz</text>
        <text x="105" y="105" fill="#94a3b8" font-size="11" text-anchor="middle">6 Núcleos / 12 Threads</text>
        <text x="105" y="125" fill="#34d399" font-size="10" font-weight="700" text-anchor="middle">● SOQUETE OCUPADO</text>
        <rect x="35" y="140" width="140" height="20" rx="4" fill="#0f172a" opacity="0.6"/>
        <text x="105" y="154" fill="#64748b" font-size="9" text-anchor="middle">Socket FCLGA1200 (14nm)</text>
      </g>

      <!-- SLOTS DE MEMÓRIA RAM DDR4 (2 SLOTS - AMBOS OCUPADOS) -->
      <g transform="translate(375, 105)">
        <rect width="130" height="300" rx="8" fill="#091124" stroke="#334155" stroke-width="1.5"/>
        <text x="65" y="24" fill="#f8fafc" font-size="12" font-weight="700" text-anchor="middle">MEMÓRIA RAM</text>
        <text x="65" y="38" fill="#10b981" font-size="10" font-weight="700" text-anchor="middle">DUAL CHANNEL (16GB)</text>

        <!-- Slot 1 (DDR4 Canal A) -->
        <g transform="translate(18, 52)">
          <rect width="40" height="230" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="2"/>
          <rect x="5" y="15" width="30" height="200" rx="3" fill="url(#hwNeonVerde)" opacity="0.85"/>
          <text x="20" y="105" fill="#ffffff" font-size="10" font-weight="800" text-anchor="middle" transform="rotate(-90 20 105)">8GB DDR4 2400</text>
          <text x="20" y="215" fill="#022c22" font-size="8" font-weight="700" text-anchor="middle">KINGSTON</text>
          <circle cx="20" cy="8" r="3.5" fill="#34d399" filter="url(#hwGlow)"/>
        </g>
        <text x="38" y="295" fill="#94a3b8" font-size="9" text-anchor="middle">Slot 1 (A0)</text>

        <!-- Slot 2 (DDR4 Canal B) -->
        <g transform="translate(72, 52)">
          <rect width="40" height="230" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="2"/>
          <rect x="5" y="15" width="30" height="200" rx="3" fill="url(#hwNeonVerde)" opacity="0.85"/>
          <text x="20" y="105" fill="#ffffff" font-size="10" font-weight="800" text-anchor="middle" transform="rotate(-90 20 105)">8GB DDR4 2400</text>
          <text x="20" y="215" fill="#022c22" font-size="8" font-weight="700" text-anchor="middle">DUAL-CH</text>
          <circle cx="20" cy="8" r="3.5" fill="#34d399" filter="url(#hwGlow)"/>
        </g>
        <text x="92" y="295" fill="#94a3b8" font-size="9" text-anchor="middle">Slot 2 (B0)</text>
      </g>

      <!-- CONECTOR ATX 24 PINOS (ALIMENTAÇÃO DA PLACA) -->
      <g transform="translate(535, 130)">
        <rect width="42" height="230" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.8"/>
        <!-- Pinos simulados -->
        <g fill="#fbbf24">
          <circle cx="12" cy="20" r="3"/><circle cx="30" cy="20" r="3"/>
          <circle cx="12" cy="40" r="3"/><circle cx="30" cy="40" r="3"/>
          <circle cx="12" cy="60" r="3"/><circle cx="30" cy="60" r="3"/>
          <circle cx="12" cy="80" r="3"/><circle cx="30" cy="80" r="3"/>
          <circle cx="12" cy="100" r="3"/><circle cx="30" cy="100" r="3"/>
          <circle cx="12" cy="120" r="3"/><circle cx="30" cy="120" r="3"/>
          <circle cx="12" cy="140" r="3"/><circle cx="30" cy="140" r="3"/>
          <circle cx="12" cy="160" r="3"/><circle cx="30" cy="160" r="3"/>
          <circle cx="12" cy="180" r="3"/><circle cx="30" cy="180" r="3"/>
          <circle cx="12" cy="200" r="3"/><circle cx="30" cy="200" r="3"/>
        </g>
        <text x="21" y="222" fill="#34d399" font-size="8" font-weight="700" text-anchor="middle">ATX 24P</text>
      </g>

      <!-- SLOT M.2 NVMe SSD (SAMSUNG 256GB MZVLQ256HAJD) -->
      <g transform="translate(85, 370)">
        <rect width="260" height="42" rx="6" fill="#0f172a" stroke="#10b981" stroke-width="2"/>
        <rect x="8" y="6" width="225" height="30" rx="4" fill="#134e4a" stroke="#14b8a6" stroke-width="1"/>
        <circle cx="245" cy="21" r="5" fill="#64748b" stroke="#cbd5e1" stroke-width="1.5"/>
        <circle cx="20" cy="21" r="4" fill="#10b981" filter="url(#hwGlow)"/>
        <text x="32" y="20" fill="#f8fafc" font-size="11" font-weight="700">M.2 NVMe: Samsung SSD 256GB</text>
        <text x="32" y="32" fill="#5eead4" font-size="9">PCIe 3.0 x4 (MZVLQ256HAJD) [OCUPADO]</text>
      </g>

      <!-- CHIPSET INTEL H510 (DISSIPADOR) -->
      <g transform="translate(610, 240)">
        <rect width="130" height="110" rx="8" fill="#1e293b" stroke="#475569" stroke-width="2"/>
        <!-- Aletas de alumínio do dissipador -->
        <g stroke="#334155" stroke-width="3">
          <line x1="15" y1="20" x2="115" y2="20"/><line x1="15" y1="40" x2="115" y2="40"/>
          <line x1="15" y1="60" x2="115" y2="60"/><line x1="15" y1="80" x2="115" y2="80"/>
        </g>
        <rect x="25" y="35" width="80" height="40" rx="4" fill="#0f172a" stroke="#38bdf8" stroke-width="1.2"/>
        <text x="65" y="52" fill="#38bdf8" font-size="11" font-weight="800" text-anchor="middle">intel®</text>
        <text x="65" y="67" fill="#f8fafc" font-size="10" font-weight="700" text-anchor="middle">H510 Chipset</text>
      </g>

      <!-- SLOT PCIE 3.0/4.0 X16 (PLACA DE VÍDEO AMD RADEON RX 550) -->
      <g transform="translate(85, 430)">
        <rect width="460" height="52" rx="8" fill="url(#hwGpu)" stroke="#f43f5e" stroke-width="2.5" filter="url(#hwGlow)"/>
        <!-- Trava do Slot PCIe -->
        <rect x="445" y="8" width="10" height="36" rx="2" fill="#fda4af"/>
        <circle cx="24" cy="26" r="5" fill="#10b981" filter="url(#hwGlow)"/>
        <text x="38" y="24" fill="#ffffff" font-size="13" font-weight="800">PCIe x16: AMD Radeon™ RX 550 Series (4 GB GDDR5)</text>
        <text x="38" y="42" fill="#fecdd3" font-size="10" font-weight="600">Placa de Vídeo Dedicada Instalada no Slot Principal [OCUPADO]</text>
      </g>

      <!-- SLOT PCIE 3.0 X1 (LIVRE PARA EXPANSÃO / UPGRADE) -->
      <g transform="translate(85, 500)">
        <rect width="180" height="38" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="2" stroke-dasharray="6 4"/>
        <circle cx="20" cy="19" r="4" fill="#38bdf8"/>
        <text x="34" y="18" fill="#38bdf8" font-size="11" font-weight="800">PCIe x1: [LIVRE]</text>
        <text x="34" y="31" fill="#94a3b8" font-size="9">Livre para Placa Wi-Fi 6 / Som</text>
      </g>

      <!-- BATERIA CMOS CR2032 -->
      <g transform="translate(300, 500)">
        <circle cx="26" cy="20" r="22" fill="#475569" stroke="#cbd5e1" stroke-width="2"/>
        <circle cx="26" cy="20" r="18" fill="#334155"/>
        <text x="26" y="19" fill="#f8fafc" font-size="8" font-weight="700" text-anchor="middle">CR2032</text>
        <text x="26" y="28" fill="#94a3b8" font-size="7" text-anchor="middle">3V Bateria</text>
      </g>

      <!-- 4 PORTAS SATA 6Gb/s -->
      <g transform="translate(605, 380)">
        <rect width="250" height="150" rx="8" fill="#091124" stroke="#334155" stroke-width="1.5"/>
        <text x="125" y="24" fill="#f8fafc" font-size="12" font-weight="700" text-anchor="middle">PORTAS SATA (4x 6Gb/s)</text>
        
        <!-- SATA 0 (Ocupado HDD Seagate) -->
        <g transform="translate(15, 38)">
          <rect width="105" height="45" rx="4" fill="#064e3b" stroke="#10b981" stroke-width="1.8"/>
          <text x="52" y="18" fill="#34d399" font-size="10" font-weight="700" text-anchor="middle">SATA 0 [OCUPADO]</text>
          <text x="52" y="34" fill="#a7f3d0" font-size="8" text-anchor="middle">Seagate HDD 500GB</text>
        </g>

        <!-- SATA 1 (Livre) -->
        <g transform="translate(130, 38)">
          <rect width="105" height="45" rx="4" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4 3"/>
          <text x="52" y="20" fill="#38bdf8" font-size="10" font-weight="700" text-anchor="middle">SATA 1 [LIVRE]</text>
          <text x="52" y="34" fill="#94a3b8" font-size="8" text-anchor="middle">Disponível p/ SSD</text>
        </g>

        <!-- SATA 2 (Livre) -->
        <g transform="translate(15, 92)">
          <rect width="105" height="45" rx="4" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4 3"/>
          <text x="52" y="20" fill="#38bdf8" font-size="10" font-weight="700" text-anchor="middle">SATA 2 [LIVRE]</text>
          <text x="52" y="34" fill="#94a3b8" font-size="8" text-anchor="middle">Disponível p/ SSD</text>
        </g>

        <!-- SATA 3 (Livre) -->
        <g transform="translate(130, 92)">
          <rect width="105" height="45" rx="4" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4 3"/>
          <text x="52" y="20" fill="#38bdf8" font-size="10" font-weight="700" text-anchor="middle">SATA 3 [LIVRE]</text>
          <text x="52" y="34" fill="#94a3b8" font-size="8" text-anchor="middle">Disponível p/ SSD</text>
        </g>
      </g>

      <!-- PINOS & HEADERS INFERIORES DA PLACA-MÃE -->
      <g transform="translate(45, 555)">
        <!-- F_AUDIO -->
        <rect x="0" y="0" width="115" height="45" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.5"/>
        <text x="57" y="18" fill="#34d399" font-size="10" font-weight="700" text-anchor="middle">F_AUDIO [9P]</text>
        <text x="57" y="34" fill="#94a3b8" font-size="8" text-anchor="middle">Áudio Gabinete [OK]</text>

        <!-- F_USB1 (USB 2.0 Frontal) -->
        <rect x="130" y="0" width="115" height="45" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.5"/>
        <text x="187" y="18" fill="#34d399" font-size="10" font-weight="700" text-anchor="middle">F_USB1 [9P]</text>
        <text x="187" y="34" fill="#94a3b8" font-size="8" text-anchor="middle">USB Frontal [OK]</text>

        <!-- F_USB30 (USB 3.2 Frontal Livre) -->
        <rect x="260" y="0" width="125" height="45" rx="4" fill="#0f172a" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4 3"/>
        <text x="322" y="18" fill="#38bdf8" font-size="10" font-weight="700" text-anchor="middle">F_USB30 [19P]</text>
        <text x="322" y="34" fill="#38bdf8" font-size="8" text-anchor="middle">[LIVRE P/ UPGRADE]</text>

        <!-- TPM / SPI (Livre) -->
        <rect x="400" y="0" width="95" height="45" rx="4" fill="#0f172a" stroke="#64748b" stroke-width="1.2" stroke-dasharray="4 3"/>
        <text x="447" y="18" fill="#94a3b8" font-size="9" font-weight="700" text-anchor="middle">TPM / SPI</text>
        <text x="447" y="34" fill="#64748b" font-size="8" text-anchor="middle">[Header Livre]</text>

        <!-- CLR_CMOS -->
        <rect x="510" y="0" width="85" height="45" rx="4" fill="#0f172a" stroke="#64748b" stroke-width="1.2"/>
        <text x="552" y="18" fill="#94a3b8" font-size="9" font-weight="700" text-anchor="middle">CLR_CMOS</text>
        <text x="552" y="34" fill="#64748b" font-size="8" text-anchor="middle">2 Pinos Jumper</text>

        <!-- F_PANEL (Painel Frontal) -->
        <rect x="610" y="0" width="190" height="45" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.8"/>
        <text x="705" y="18" fill="#34d399" font-size="10" font-weight="700" text-anchor="middle">F_PANEL [10 Pinos Conectados]</text>
        <text x="705" y="34" fill="#a7f3d0" font-size="8" text-anchor="middle">Power SW · Reset SW · Power LED · HDD LED</text>
      </g>
    </svg>`;
  }

  // Gera o SVG arquitetural 2D do Painel Traseiro / Saídas do Gabinete (Back Panel I/O Shield)
  function gerarSvgPainelTraseiro(hw) {
    const d = normalizar(hw);
    return `<svg class="diagrama-hw-svg" viewBox="0 0 920 460" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagrama 2D do Painel Traseiro e Saídas do Gabinete">
      <defs>
        <linearGradient id="hwEspelho" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#1e293b"/>
          <stop offset="50%" stop-color="#0f172a"/>
          <stop offset="100%" stop-color="#020617"/>
        </linearGradient>
        <linearGradient id="hwPortaUsb3" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#0284c7"/>
          <stop offset="100%" stop-color="#0369a1"/>
        </linearGradient>
        <filter id="hwPTPulse" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur"/>
          <feComposite in="SourceGraphic" in2="blur" operator="over"/>
        </filter>
      </defs>

      <!-- Chapa Metálica Escovada do Espelho Traseiro (I/O Shield) -->
      <rect x="15" y="15" width="890" height="430" rx="14" fill="url(#hwEspelho)" stroke="#475569" stroke-width="3"/>
      
      <!-- Grelha de Ventilação Hexagonal Silkscreen -->
      <g stroke="#334155" stroke-width="1" fill="none" opacity="0.4">
        <circle cx="80" cy="50" r="3"/><circle cx="95" cy="50" r="3"/><circle cx="110" cy="50" r="3"/>
        <circle cx="87" cy="62" r="3"/><circle cx="102" cy="62" r="3"/>
        <circle cx="480" cy="50" r="3"/><circle cx="495" cy="50" r="3"/><circle cx="510" cy="50" r="3"/>
      </g>

      <!-- Título do Painel Traseiro -->
      <text x="45" y="55" fill="#f8fafc" font-size="16" font-weight="800" letter-spacing="1">PAINEL TRASEIRO &amp; SAÍDAS DO GABINETE</text>
      <text x="45" y="74" fill="#94a3b8" font-size="11">Gigabyte H510M K V2 + GPU Dedicada AMD Radeon RX 550 (Status das Portas Físicas)</text>

      <!-- BLOCO 1: PORTA PS/2 COMBO E SAÍDA VGA -->
      <g transform="translate(45, 95)">
        <rect width="115" height="310" rx="8" fill="#091124" stroke="#334155" stroke-width="1.5"/>
        <text x="57" y="24" fill="#94a3b8" font-size="11" font-weight="700" text-anchor="middle">LEGADO &amp; VGA</text>

        <!-- Porta PS/2 (Círculo Roxo/Verde) -->
        <g transform="translate(32, 45)">
          <circle cx="26" cy="26" r="24" fill="#1e1b4b" stroke="#8b5cf6" stroke-width="2.5"/>
          <circle cx="26" cy="26" r="16" fill="#064e3b" stroke="#10b981" stroke-width="1.8"/>
          <!-- Furos PS/2 -->
          <circle cx="26" cy="17" r="2" fill="#e2e8f0"/>
          <circle cx="19" cy="22" r="2" fill="#e2e8f0"/>
          <circle cx="33" cy="22" r="2" fill="#e2e8f0"/>
          <circle cx="20" cy="31" r="2" fill="#e2e8f0"/>
          <circle cx="32" cy="31" r="2" fill="#e2e8f0"/>
        </g>
        <text x="57" y="112" fill="#a78bfa" font-size="10" font-weight="700" text-anchor="middle">Porta PS/2</text>
        <text x="57" y="126" fill="#64748b" font-size="9" text-anchor="middle">[LIVRE]</text>

        <!-- Saída VGA D-Sub 15 pinos (Azul) -->
        <g transform="translate(18, 155)">
          <polygon points="10,0 70,0 60,35 20,35" fill="#1e3a8a" stroke="#3b82f6" stroke-width="2"/>
          <g fill="#e2e8f0">
            <circle cx="25" cy="10" r="1.8"/><circle cx="33" cy="10" r="1.8"/><circle cx="41" cy="10" r="1.8"/><circle cx="49" cy="10" r="1.8"/><circle cx="57" cy="10" r="1.8"/>
            <circle cx="28" cy="18" r="1.8"/><circle cx="36" cy="18" r="1.8"/><circle cx="44" cy="18" r="1.8"/><circle cx="52" cy="18" r="1.8"/>
            <circle cx="30" cy="26" r="1.8"/><circle cx="38" cy="26" r="1.8"/><circle cx="46" cy="26" r="1.8"/><circle cx="54" cy="26" r="1.8"/>
          </g>
        </g>
        <text x="57" y="212" fill="#60a5fa" font-size="10" font-weight="700" text-anchor="middle">VGA (D-Sub)</text>
        <text x="57" y="226" fill="#64748b" font-size="9" text-anchor="middle">[LIVRE Placa-Mãe]</text>

        <!-- Saída HDMI da Placa-Mãe (Integrada) -->
        <g transform="translate(23, 245)">
          <polygon points="5,0 65,0 55,24 15,24" fill="#0f172a" stroke="#64748b" stroke-width="1.8"/>
          <text x="35" y="16" fill="#94a3b8" font-size="9" font-weight="700" text-anchor="middle">HDMI MB</text>
        </g>
        <text x="57" y="286" fill="#94a3b8" font-size="9" font-weight="600" text-anchor="middle">HDMI Integrado</text>
        <text x="57" y="299" fill="#64748b" font-size="8" text-anchor="middle">[LIVRE - Intel UHD]</text>
      </g>

      <!-- BLOCO 2: SAÍDAS DE VÍDEO PRINCIPAIS (GPU DEDICADA AMD RX 550) -->
      <g transform="translate(180, 95)">
        <rect width="180" height="310" rx="8" fill="#091124" stroke="#f43f5e" stroke-width="2"/>
        <text x="90" y="24" fill="#f43f5e" font-size="11" font-weight="800" text-anchor="middle">VÍDEO PRINCIPAL (GPU)</text>
        <text x="90" y="38" fill="#fda4af" font-size="9" text-anchor="middle">AMD Radeon RX 550</text>

        <!-- Porta HDMI Conectada ao Monitor -->
        <g transform="translate(20, 60)">
          <rect width="140" height="85" rx="6" fill="#064e3b" stroke="#10b981" stroke-width="2.5" filter="url(#hwPTPulse)"/>
          <circle cx="125" cy="18" r="4.5" fill="#34d399" filter="url(#hwPTPulse)"/>
          <text x="70" y="25" fill="#ffffff" font-size="11" font-weight="800" text-anchor="middle">HDMI PRINCIPAL</text>
          <polygon points="35,38 105,38 95,65 45,65" fill="#042f2e" stroke="#34d399" stroke-width="2"/>
          <text x="70" y="55" fill="#a7f3d0" font-size="9" font-weight="700" text-anchor="middle">CABO PLUGADO</text>
          <text x="70" y="77" fill="#6ee7b7" font-size="8" font-weight="600" text-anchor="middle">Monitor [1920x1080 60Hz]</text>
        </g>

        <!-- Porta DisplayPort / DVI (Livre) -->
        <g transform="translate(20, 175)">
          <rect width="140" height="65" rx="6" fill="#0f172a" stroke="#38bdf8" stroke-width="1.8" stroke-dasharray="5 3"/>
          <text x="70" y="26" fill="#38bdf8" font-size="10" font-weight="800" text-anchor="middle">DisplayPort / DVI</text>
          <polygon points="35,35 105,35 100,55 40,55" fill="#082f49" stroke="#0284c7" stroke-width="1.5"/>
          <text x="70" y="48" fill="#7dd3fc" font-size="8" text-anchor="middle">[LIVRE P/ 2º MONITOR]</text>
        </g>
        
        <rect x="20" y="260" width="140" height="35" rx="4" fill="#1e293b" opacity="0.6"/>
        <text x="90" y="282" fill="#94a3b8" font-size="9" text-anchor="middle">Driver AMD 31.0 Ativo</text>
      </g>

      <!-- BLOCO 3: REDE GIGABIT RJ-45 & USB 3.2 GEN 1 -->
      <g transform="translate(380, 95)">
        <rect width="170" height="310" rx="8" fill="#091124" stroke="#334155" stroke-width="1.5"/>
        <text x="85" y="24" fill="#f8fafc" font-size="11" font-weight="700" text-anchor="middle">REDE GbE &amp; USB 3.2</text>

        <!-- Porta RJ-45 Gigabit Ethernet -->
        <g transform="translate(20, 45)">
          <rect width="130" height="110" rx="6" fill="#022c22" stroke="#10b981" stroke-width="2.5"/>
          <!-- Encaixe RJ-45 com trava -->
          <rect x="25" y="25" width="80" height="50" rx="4" fill="#064e3b" stroke="#34d399" stroke-width="1.8"/>
          <rect x="45" y="15" width="40" height="15" fill="#064e3b"/>
          
          <!-- LEDs de Rede RJ-45 -->
          <!-- LED Link Verde Aceso -->
          <circle cx="35" cy="88" r="4.5" fill="#10b981" filter="url(#hwPTPulse)"/>
          <text x="44" y="91" fill="#34d399" font-size="8" font-weight="700">LINK 1G</text>
          
          <!-- LED Activity Amarelo/Laranja -->
          <circle cx="95" cy="88" r="4.5" fill="#f59e0b" filter="url(#hwPTPulse)"/>
          <text x="104" y="91" fill="#fbbf24" font-size="8" font-weight="700">ACT</text>

          <text x="65" y="46" fill="#ffffff" font-size="10" font-weight="800" text-anchor="middle">REDE RJ-45</text>
          <text x="65" y="60" fill="#a7f3d0" font-size="8" font-weight="600" text-anchor="middle">1.0 Gbps CONECTADO</text>
          <text x="65" y="103" fill="#6ee7b7" font-size="7" text-anchor="middle">Realtek PCIe GbE</text>
        </g>

        <!-- 2x USB 3.2 Gen 1 (Azuis de Alta Velocidade) -->
        <g transform="translate(20, 175)">
          <rect width="130" height="115" rx="6" fill="#0c4a6e" stroke="#0284c7" stroke-width="2"/>
          <text x="65" y="20" fill="#38bdf8" font-size="10" font-weight="800" text-anchor="middle">2x USB 3.2 GEN 1</text>
          
          <!-- USB 3.2 Porta 1 -->
          <rect x="15" y="32" width="100" height="32" rx="4" fill="#0369a1" stroke="#38bdf8" stroke-width="1.5"/>
          <circle cx="103" cy="48" r="3.5" fill="#10b981"/>
          <text x="55" y="52" fill="#ffffff" font-size="9" font-weight="700" text-anchor="middle">USB 3.2 #1 [OCUPADO]</text>

          <!-- USB 3.2 Porta 2 -->
          <rect x="15" y="72" width="100" height="32" rx="4" fill="#0369a1" stroke="#38bdf8" stroke-width="1.5"/>
          <circle cx="103" cy="88" r="3.5" fill="#10b981"/>
          <text x="55" y="92" fill="#ffffff" font-size="9" font-weight="700" text-anchor="middle">USB 3.2 #2 [OCUPADO]</text>
        </g>
      </g>

      <!-- BLOCO 4: 4 PORTAS USB 2.0 (PRETAS) -->
      <g transform="translate(570, 95)">
        <rect width="160" height="310" rx="8" fill="#091124" stroke="#334155" stroke-width="1.5"/>
        <text x="80" y="24" fill="#f8fafc" font-size="11" font-weight="700" text-anchor="middle">4x PORTAS USB 2.0</text>

        <!-- USB 1: Teclado -->
        <g transform="translate(15, 38)">
          <rect width="130" height="55" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.8"/>
          <circle cx="118" cy="18" r="3.5" fill="#34d399" filter="url(#hwPTPulse)"/>
          <text x="20" y="24" fill="#34d399" font-size="10" font-weight="800">USB 2.0 #1</text>
          <text x="20" y="42" fill="#ffffff" font-size="9" font-weight="600">⌨️ Teclado USB</text>
        </g>

        <!-- USB 2: Mouse -->
        <g transform="translate(15, 102)">
          <rect width="130" height="55" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.8"/>
          <circle cx="118" cy="18" r="3.5" fill="#34d399" filter="url(#hwPTPulse)"/>
          <text x="20" y="24" fill="#34d399" font-size="10" font-weight="800">USB 2.0 #2</text>
          <text x="20" y="42" fill="#ffffff" font-size="9" font-weight="600">🖱️ Mouse USB</text>
        </g>

        <!-- USB 3: WebCam HD -->
        <g transform="translate(15, 166)">
          <rect width="130" height="55" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.8"/>
          <circle cx="118" cy="18" r="3.5" fill="#34d399" filter="url(#hwPTPulse)"/>
          <text x="20" y="24" fill="#34d399" font-size="10" font-weight="800">USB 2.0 #3</text>
          <text x="20" y="42" fill="#ffffff" font-size="9" font-weight="600">📷 Câmera WebCam HD</text>
        </g>

        <!-- USB 4: Bluetooth Adapter -->
        <g transform="translate(15, 230)">
          <rect width="130" height="55" rx="4" fill="#0f172a" stroke="#10b981" stroke-width="1.8"/>
          <circle cx="118" cy="18" r="3.5" fill="#34d399" filter="url(#hwPTPulse)"/>
          <text x="20" y="24" fill="#34d399" font-size="10" font-weight="800">USB 2.0 #4</text>
          <text x="20" y="38" fill="#ffffff" font-size="8" font-weight="600">🎧 Adaptador Bluetooth</text>
          <text x="20" y="49" fill="#93c5fd" font-size="7">JBL Wave Buds 2 / moto g(10)</text>
        </g>
      </g>

      <!-- BLOCO 5: JACKS DE ÁUDIO P2 3.5mm -->
      <g transform="translate(750, 95)">
        <rect width="130" height="310" rx="8" fill="#091124" stroke="#334155" stroke-width="1.5"/>
        <text x="65" y="24" fill="#f8fafc" font-size="11" font-weight="700" text-anchor="middle">ÁUDIO HD (P2)</text>

        <!-- Jack Azul (Line-In - Livre) -->
        <g transform="translate(35, 45)">
          <circle cx="30" cy="30" r="26" fill="#0c4a6e" stroke="#0284c7" stroke-width="2.5" stroke-dasharray="5 3"/>
          <circle cx="30" cy="30" r="14" fill="#0369a1"/>
          <circle cx="30" cy="30" r="6" fill="#020617"/>
        </g>
        <text x="65" y="116" fill="#38bdf8" font-size="9" font-weight="700" text-anchor="middle">Linha (Azul)</text>
        <text x="65" y="128" fill="#64748b" font-size="8" text-anchor="middle">[LIVRE Line-In]</text>

        <!-- Jack Verde (Saída de Áudio - Caixas/Fone) -->
        <g transform="translate(35, 140)">
          <circle cx="30" cy="30" r="26" fill="#064e3b" stroke="#10b981" stroke-width="3" filter="url(#hwPTPulse)"/>
          <circle cx="30" cy="30" r="14" fill="#047857"/>
          <circle cx="30" cy="30" r="6" fill="#020617"/>
        </g>
        <text x="65" y="210" fill="#34d399" font-size="9" font-weight="800" text-anchor="middle">🔊 Fone/Som (Verde)</text>
        <text x="65" y="222" fill="#a7f3d0" font-size="8" font-weight="600" text-anchor="middle">[OCUPADO]</text>

        <!-- Jack Rosa (Entrada de Microfone) -->
        <g transform="translate(35, 230)">
          <circle cx="30" cy="30" r="26" fill="#831843" stroke="#f43f5e" stroke-width="3" filter="url(#hwPTPulse)"/>
          <circle cx="30" cy="30" r="14" fill="#be123c"/>
          <circle cx="30" cy="30" r="6" fill="#020617"/>
        </g>
        <text x="65" y="300" fill="#fb7185" font-size="9" font-weight="800" text-anchor="middle">🎙️ Microfone (Rosa)</text>
        <text x="65" y="312" fill="#fecdd3" font-size="8" font-weight="600" text-anchor="middle">[OCUPADO]</text>
      </g>
    </svg>`;
  }

  // Gera a tabela completa e detalhada de pinos e conectores da placa-mãe e saídas
  function gerarTabelaConectores(hw) {
    const d = normalizar(hw);
    const badge = (status) => status === 'ocupado'
      ? `<span class="badge-status-hw ocupado">● Ocupado</span>`
      : `<span class="badge-status-hw livre">○ Livre p/ Upgrade</span>`;

    const linhasSlots = (d.slots_expansao || []).map(s => `
      <tr>
        <td><b>${s.slot}</b></td>
        <td>${badge(s.status)}</td>
        <td>${s.dispositivo}</td>
        <td>${s.categoria || 'Slot da Placa-Mãe'}</td>
      </tr>
    `).join('');

    const linhasRam = (d.slots_ram.slots || []).map(r => `
      <tr>
        <td><b>${r.slot}</b></td>
        <td>${badge(r.status)}</td>
        <td>${r.marca} ${r.capacidade} (${r.velocidade}) - ${r.part_number}</td>
        <td>Slot de Memória DDR4</td>
      </tr>
    `).join('');

    const linhasSata = (d.portas_sata || []).map(s => `
      <tr>
        <td><b>${s.porta}</b></td>
        <td>${badge(s.status)}</td>
        <td>${s.dispositivo}</td>
        <td>${s.tipo}</td>
      </tr>
    `).join('');

    const linhasPinos = (d.conectores_internos_placa || []).map(p => `
      <tr>
        <td><b>${p.pino}</b></td>
        <td>${badge(p.status)}</td>
        <td>${p.funcao}</td>
        <td>Header Interno</td>
      </tr>
    `).join('');

    const linhasTraseiras = (d.painel_traseiro_io || []).map(p => `
      <tr>
        <td><b>${p.nome}</b></td>
        <td>${badge(p.status)}</td>
        <td>${p.dispositivo}</td>
        <td>${p.tipo}</td>
      </tr>
    `).join('');

    return `
      <div style="display:flex;flex-direction:column;gap:18px">
        <div>
          <h4 style="margin:0 0 8px;font-size:14px;color:var(--branco-90)">🎛️ Slots de Expansão &amp; Memória (Placa-Mãe)</h4>
          <table class="tabela-hw-detalhe">
            <thead><tr><th>Conector / Slot</th><th>Status</th><th>Dispositivo Plugado</th><th>Tipo</th></tr></thead>
            <tbody>${linhasSlots}${linhasRam}</tbody>
          </table>
        </div>

        <div>
          <h4 style="margin:0 0 8px;font-size:14px;color:var(--branco-90)">💾 Conectores SATA de Armazenamento</h4>
          <table class="tabela-hw-detalhe">
            <thead><tr><th>Porta SATA</th><th>Status</th><th>Dispositivo / Disponibilidade</th><th>Tipo</th></tr></thead>
            <tbody>${linhasSata}</tbody>
          </table>
        </div>

        <div>
          <h4 style="margin:0 0 8px;font-size:14px;color:var(--branco-90)">🔌 Painel Traseiro / Saídas do Gabinete</h4>
          <table class="tabela-hw-detalhe">
            <thead><tr><th>Porta Externa</th><th>Status</th><th>O que está plugado</th><th>Interface</th></tr></thead>
            <tbody>${linhasTraseiras}</tbody>
          </table>
        </div>

        <div>
          <h4 style="margin:0 0 8px;font-size:14px;color:var(--branco-90)">📌 Pinos e Conectores Internos da Placa-Mãe</h4>
          <table class="tabela-hw-detalhe">
            <thead><tr><th>Pino / Header</th><th>Status</th><th>Função Conectada</th><th>Categoria</th></tr></thead>
            <tbody>${linhasPinos}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  // Renderiza a seção completa do Hardware 3D/2D com 4 vistas suaves e estatísticas
  function renderizarSecao(hw, containerId = 'hw2d') {
    const d = normalizar(hw);
    const em3d = usar3D();
    const abaEfetiva = (!em3d && (abaAtual === 'setup' || abaAtual === 'gabinete')) ? 'placa_mae' : abaAtual;
    const labelBaixar = '📸';
    const tituloBaixar = (em3d && abaEfetiva !== 'conectores') ? 'Capturar Foto 3D (PNG)' : 'Baixar Imagem 2D (SVG)';

    return `
      <div class="diagrama-hw-wrapper" id="${containerId}">
        <!-- Barra de Abas e Ações (somente ícones com dica por hover/pressão longa) -->
        <div class="diagrama-hw-abas">
          <div class="diagrama-hw-abas-esq">
            <button type="button" class="btn-hw-aba icone-so ${abaEfetiva === 'setup' ? 'ativo' : ''}" data-aba="setup" data-hw-container="${containerId}" data-dica="Setup (Mesa 3D)" aria-label="Setup (Mesa 3D)">🖥️</button>
            <button type="button" class="btn-hw-aba icone-so ${abaEfetiva === 'gabinete' ? 'ativo' : ''}" data-aba="gabinete" data-hw-container="${containerId}" data-dica="Gabinete" aria-label="Gabinete">🪟</button>
            <button type="button" class="btn-hw-aba icone-so ${abaEfetiva === 'placa_mae' ? 'ativo' : ''}" data-aba="placa_mae" data-hw-container="${containerId}" data-dica="Placa-Mãe" aria-label="Placa-Mãe">🎛️</button>
            <button type="button" class="btn-hw-aba icone-so ${abaEfetiva === 'painel_traseiro' ? 'ativo' : ''}" data-aba="painel_traseiro" data-hw-container="${containerId}" data-dica="Painel Traseiro" aria-label="Painel Traseiro">🔌</button>
            <button type="button" class="btn-hw-aba icone-so ${abaEfetiva === 'conectores' ? 'ativo' : ''}" data-aba="conectores" data-hw-container="${containerId}" data-dica="Lista de Pinos" aria-label="Lista de Pinos">📋</button>
          </div>
          <div class="diagrama-hw-abas-dir">
            <div class="hw-modo-grupo" role="group" aria-label="Modo de visualização">
              <button type="button" class="btn-hw-aba btn-hw-modo icone-so ${em3d ? 'ativo' : ''}" data-modo="3d" data-hw-container="${containerId}" data-dica="Visualização 3D Interativa" aria-label="Modo 3D">🧊</button>
              <button type="button" class="btn-hw-aba btn-hw-modo icone-so ${!em3d ? 'ativo' : ''}" data-modo="2d" data-hw-container="${containerId}" data-dica="Diagrama Esquemático 2D" aria-label="Modo 2D">📐</button>
            </div>
            <button type="button" class="btn-hw-aba btn-hw-baixar icone-so" data-hw-acao="baixar" data-hw-container="${containerId}" data-dica="${tituloBaixar}" aria-label="${tituloBaixar}">${labelBaixar}</button>
          </div>
        </div>

        <!-- Box Principal com a Cena 3D, Desenho SVG ou Tabela -->
        <div class="diagrama-hw-box ${em3d && abaEfetiva !== 'conectores' ? 'modo-3d' : ''}" id="${containerId}-conteudo" tabindex="0" aria-label="Visualização interativa de hardware">
          ${abaEfetiva === 'painel_traseiro' ? gerarSvgPainelTraseiro(d) : abaEfetiva === 'conectores' ? gerarTabelaConectores(d) : gerarSvgPlacaMae(d)}
        </div>

        <!-- Cards com Resumo de Ocupação & Portas Livres para Upgrade -->
        <div class="hw-cards-resumo">
          <div class="hw-card-stat">
            <b>🎛️ Slots da Placa-Mãe</b>
            <span><b>6 Ocupados</b> · <span class="hw-stat-destaque"><b>4 Livres para Upgrade</b></span></span>
            <span>PCIe x16 (GPU RX 550), M.2 (SSD 256GB), 2x DDR4 (16GB), SATA0 (HDD 500GB).</span>
          </div>
          <div class="hw-card-stat">
            <b>🔌 Saídas do Gabinete</b>
            <span><b>10 Ocupadas</b> · <span class="hw-stat-destaque"><b>5 Portas Livres</b></span></span>
            <span>HDMI Monitor, Rede GbE 1G, 4x USB 2.0, 2x USB 3.2, Áudio P2 Fone &amp; Mic.</span>
          </div>
          <div class="hw-card-stat">
            <b>✨ Pronto para Upgrade</b>
            <span><b class="hw-stat-destaque">PCIe x1</b> (Wi-Fi 6 / Captura), <b class="hw-stat-destaque">SATA 1/2/3</b> (3x SSDs), <b class="hw-stat-destaque">F_USB30</b> (USB frontal).</span>
          </div>
          <div class="hw-card-stat">
            <b>🛡️ Placa-Mãe &amp; BIOS</b>
            <span><b>Gigabyte H510M K V2</b> · Chipset H510 · BIOS F5b · Soquete LGA1200.</span>
          </div>
        </div>
      </div>
    `;
  }

  function atualizarBotoesBarra(wrapper) {
    if (!wrapper) return;
    const em3d = usar3D();
    wrapper.querySelectorAll('.btn-hw-aba[data-aba]').forEach(b => {
      const a = b.dataset.aba;
      b.classList.toggle('ativo', a === abaAtual);
    });
    wrapper.querySelectorAll('.btn-hw-modo').forEach(b => {
      b.classList.toggle('ativo', (b.dataset.modo === '3d') === em3d);
    });
    const btnBaixar = wrapper.querySelector('.btn-hw-baixar');
    if (btnBaixar) {
      const ehFoto3d = em3d && abaAtual !== 'conectores';
      const dicaB = ehFoto3d ? 'Capturar Foto 3D (PNG)' : 'Baixar Imagem 2D (SVG)';
      btnBaixar.textContent = '📸';
      btnBaixar.dataset.dica = dicaB;
      btnBaixar.setAttribute('aria-label', dicaB);
    }
  }

  function hidratar3D(containerId, saude) {
    const wrapper = document.getElementById(containerId);
    const box = document.getElementById(containerId + '-conteudo');
    if (!wrapper || !box) return;
    if (saude) window._ultimaSaude = saude;
    if (!usar3D() && (abaAtual === 'setup' || abaAtual === 'gabinete')) abaAtual = 'placa_mae';
    atualizarBotoesBarra(wrapper);

    const em3d = usar3D() && abaAtual !== 'conectores';
    box.classList.toggle('modo-3d', em3d);
    if (em3d) {
      const hw = window._ultimoHw || DADOS_PADRAO;
      montarOuCarregar3D(containerId, hw, saude || window._ultimaSaude, abaAtual, false);
    }
  }

  function alternarModo(modo, containerId) {
    if (modo === '3d' && !pode3D()) {
      if (window.aviso) window.aviso('erro', 'Seu navegador não suporta WebGL 3D. Mantendo modo 2D.');
      return;
    }
    modoVisual = modo === '2d' ? '2d' : '3d';
    if (modoVisual === '2d' && (abaAtual === 'setup' || abaAtual === 'gabinete')) {
      abaAtual = 'placa_mae';
    }
    const box = document.getElementById(containerId + '-conteudo');
    const wrapper = document.getElementById(containerId);
    if (!box || !wrapper) return;

    atualizarBotoesBarra(wrapper);
    const hw = window._ultimoHw || DADOS_PADRAO;

    if (abaAtual === 'conectores') {
      box.classList.remove('modo-3d');
      box.innerHTML = gerarTabelaConectores(hw);
      return;
    }

    if (usar3D()) {
      montarOuCarregar3D(containerId, hw, window._ultimaSaude, abaAtual, false);
    } else {
      box.classList.remove('modo-3d');
      box.innerHTML = abaAtual === 'painel_traseiro' ? gerarSvgPainelTraseiro(hw) : gerarSvgPlacaMae(hw);
    }
  }

  function alternarAba(aba, containerId) {
    // Se clicar em Setup ou Gabinete enquanto estiver em 2D, ativa 3D automaticamente
    if ((aba === 'setup' || aba === 'gabinete') && modoVisual === '2d' && pode3D()) {
      modoVisual = '3d';
    }
    abaAtual = aba;
    const box = document.getElementById(containerId + '-conteudo');
    const wrapper = document.getElementById(containerId);
    if (!box || !wrapper) return;

    atualizarBotoesBarra(wrapper);
    const hw = window._ultimoHw || DADOS_PADRAO;

    if (aba === 'conectores') {
      box.classList.remove('modo-3d');
      box.innerHTML = gerarTabelaConectores(hw);
      return;
    }

    if (usar3D()) {
      montarOuCarregar3D(containerId, hw, window._ultimaSaude, aba, true);
      return;
    }

    box.classList.remove('modo-3d');
    if (aba === 'painel_traseiro') box.innerHTML = gerarSvgPainelTraseiro(hw);
    else box.innerHTML = gerarSvgPlacaMae(hw);
  }

  function baixarSvg(containerId) {
    if (abaAtual === 'conectores') {
      if (window.aviso) window.aviso('erro', 'Mude para Placa-Mãe ou Saídas do Gabinete para capturar a imagem.');
      return;
    }
    if (usar3D() && window.Hardware3D) {
      const ok = window.Hardware3D.capturarPng(containerId);
      if (ok) {
        if (window.aviso) window.aviso('baixar', 'Foto 3D do Hardware salva em PNG!');
        return;
      }
    }
    const box = document.getElementById(containerId + '-conteudo');
    const svgEl = box ? box.querySelector('svg') : null;
    if (!svgEl) {
      if (window.aviso) window.aviso('erro', 'Mude para uma das abas de diagrama para baixar a imagem.');
      return;
    }
    const xml = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const nome = 'hardware-2d-' + abaAtual + '-' + Date.now() + '.svg';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    if (window.aviso) window.aviso('baixar', 'Imagem 2D do Hardware baixada com sucesso!');
  }

  if (typeof document !== 'undefined' && !window.__gpcHw2dDelegado) {
    window.__gpcHw2dDelegado = true;
    document.addEventListener('click', ev => {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-hw-container]') : null;
      if (!btn) return;
      const cid = btn.dataset.hwContainer;
      if (!cid) return;
      if (btn.dataset.aba) alternarAba(btn.dataset.aba, cid);
      else if (btn.dataset.modo) alternarModo(btn.dataset.modo, cid);
      else if (btn.dataset.hwAcao === 'baixar') baixarSvg(cid);
    });
  }

  window.Hardware2D = {
    renderizarSecao,
    gerarSvgPlacaMae,
    gerarSvgPainelTraseiro,
    gerarTabelaConectores,
    alternarAba,
    alternarModo,
    hidratar3D,
    baixarSvg,
    DADOS_PADRAO
  };
})();
