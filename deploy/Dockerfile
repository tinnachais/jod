# One image for the API, the operator portal and the public website (demo stack, see deploy/README.md).
FROM node:22-bookworm-slim
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile
# NEXT_PUBLIC_* values are baked into the Next.js client bundles at build time.
ARG NEXT_PUBLIC_JOD_API=https://jod.guru/v1
ARG NEXT_PUBLIC_SITE_URL=https://jod.guru
ENV NEXT_PUBLIC_JOD_API=$NEXT_PUBLIC_JOD_API \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN pnpm --filter @jod/api build
# Portal under jod.guru/operator; the public site owns the root.
RUN NEXT_PUBLIC_BASE_PATH=/operator NEXT_PUBLIC_SIGNIN=password pnpm --filter @jod/operator build
RUN NEXT_PUBLIC_OPERATOR_URL=/operator NEXT_PUBLIC_JOD_DEMO=yes pnpm --filter @jod/web build
