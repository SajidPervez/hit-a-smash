import { prisma } from "@/lib/prisma";

/**
 * Password signup does not verify the email, so anyone can register a password
 * account for someone else's address. If that person later signs in with
 * Google or a magic link, they must not land inside the account the other
 * party controls.
 *
 * Call this when someone has just PROVEN they control `user`'s email (Google's
 * verified email, a clicked magic link). If the account was never verified and
 * still has a password, that password was set by whoever created the account
 * without proving the address, so it is cleared and every existing session is
 * ended: the legitimate owner gets a clean account and the creator is locked
 * out. They can set a password again through "forgot password".
 *
 * Accounts that existed before verification shipped were backfilled as
 * verified, so this never touches them.
 */
export async function confirmEmailOwnership(user: {
  id: string;
  emailVerifiedAt: Date | null;
  passwordHash: string | null;
}): Promise<void> {
  if (user.emailVerifiedAt) return;

  if (user.passwordHash) {
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: new Date(), passwordHash: null },
      }),
      prisma.session.deleteMany({ where: { userId: user.id } }),
    ]);
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerifiedAt: new Date() },
  });
}
