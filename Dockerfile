# Build stage
FROM node:22-alpine AS builder

WORKDIR /app

# Install build tools for native modules
RUN apk add --no-cache python3 make g++ sqlite-dev

COPY package.json .
RUN npm install

COPY . .
RUN npm run build

# Production stage
FROM node:22-alpine

WORKDIR /app

# Install sqlite-libs for better-sqlite3 runtime
RUN apk add --no-cache sqlite-libs

COPY package.json .
RUN npm install --production && npm cache clean --force

COPY --from=builder /app/build ./build
COPY --from=builder /app/drizzle ./drizzle
COPY --from=builder /app/src/lib/server/db/schema.ts ./src/lib/server/db/schema.ts
COPY --from=builder /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=builder /app/docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x docker-entrypoint.sh

RUN mkdir -p /data/books /data/db

ENV NODE_ENV=production
ENV PORT=3000
ENV BOOKS_DIR=/data/books
ENV DB_PATH=/data/db/db.sqlite

EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
