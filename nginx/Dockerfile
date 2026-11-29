# Build giao diện React (bản kết nối máy chủ)
FROM node:22-alpine AS web
WORKDIR /app
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm test && npx tsc -b && VITE_SERVER=1 npx vite build

FROM nginx:1.27-alpine
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx/common.conf nginx/http.conf nginx/https.conf /etc/nginx/sbh/
COPY nginx/entry.sh /entry.sh
COPY --from=web /app/dist /usr/share/nginx/html
RUN chmod +x /entry.sh
CMD ["/entry.sh"]
