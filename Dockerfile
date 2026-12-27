# The client: a static single-page app, built with Bun.
FROM oven/bun:1.4-alpine AS client
WORKDIR /app
COPY package.json bun.lock ./
# --ignore-scripts skips the postinstall `nuxt prepare`; the build redoes it.
RUN bun install --frozen-lockfile --ignore-scripts
COPY . .
# No network past the install: fonts are self-hosted (@fontsource), so a build
# that tries to fetch anything fails here instead of depending on it.
RUN --network=none NODE_ENV=production bun run build:client


# The backend: one static binary (SQLite is pure Go, so no C compiler).
FROM golang:1.26-alpine AS backend
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend .
RUN --network=none CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /casino ./cmd/casino \
    && mkdir /data


FROM gcr.io/distroless/static-debian12
COPY --from=backend /casino /casino
COPY --from=client /app/.output/public /public
# uid 1000 is the `bun` user of the image before this one: it owns the files on existing volumes.
COPY --from=backend --chown=1000:1000 /data /data

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/data/casino.sqlite \
    PUBLIC_DIR=/public

VOLUME /data
EXPOSE 3000
USER 1000:1000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["/casino", "healthz"]

# Applies pending migrations, then serves.
ENTRYPOINT ["/casino"]
