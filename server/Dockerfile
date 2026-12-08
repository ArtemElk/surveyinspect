FROM node:22-alpine
WORKDIR /app
# Шрифт для даты и времени на фото
RUN apk add --no-cache font-dejavu fontconfig
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "src/index.js"]
