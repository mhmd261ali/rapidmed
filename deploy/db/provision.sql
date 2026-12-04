\set ON_ERROR_STOP on

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_database
    WHERE datname = 'rapidmed-ota-db' AND pg_get_userbyid(datdba) <> 'rapidmed_app'
  ) THEN
    RAISE EXCEPTION 'rapidmed-ota-db already exists with a different owner';
  END IF;
END $$;

SELECT 'CREATE ROLE rapidmed_app LOGIN'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rapidmed_app')
\gexec

SELECT 'CREATE DATABASE "rapidmed-ota-db" OWNER rapidmed_app'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'rapidmed-ota-db')
\gexec

REVOKE CONNECT, TEMPORARY ON DATABASE "rapidmed-ota-db" FROM PUBLIC;
