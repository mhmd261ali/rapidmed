FROM node:24-bookworm-slim AS dashboard
WORKDIR /build/mobile
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY mobile/ ./
ENV CI=1 \
    EXPO_NO_TELEMETRY=1 \
    EXPO_PUBLIC_API_URL=/ \
    EXPO_PUBLIC_ENABLE_DEMO_ACCOUNTS=false
RUN ./node_modules/.bin/expo export --platform web

FROM node:24-bookworm-slim AS app
WORKDIR /app
ENV NODE_ENV=production \
    PORT=4000 \
    CATALOG_PORT=4001 \
    DASHBOARD_DIR=/app/dashboard \
    CATALOG_DIR=/app/catalog \
    UPLOAD_DIR=/data/uploads
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && mkdir -p "$UPLOAD_DIR" \
    && chown 1001:1001 "$UPLOAD_DIR"
COPY backend/src/ ./src/
COPY backend/schema.sql ./schema.sql
COPY --from=dashboard /build/mobile/dist/ ./dashboard/
COPY catalog/app.js catalog/index.html catalog/logo.png catalog/styles.css ./catalog/
RUN printf '%s\n' 'window.CATALOG_API_URL = window.location.origin;' > ./catalog/config.js
USER 1001:1001
EXPOSE 4000 4001
CMD ["node", "src/index.js"]
