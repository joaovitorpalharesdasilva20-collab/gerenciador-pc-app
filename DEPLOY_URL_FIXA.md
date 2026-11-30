# Como publicar seu Gerenciador PC em URL HTTPS Fixa Gratuita (App Nativo no iPhone)

A pasta `deploy-web/` contém **somente o Front-End estático** (zero senhas, zero chaves, zero dados pessoais). Toda a comunicação com o seu PC ocorre criptografada de ponta a ponta (**AES-256-GCM**) via MQTT WSS e WebRTC 60 FPS usando o código de pareamento salvo apenas dentro do seu iPhone.

## Opção 1 — Cloudflare Pages (Mais rápida — 1 minuto, grátis, zero código)
1. Acesse [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Pages** → **Upload assets**.
2. Dê um nome (ex.: `meu-gerenciador-pc`) e arraste a pasta inteira `deploy-web/`.
3. Clique em **Deploy site** → você recebe sua URL HTTPS fixa permanente (ex.: `https://meu-gerenciador-pc.pages.dev`).

## Opção 2 — GitHub Pages (Grátis via repositório)
1. Suba o conteúdo da pasta `deploy-web/` para a raiz ou pasta `docs/` do seu repositório GitHub.
2. Em **Settings → Pages**, ative a publicação → URL fixa permanente `https://<usuario>.github.io/<repo>/`.

## Instalar em Tela Cheia no iPhone (Igual ao `baixatudoo.com`)
1. No PC, inicie o Back-End Unificado executando `INICIAR_GERENCIADOR_PC.bat`.
2. No **Safari do iPhone**, abra sua URL fixa (`https://...pages.dev`).
3. Toque em **Compartilhar** (quadrado com seta para cima) → **Adicionar à Tela de Início** → **Adicionar**.
4. Abra o ícone **Gerenciador PC** direto da Tela de Início do iPhone (sem barras do navegador!), cole o código de pareamento do PC uma única vez e pronto — nunca mais dependerá de links temporários `trycloudflare.com`!
