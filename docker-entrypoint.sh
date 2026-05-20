#!/bin/sh
set -e

# Run database migrations
npx drizzle-kit migrate

# Start the app
exec node build/index.js
