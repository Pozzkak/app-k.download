#!/bin/bash
# ============================================================
#  K-Download — Ubuntu Server Auto-Deploy Script
#  Run as root: sudo bash deploy.sh
# ============================================================
set -e

APP_DIR="/var/www/kdownload"
NODE_VERSION="20"
PYTHON_VERSION="python3"
DOMAIN="your-domain.com"   # ← change this

echo "========================================"
echo "  K-Download Deploy Script"
echo "========================================"

# ── 1. System update & base packages ──────────────────────
echo "[1/9] Updating system packages..."
apt update && apt upgrade -y
apt install -y curl wget git unzip software-properties-common \
               build-essential libssl-dev nginx ufw

# ── 2. Install Node.js 20 ─────────────────────────────────
echo "[2/9] Installing Node.js ${NODE_VERSION}..."
curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash -
apt install -y nodejs
node -v && npm -v

# ── 3. Install Python 3 + pip + venv ──────────────────────
echo "[3/9] Installing Python 3..."
apt install -y python3 python3-pip python3-venv python3-dev

# ── 4. Install FFmpeg ─────────────────────────────────────
echo "[4/9] Installing FFmpeg..."
apt install -y ffmpeg
ffmpeg -version | head -1

# ── 5. Copy app files ─────────────────────────────────────
echo "[5/9] Setting up app directory..."
mkdir -p $APP_DIR
# Copy project files (run this from the project directory on Windows first
# via SFTP/SCP, then continue from here)
# Example: scp -r /mnt/d/Website/Ytd/* user@server:/var/www/kdownload/

# ── 6. Python venv + dependencies ─────────────────────────
echo "[6/9] Setting up Python virtual environment..."
cd $APP_DIR
$PYTHON_VERSION -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
pip install yt-dlp --upgrade
deactivate

# ── 7. Node.js backend dependencies ───────────────────────
echo "[7/9] Installing Node.js dependencies..."
cd $APP_DIR/backend
npm install --production

# ── 8. Build React frontend ───────────────────────────────
echo "[8/9] Building React frontend..."
cd $APP_DIR/frontend
npm install
npm run build

# ── 9. Systemd services + Nginx ───────────────────────────
echo "[9/9] Configuring systemd & Nginx..."

# Fix permissions
chown -R www-data:www-data $APP_DIR
mkdir -p /var/www/kdownload/downloads
chown www-data:www-data /var/www/kdownload/downloads

# Install systemd services
cp $APP_DIR/deploy/kdownload-flask.service   /etc/systemd/system/
cp $APP_DIR/deploy/kdownload-backend.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable  kdownload-flask kdownload-backend
systemctl restart kdownload-flask kdownload-backend

# Install Nginx config
cp $APP_DIR/deploy/nginx.conf /etc/nginx/sites-available/kdownload
ln -sf /etc/nginx/sites-available/kdownload /etc/nginx/sites-enabled/kdownload
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl restart nginx

# Firewall
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable

echo ""
echo "✅ Deploy complete!"
echo "   App running at: http://${DOMAIN}"
echo "   Flask (Python): http://127.0.0.1:5000  (internal)"
echo "   Node backend:   http://127.0.0.1:4000  (internal)"
echo ""
echo "   Useful commands:"
echo "   sudo systemctl status kdownload-flask"
echo "   sudo systemctl status kdownload-backend"
echo "   sudo journalctl -u kdownload-flask -f"
echo "   sudo journalctl -u kdownload-backend -f"
