'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import type { LiveEvent, LiveTopic } from '@/lib/live-events';

type Listener = (event: LiveEvent) => void;

type LiveUpdatesContextValue = {
  subscribe: (listener: Listener) => () => void;
};

const LiveUpdatesContext = createContext<LiveUpdatesContextValue | null>(null);

export function LiveUpdatesProvider({ children }: { children: ReactNode }) {
  const listenersRef = useRef(new Set<Listener>());

  const subscribe = useCallback((listener: Listener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    let es: EventSource | null = null;
    let stopped = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const emit = (event: LiveEvent) => {
      listenersRef.current.forEach((listener) => {
        try {
          listener(event);
        } catch (e) {
          console.error('live listener failed', e);
        }
      });
    };

    const connect = () => {
      if (stopped) return;
      es = new EventSource('/api/live');

      es.onopen = () => {
        attempt = 0;
      };

      es.onmessage = (msg) => {
        try {
          const raw = JSON.parse(msg.data) as { topic?: unknown; at?: unknown };
          const topic = typeof raw.topic === 'string' ? raw.topic : '';
          if (!topic || topic === 'ping') return;
          emit({ ...(raw as object), topic, at: typeof raw.at === 'number' ? raw.at : Date.now() } as LiveEvent);
        } catch {
          // ignore malformed
        }
      };

      es.onerror = () => {
        es?.close();
        es = null;
        if (stopped) return;
        attempt += 1;
        const delay = Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5));
        retryTimer = setTimeout(connect, delay);
      };
    };

    connect();

    const onFocus = () => {
      emit({ topic: 'tasks', at: Date.now() });
      emit({ topic: 'notification', at: Date.now() });
      emit({ topic: 'stats', at: Date.now() });
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') onFocus();
    });

    return () => {
      stopped = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const value = useMemo(() => ({ subscribe }), [subscribe]);

  return <LiveUpdatesContext.Provider value={value}>{children}</LiveUpdatesContext.Provider>;
}

/**
 * Re-run `onEvent` when a matching live topic arrives.
 * Debounced to avoid stampedes when multiple events fire together.
 */
export function useLiveRefresh(
  topics: LiveTopic[],
  onEvent: (event: LiveEvent) => void,
  opts?: { taskId?: string; debounceMs?: number },
) {
  const ctx = useContext(LiveUpdatesContext);
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  });
  const topicsKey = topics.join(',');
  const taskId = opts?.taskId;
  const debounceMs = opts?.debounceMs ?? 300;

  useEffect(() => {
    if (!ctx) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pending: LiveEvent | null = null;

    const flush = () => {
      timer = null;
      if (!pending) return;
      const event = pending;
      pending = null;
      onEventRef.current(event);
    };

    return ctx.subscribe((event) => {
      if (!topics.includes(event.topic)) return;
      if (event.topic === 'task' && taskId && event.taskId && event.taskId !== taskId) return;
      pending = event;
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, debounceMs);
    });
  }, [ctx, topicsKey, taskId, debounceMs, topics]);
}
