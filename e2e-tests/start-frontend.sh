#!/bin/bash
cd ../frontend
export NEXT_PUBLIC_API_BASE_URL=http://localhost:8020
export NEXT_DIST_DIR=.next-e2e
export NEXT_PUBLIC_ANALYTICS_KEY=phc_e2e_test_key
export NEXT_PUBLIC_ANALYTICS_HOST=https://analytics.e2e.test
npm run build
cd "$NEXT_DIST_DIR"
exec python3 -m http.server 3020
