#!/bin/sh
echo "Updating yt-dlp (nightly)..."
pip install --break-system-packages -U "yt-dlp[default] @ https://github.com/yt-dlp/yt-dlp/archive/master.tar.gz" 2>&1 | tail -3
echo "yt-dlp version: $(yt-dlp --version)"
echo "node version: $(node --version)"

if [ -n "$YT_COOKIES" ]; then
  echo "$YT_COOKIES" > /app/cookies.txt
  echo "Cookies file written ($(wc -l < /app/cookies.txt) lines)"
fi

exec node index.js
