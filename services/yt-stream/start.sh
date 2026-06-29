#!/bin/sh
echo "Updating yt-dlp..."
pip install --break-system-packages -U yt-dlp 2>&1 | tail -1
echo "yt-dlp version: $(yt-dlp --version)"
exec node index.js
