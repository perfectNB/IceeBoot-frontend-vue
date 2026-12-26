#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
node --test tests/*.test.cjs
npx --no-install eslint src --max-warnings 0
npm run build
