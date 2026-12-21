import { EventEmitter } from 'events';

export type CafeEventType =
  | 'order.created'
  | 'order.updated'
  | 'session.updated'
  | 'bill.requested'
  | 'waiter.call'
  | 'waiter.updated'
  | 'menu.updated'
  | 'stock.low'
  | 'ordering.updated';

export type CafeEvent = {
  type: CafeEventType;
  at: string;
  payload?: unknown;
};

const bus = new EventEmitter();
bus.setMaxListeners(500);

/** In-process fan-out to admin SSE streams (single API instance). */
export function publishCafeEvent(type: CafeEventType, payload?: unknown) {
  const event: CafeEvent = { type, at: new Date().toISOString(), payload };
  bus.emit('cafe', event);
  return event;
}

export function subscribeCafeEvents(listener: (event: CafeEvent) => void) {
  bus.on('cafe', listener);
  return () => {
    bus.off('cafe', listener);
  };
}
