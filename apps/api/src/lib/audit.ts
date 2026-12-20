import { Prisma } from '@prisma/client';
import { prisma } from './prisma';

type Actor = { sub?: string; name?: string } | null | undefined;

export async function writeAudit(
  entry: {
    actor?: Actor;
    action: string;
    entity: string;
    entityId?: string | null;
    meta?: Prisma.InputJsonValue;
  },
  db: Prisma.TransactionClient = prisma,
) {
  return db.auditLog.create({
    data: {
      userId: entry.actor?.sub || null,
      userName: entry.actor?.name || null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId || null,
      meta: entry.meta ?? undefined,
    },
  });
}

/** Field-level before/after for the keys that actually changed. */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: string[],
) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const field of fields) {
    const a = before[field] ?? null;
    const b = after[field] ?? null;
    if (JSON.stringify(a) !== JSON.stringify(b)) changes[field] = { from: a, to: b };
  }
  return changes;
}
