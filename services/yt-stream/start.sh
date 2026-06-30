#!/bin/sh
echo "Updating yt-dlp (nightly)..."
pip install --break-system-packages -U "yt-dlp[default] @ https://github.com/yt-dlp/yt-dlp/archive/master.tar.gz" 2>&1 | tail -3
echo "yt-dlp version: $(yt-dlp --version)"
exec node index.js
