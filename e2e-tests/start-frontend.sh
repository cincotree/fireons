#!/bin/bash
cd ../frontend
export NEXT_PUBLIC_API_BASE_URL=http://localhost:8020
export NEXT_DIST_DIR=.next-e2e
npm run build
cd "$NEXT_DIST_DIR"
exec python3 -m http.server 3020
