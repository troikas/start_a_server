#!/usr/bin/env bash
# start_server.sh <folder> <server> [port]
# Servers: php-server, node-server, python-server, https-server

if [ $# -lt 2 ]; then
  echo "Usage: $0 <folder> <server> [port]"
  echo "Servers: php-server, node-server, python-server, https-server"
  echo "Example: $0 /var/www/html php-server 8080"
  exit 1
fi

FOLDER="$1"
SERVER="$2"
PORT="${3:-8080}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

case "$SERVER" in
  php-server)
    echo "Starting PHP server on port $PORT for folder: $FOLDER"
    exec php -S "0.0.0.0:$PORT" -t "$FOLDER"
    ;;
  python-server)
    echo "Starting Python server on port $PORT for folder: $FOLDER"
    cd "$FOLDER"
    exec python3 -m http.server "$PORT"
    ;;
  node-server)
    echo "Starting Node server on port $PORT for folder: $FOLDER"
    exec env PORT="$PORT" node "$SCRIPT_DIR/static_server.js" "$FOLDER"
    ;;
  https-server)
    echo "Starting HTTPS server on port $PORT for folder: $FOLDER"
    CERT_DIR="$(mktemp -d)"
    openssl req -x509 -newkey rsa:2048 -nodes -keyout "$CERT_DIR/key.pem" -out "$CERT_DIR/cert.pem" -days 365 -subj "/CN=localhost" >/dev/null 2>&1
    exec env PORT="$PORT" TLS=true KEY="$CERT_DIR/key.pem" CERT="$CERT_DIR/cert.pem" node "$SCRIPT_DIR/static_server.js" "$FOLDER"
    ;;
  *)
    echo "Unknown server: $SERVER"
    echo "Available servers: php-server, node-server, python-server, https-server"
    exit 1
    ;;
esac
