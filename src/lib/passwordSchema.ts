import { z } from "zod";

/**
 * Password strength floor shared by signup and password reset: at least 8
 * characters with both letters and numbers. Symbols/spaces stay allowed —
 * the requirement is a minimum mix, not a restricted charset.
 */
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[a-zA-Z]/, "Password must include at least one letter")
  .regex(/[0-9]/, "Password must include at least one number");
