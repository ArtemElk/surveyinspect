#!/usr/bin/env bash
# Установка сервера SurveyINSPECT на чистый Ubuntu одной командой:
#   cd server && sudo bash setup.sh
# Можно передать свой домен: sudo bash setup.sh api.мойдомен.ru
# Без домена используется бесплатный адрес вида api.185-12-34-56.sslip.io
set -euo pipefail
cd "$(dirname "$0")"

if [ "$(id -u)" -ne 0 ]; then echo "Запустите от root: sudo bash setup.sh"; exit 1; fi

echo "== 1/5 Определяю IP сервера"
IP="$(curl -4 -s --max-time 8 https://api.ipify.org || true)"
if ! [[ "$IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then IP="$(hostname -I | awk '{print $1}')"; fi
DOMAIN="${1:-api.${IP//./-}.sslip.io}"
echo "   IP: $IP"
echo "   Адрес сервера: https://$DOMAIN"

echo "== 2/5 Docker"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
else
  echo "   уже установлен"
fi
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; echo "   порты 80 и 443 открыты в ufw"
fi

echo "== 3/5 Настройки (.env и Caddyfile)"
if [ ! -f .env ]; then
  PGPASS="$(openssl rand -hex 16)"
  INVITE="survey-$(shuf -i 1000-9999 -n 1)"
  cat > .env <<EOF
POSTGRES_PASSWORD=$PGPASS
DATABASE_URL=postgres://inspekcii:$PGPASS@db:5432/inspekcii
JWT_SECRET=$(openssl rand -hex 32)
INVITE_CODE=$INVITE
YADISK_TOKEN=
YADISK_ROOT=disk:/Инспекции
EXPO_ACCESS_TOKEN=
PORT=3000
UPLOADS_DIR=/data/uploads
EOF
  chmod 600 .env
  echo "   .env создан (пароли сгенерированы)"
else
  echo "   .env уже есть, не трогаю"
fi
cat > Caddyfile <<EOF
$DOMAIN {
	request_body {
		max_size 200MB
	}
	reverse_proxy api:3000
}
EOF

echo "== 4/5 Запуск (первый раз 2–5 минут)"
docker compose up -d --build
echo -n "   жду сервер"
for i in $(seq 1 40); do
  if docker compose exec -T api node -e "fetch('http://localhost:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then echo " — готов"; break; fi
  echo -n "."; sleep 3
done

echo "== 5/5 Администратор"
read -rp "   Логин администратора (латиница): " ALOGIN
read -rsp "   Пароль (от 6 символов): " APASS; echo
read -rp "   ФИО администратора: " ANAME
docker compose exec -T api node src/create-admin.js "$ALOGIN" "$APASS" "$ANAME"

INVITE_NOW="$(grep '^INVITE_CODE=' .env | cut -d= -f2-)"
echo
echo "==================================================="
echo " Готово."
echo " Адрес сервера:      https://$DOMAIN"
echo " Проверка в браузере: https://$DOMAIN/health"
echo " Код приглашения для экспертов: $INVITE_NOW"
echo " Этот адрес нужно вписать в mobile/app.json → apiUrl"
echo "==================================================="
