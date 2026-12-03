#!/bin/bash
# Runs once, only when the data volume is empty. One database per service.
set -e
for db in auth_db products_db cart_db order_db payment_db; do
  echo "Creating database: $db"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres -c "CREATE DATABASE $db;"
done
