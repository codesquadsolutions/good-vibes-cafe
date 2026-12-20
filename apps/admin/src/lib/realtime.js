import { useEffect, useRef, useState } from 'react';
import { API_BASE, getToken } from './api';

/**
 * One shared SSE connection to /api/admin/stream for the whole admin app.
 * EventSource can't send an Authorization header, so this reads a fetch stream.
 */
const listeners = new Set();
const statusListeners = new Set();
let controller = null;
let status = 'idle';
let retryTimer = null;
let attempt = 0;

function setStatus(next) {
  if (status === next) return;
  status = next;
  statusListeners.forEach((fn) => fn(next));
}

function dispatch(type, raw) {
  let payload = raw;
  try {
    payload = raw ? JSON.parse(raw) : null;
  } catch {
    /* keep raw string */
  }
  const event = payload && typeof payload === 'object' && payload.type ? payload : { type, payload };
  listeners.forEach((fn) => {
    try {
      fn(event);
    } catch (err) {
      console.error('[realtime] listener failed', err);
    }
  });
}

function scheduleReconnect() {
  if (!listeners.size) return;
  clearTimeout(retryTimer);
  const delay = Math.min(30000, 1000 * 2 ** Math.min(attempt, 5)) + Math.random() * 500;
  attempt += 1;
  retryTimer = setTimeout(connect, delay);
}

async function connect() {
  const token = getToken();
  if (!token || controller) return;
  const mine = new AbortController();
  controller = mine;
  setStatus('connecting');
  try {
    const res = await fetch(`${API_BASE}/api/admin/stream`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
      signal: mine.signal,
      cache: 'no-store',
    });
    if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() || '';
      for (const chunk of chunks) {
        let type = 'message';
        let data = '';
        for (const line of chunk.split('\n')) {
          if (line.startsWith('event:')) type = line.slice(6).trim();
          else if (line.startsWith('data:')) data += line.slice(5).trim();
        }
        if (type === 'connected') {
          attempt = 0;
          setStatus('live');
          dispatch('connected', data);
          continue;
        }
        if (data) dispatch(type, data);
      }
    }
  } catch {
    /* network drop or abort */
  }
  if (controller === mine) {
    controller = null;
    setStatus(listeners.size ? 'offline' : 'idle');
    scheduleReconnect();
  }
}

function disconnect() {
  clearTimeout(retryTimer);
  retryTimer = null;
  attempt = 0;
  if (controller) {
    const c = controller;
    controller = null;
    c.abort();
  }
  setStatus('idle');
}

/** Subscribe to every admin event. Returns an unsubscribe function. */
export function subscribeCafeEvents(fn) {
  listeners.add(fn);
  if (!controller) {
    clearTimeout(retryTimer);
    connect();
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size) disconnect();
  };
}

export function getRealtimeStatus() {
  return status;
}

export function useRealtimeStatus() {
  const [value, setValue] = useState(status);
  useEffect(() => {
    statusListeners.add(setValue);
    setValue(status);
    return () => statusListeners.delete(setValue);
  }, []);
  return value;
}

/** Calls `handler(event)` for live events whose type is in `types` (or all events if omitted). */
export function useCafeEvents(handler, types) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const key = types ? types.join('|') : '*';
  useEffect(() => {
    const allowed = types ? new Set(types) : null;
    return subscribeCafeEvents((event) => {
      if (!allowed || allowed.has(event.type)) handlerRef.current(event);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/**
 * Re-run `refresh` when a matching live event arrives (debounced), and keep a polling
 * fallback: `fastMs` while the stream is down, `slowMs` while it is live.
 */
export function useLiveRefresh(refresh, { types, fastMs = 5000, slowMs = 60000, debounceMs = 250 } = {}) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const live = useRealtimeStatus() === 'live';
  const debounceRef = useRef(null);

  useCafeEvents(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => refreshRef.current?.(), debounceMs);
  }, types);

  useEffect(() => {
    const interval = live ? slowMs : fastMs;
    if (!interval) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'hidden' && live) return;
      refreshRef.current?.();
    }, interval);
    return () => clearInterval(id);
  }, [live, fastMs, slowMs]);

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  return live;
}
