"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serializeWaiterCall = serializeWaiterCall;
function serializeWaiterCall(call) {
    return {
        id: call.id,
        tableNumber: call.tableNumber,
        sessionCode: call.sessionCode,
        customerName: call.customerName,
        message: call.message,
        status: call.status.toLowerCase(),
        attendedAt: call.attendedAt?.toISOString() ?? null,
        attendedBy: call.attendedBy,
        cancelledAt: call.cancelledAt?.toISOString() ?? null,
        createdAt: call.createdAt.toISOString(),
    };
}
