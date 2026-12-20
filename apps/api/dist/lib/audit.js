"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeAudit = writeAudit;
exports.diffFields = diffFields;
const prisma_1 = require("./prisma");
async function writeAudit(entry, db = prisma_1.prisma) {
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
function diffFields(before, after, fields) {
    const changes = {};
    for (const field of fields) {
        const a = before[field] ?? null;
        const b = after[field] ?? null;
        if (JSON.stringify(a) !== JSON.stringify(b))
            changes[field] = { from: a, to: b };
    }
    return changes;
}
