#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="/usr/local/bin:/opt/homebrew/bin:$HOME/.local/bin:$PATH"
url=http://127.0.0.1:7791
if ! curl -sf "$url/" | grep -q 'Sweatshop'; then
  nohup node server.js </dev/null > /dev/null 2>&1 &
  sleep 1
fi
open "$url/"
