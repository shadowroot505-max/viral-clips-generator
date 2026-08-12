# ── Stage 1: Install dependencies ──
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# ── Stage 2: Build the Next.js app ──
FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ── Stage 3: Production runner ──
FROM node:20-alpine AS runner
WORKDIR /app

# Install FFmpeg (critical for video processing)
RUN apk add --no-cache ffmpeg

ENV NODE_ENV=production
ENV STORAGE_DIR=/data

# Create persistent storage directories
RUN mkdir -p /data/raw /data/outputs

# Copy the standalone Next.js build
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

# Copy the automation worker script
COPY --from=builder /app/automation-worker.js ./automation-worker.js
COPY --from=builder /app/node_modules/node-cron ./node_modules/node-cron

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Default: run the web server. The worker is started as a separate Render service.
CMD ["node", "server.js"]
