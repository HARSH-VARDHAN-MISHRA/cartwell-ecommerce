"""Waits for PostgreSQL, then makes the "shop" database if it is missing. Used by dev.ps1."""

import os
import time

import psycopg

for _ in range(60):
    try:
        connection = psycopg.connect(
            host=os.environ["POSTGRES_HOST"],
            port=os.environ["POSTGRES_PORT"],
            user=os.environ["POSTGRES_USER"],
            dbname="postgres",
            autocommit=True,
        )
        break
    except psycopg.OperationalError:
        time.sleep(0.5)
else:
    raise SystemExit("PostgreSQL did not start. See .local/logs/postgres.err.log")

if not connection.execute("SELECT 1 FROM pg_database WHERE datname = 'shop'").fetchone():
    connection.execute("CREATE DATABASE shop")
connection.close()
