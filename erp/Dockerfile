FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production ERP_DATA_DIR=/data ERP_BIND_HOST=0.0.0.0
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY employee-pdf.mjs server.mjs accounting.mjs application.mjs database.mjs libsql-database.mjs document-crypto.mjs schema.mjs ./
COPY public/ ./public/
COPY container-start.sh /usr/local/bin/erp-start
RUN chmod 0755 /usr/local/bin/erp-start && command -v setpriv >/dev/null
EXPOSE 4174
ENTRYPOINT ["/usr/local/bin/erp-start"]
