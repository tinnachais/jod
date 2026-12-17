# One image for the API and the operator portal (demo stack, see deploy/README.md).
FROM node:22-bookworm-slim
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile
# Baked into the operator's client bundle at build time.
ARG NEXT_PUBLIC_JOD_API=https://jod.guru/v1
ENV NEXT_PUBLIC_JOD_API=$NEXT_PUBLIC_JOD_API
RUN pnpm --filter @jod/api build && pnpm --filter @jod/operator build
