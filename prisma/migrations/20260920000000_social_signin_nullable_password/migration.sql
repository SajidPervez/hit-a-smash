-- Social sign-in (Google/Facebook): users created via OAuth have no
-- password, so the hash column becomes nullable.
ALTER TABLE "User" ALTER COLUMN "passwordHash" DROP NOT NULL;
