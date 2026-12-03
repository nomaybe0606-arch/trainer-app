ARG NODE_IMAGE=node:26.3.0-bookworm-slim@sha256:3fe807a03a4436e7bc76b7e84e6861899cd75c9028ae99bc00581940141ae150
ARG NGINX_IMAGE=nginx:stable-alpine@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3
FROM ${NODE_IMAGE} AS source
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

FROM source AS frontend
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_SUPABASE_PROJECT_ID
ARG VITE_WEB_APP_URL
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY VITE_SUPABASE_PROJECT_ID=$VITE_SUPABASE_PROJECT_ID VITE_WEB_APP_URL=$VITE_WEB_APP_URL VITE_DATA_PROVIDER=supabase
RUN npm run build

FROM source AS api-deps
RUN node scripts/timeweb/compile-runtime.mjs /app/runtime && node scripts/timeweb/execution-plan.mjs /app/runtime && npm prune --omit=dev
FROM ${NODE_IMAGE} AS api
ENV NODE_ENV=production PORT=3000
WORKDIR /app
COPY --from=api-deps --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=api-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=api-deps --chown=node:node /app/runtime/ ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","server/timeweb/main.mjs"]

FROM ${NGINX_IMAGE} AS web
COPY --from=frontend /app/dist /usr/share/nginx/html
COPY deploy/timeweb/nginx.conf.template /etc/nginx/templates/default.conf.template
EXPOSE 80 443
HEALTHCHECK --interval=30s --timeout=5s CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1
