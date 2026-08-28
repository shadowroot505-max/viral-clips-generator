# ── Stage 1: Install dependencies ──
FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

# ── Stage 2: Build the Next.js app ──
FROM node:20-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ── Stage 3: Production runner ──
FROM node:20-bookworm-slim AS runner
WORKDIR /app

# Install FFmpeg and Python dependencies (critical for video processing and Face Tracking)
RUN apt-get update && apt-get install -y \
    ffmpeg \
    python3 \
    python3-pip \
    curl \
    libgl1-mesa-glx \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

# Install 'uv' package manager for Python
RUN curl -LsSf https://astral.sh/uv/install.sh | sh
ENV PATH="/root/.local/bin:$PATH"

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

# Copy the Python face tracking scripts
COPY --from=builder /app/scripts ./scripts

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Default: run the web server. The worker is started as a separate Render service.
CMD ["node", "server.js"]
