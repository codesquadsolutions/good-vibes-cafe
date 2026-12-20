"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishCafeEvent = publishCafeEvent;
exports.subscribeCafeEvents = subscribeCafeEvents;
const events_1 = require("events");
const bus = new events_1.EventEmitter();
bus.setMaxListeners(500);
/** In-process fan-out to admin SSE streams (single API instance). */
function publishCafeEvent(type, payload) {
    const event = { type, at: new Date().toISOString(), payload };
    bus.emit('cafe', event);
    return event;
}
function subscribeCafeEvents(listener) {
    bus.on('cafe', listener);
    return () => {
        bus.off('cafe', listener);
    };
}
