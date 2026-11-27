# syntax=docker/dockerfile:1
FROM node:24-alpine
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci
COPY apps/web ./apps/web
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_AI_ENABLED=false
ARG NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=false
ENV APP_ENV=staging API_INTERNAL_URL=http://api:5000 \
    NEXT_PUBLIC_API_ENABLED=true NEXT_PUBLIC_GUEST_TESTING=false \
    NEXT_PUBLIC_ENFORCE_USAGE_LIMITS=1 NEXT_PUBLIC_WORD_TO_PDF_AVAILABLE=true \
    NEXT_PUBLIC_WEBSITE_AUDIT_ENABLED=false STAGING_GATE_ENABLED=1 \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_AI_ENABLED=$NEXT_PUBLIC_AI_ENABLED \
    NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=$NEXT_PUBLIC_GOOGLE_AUTH_ENABLED
# The password is a BuildKit secret, never a build argument or image ENV.
RUN --mount=type=secret,id=staging_gate_password,required=true \
    --mount=type=secret,id=toolkit_proxy_secret,required=true \
    STAGING_GATE_PASSWORD="$(cat /run/secrets/staging_gate_password)" \
    TOOLKIT_PROXY_SECRET="$(cat /run/secrets/toolkit_proxy_secret)" npm run build
RUN chown -R node:node /workspace/apps/web/.next
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npm", "run", "start", "-w", "apps/web", "--", "--hostname", "0.0.0.0"]
