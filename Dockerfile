FROM node:24-bookworm-slim AS dashboard-build
WORKDIR /build/mobile
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY mobile/ ./
ENV CI=1 \
    EXPO_NO_TELEMETRY=1 \
    EXPO_PUBLIC_API_URL=/ \
    EXPO_PUBLIC_ENABLE_DEMO_ACCOUNTS=false
RUN ./node_modules/.bin/expo export --platform web

FROM node:24-bookworm-slim AS api
WORKDIR /app
ENV NODE_ENV=production \
    PORT=4000 \
    UPLOAD_DIR=/data/uploads
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund \
    && mkdir -p "$UPLOAD_DIR" \
    && chown 1001:1001 "$UPLOAD_DIR"
COPY backend/src/ ./src/
COPY backend/schema.sql ./schema.sql
USER 1001:1001
EXPOSE 4000
CMD ["node", "src/index.js"]

FROM nginx/nginx-unprivileged:stable-alpine AS static-web
EXPOSE 8080

FROM static-web AS dashboard
COPY docker/dashboard.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=dashboard-build /build/mobile/dist/ /usr/share/nginx/html/

FROM static-web AS catalog
COPY catalog/app.js catalog/index.html catalog/logo.png catalog/styles.css /usr/share/nginx/html/
USER root
RUN printf '%s\n' 'window.CATALOG_API_URL = window.location.origin;' > /usr/share/nginx/html/config.js
USER 101:101

FROM api AS app
ENV CATALOG_PORT=4001 \
    DASHBOARD_DIR=/app/dashboard \
    CATALOG_DIR=/app/catalog
USER root
COPY --from=dashboard-build /build/mobile/dist/ ./dashboard/
COPY catalog/app.js catalog/index.html catalog/logo.png catalog/styles.css ./catalog/
RUN printf '%s\n' 'window.CATALOG_API_URL = window.location.origin;' > ./catalog/config.js
USER 1001:1001
EXPOSE 4001
