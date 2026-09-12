import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

const MAX_ATTEMPTS = 3;

export class RetryableTransactionConflictError extends Error {
  constructor() {
    super("Transaction serialization conflict");
    this.name = "RetryableTransactionConflictError";
  }
}

function hasPrismaCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

export function isSerializationConflict(error: unknown): boolean {
  return (
    error instanceof RetryableTransactionConflictError ||
    hasPrismaCode(error, "P2034")
  );
}

export function isUniqueConstraintConflict(error: unknown): boolean {
  return hasPrismaCode(error, "P2002");
}

export async function runSerializableTransaction<T>(
  callback: (tx: Prisma.TransactionClient) => Promise<T>,
  options: { timeout?: number } = {},
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      return await prisma.$transaction(callback, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        timeout: options.timeout,
      });
    } catch (error) {
      lastError = error;
      if (!isSerializationConflict(error) || attempt === MAX_ATTEMPTS - 1) {
        throw error;
      }
    }
  }

  throw lastError;
}
