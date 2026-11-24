# worker/Dockerfile
FROM node:24-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    NODE_ENV=production \
    PORTA=8080 \
    SWIPE_TMP=/dados/tmp

# Binários do sistema: ffmpeg (merge do yt-dlp), wget/zip (espelho), chromium (single-file e Playwright)
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl wget zip unzip python3 python3-pip ffmpeg chromium \
      fonts-liberation fonts-noto-color-emoji libnss3 libatk1.0-0 libatk-bridge2.0-0 \
      libcups2 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 \
      libgbm1 libasound2 libpango-1.0-0 libcairo2 \
 && rm -rf /var/lib/apt/lists/*

# yt-dlp e gallery-dl como binários fixos em /usr/local/bin.
# O pip no Debian já instala o console script do gallery-dl em /usr/local/bin; o `if` só cobre o
# caso de ele ir para outro lugar — linkar o caminho nele mesmo criaria um symlink pendurado.
# Os `test -x` no fim falham o build aqui, em vez de o worker descobrir no primeiro job.
# Nightly (e não o stable): o YouTube muda o player toda semana e o stable de agosto/2026 já falhava no n-challenge (nov/2026).
# yt-dlp_linux (build oficial) já traz o curl_cffi: o TikTok exige "impersonation" e o yt-dlp em
# zipapp, sem essa dependência, falha com "Unexpected response from webpage request".
RUN curl -fsSL https://github.com/yt-dlp/yt-dlp-nightly-builds/releases/latest/download/yt-dlp_linux -o /usr/local/bin/yt-dlp \
 && chmod a+rx /usr/local/bin/yt-dlp \
 && /usr/local/bin/yt-dlp --list-impersonate-targets | grep -i chrome | grep -vqi unavailable \
 && pip3 install --break-system-packages --no-cache-dir gallery-dl \
 && if [ ! -x /usr/local/bin/gallery-dl ]; then ln -s "$(command -v gallery-dl)" /usr/local/bin/gallery-dl; fi \
 && test -x /usr/local/bin/gallery-dl && test -x /usr/local/bin/yt-dlp

# YouTube pelo servidor: o yt-dlp resolve os desafios do player com um motor JavaScript (usa o Node
# da imagem) e pega o "PO token" no bgutil (serviço `bgutil` na rede ALDigitalNet, stack transcritor).
# Os cookies vêm do volume sessoes_cookies (/cookies/youtube.txt), mantido pelo navegador da VPS (stack sessoes).
RUN mkdir -p /etc/yt-dlp/plugins \
 && curl -fsSL https://github.com/Brainicism/bgutil-ytdlp-pot-provider/releases/latest/download/bgutil-ytdlp-pot-provider.zip -o /etc/yt-dlp/plugins/bgutil-ytdlp-pot-provider.zip \
 && printf '%s\n' '--js-runtimes node' '--extractor-args "youtubepot-bgutilhttp:base_url=http://bgutil:4416"' > /etc/yt-dlp.conf \
 && /usr/local/bin/yt-dlp --version

WORKDIR /app
COPY package.json ./
# O npm já cria o shim executável em node_modules/.bin/single-file (o arquivo real do pacote
# chama-se single-file-node.js, então nunca aponte direto para ele).
RUN npm install --omit=dev --no-audit --no-fund \
 && ln -sf /app/node_modules/.bin/single-file /usr/local/bin/single-file \
 && test -x /app/node_modules/.bin/single-file

COPY src ./src
# /dados/transcritor: o volume do orquestrador do Transcritor herda o dono (node) daqui
RUN mkdir -p /dados/tmp /dados/transcritor /cookies && chown -R node:node /dados /cookies

USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORTA||8080)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]
