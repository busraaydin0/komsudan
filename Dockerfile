# Komşudan — tek konteyner: Next.js (next start) + SQLite (data/ volume).
# Serverless değil; kalıcı disk ister. Ayrıntı: docs/TESLIM_VE_DOCKER.md
# Tam imaj: better-sqlite3 hazır ikili bulamazsa derlemek için python/g++ içinde var.
FROM node:22-bookworm

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
# Dev bağımlılıkları da kalır: demo verisi (demo:reset) vitest ile yüklenir.
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0
EXPOSE 3000
# Kalıcı veri /app/data altında (SQLite + fotoğraflar). VOLUME satırı yok:
# Railway gibi platformlar onu reddeder; disk compose'ta / platform panelinde bağlanır.

ENTRYPOINT ["sh", "docker/entrypoint.sh"]
CMD ["npm", "start"]
