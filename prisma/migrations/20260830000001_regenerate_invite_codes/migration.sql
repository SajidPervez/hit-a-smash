-- Use cryptographic 128-bit invite codes for every existing club.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

UPDATE "Club"
SET "inviteCode" = upper(encode(gen_random_bytes(16), 'hex'));
