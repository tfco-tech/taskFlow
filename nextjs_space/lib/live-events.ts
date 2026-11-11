export type LiveTopic =
  | 'notification'
  | 'tasks'
  | 'task'
  | 'stats'
  | 'users'
  | 'departments'
  | 'org'
  | 'products'
  | 'news'
  | 'offers'
  | 'offer';

export type LiveEvent = {
  topic: LiveTopic;
  /** If set, only these users receive the event. Otherwise broadcast to all connected users. */
  userIds?: string[];
  taskId?: string;
  actorId?: string;
  at: number;
};

type Client = {
  userId: string;
  send: (event: LiveEvent) => void;
};

const globalKey = '__taskflow_live_hub__';

type HubState = {
  clients: Set<Client>;
};

function getState(): HubState {
  const g = globalThis as typeof globalThis & { [globalKey]?: HubState };
  if (!g[globalKey]) {
    g[globalKey] = { clients: new Set() };
  }
  return g[globalKey]!;
}

export function subscribeLive(userId: string, send: (event: LiveEvent) => void): () => void {
  const client: Client = { userId, send };
  const state = getState();
  state.clients.add(client);
  return () => {
    state.clients.delete(client);
  };
}

export function getLiveClientCount(): { connections: number; users: number } {
  const { clients } = getState();
  return { connections: clients.size, users: new Set([...clients].map((c) => c.userId)).size };
}

export function publishLive(event:Omit<LiveEvent, 'at'> & { at?: number }): void {
  const full: LiveEvent = { ...event, at: event.at ?? Date.now() };
  const state = getState();
  for (const client of state.clients) {
    if (full.userIds && full.userIds.length > 0 && !full.userIds.includes(client.userId)) {
      continue;
    }
    try {
      client.send(full);
    } catch {
      state.clients.delete(client);
    }
  }
}

/** Broadcast task-related UI refresh + targeted notification ping. */
export function publishTaskLive(opts: {
  taskId: string;
  actorId?: string;
  notifyUserIds?: string[];
}): void {
  publishLive({
    topic: 'tasks',
    actorId: opts.actorId,
    taskId: opts.taskId,
  });
  publishLive({
    topic: 'task',
    actorId: opts.actorId,
    taskId: opts.taskId,
  });
  publishLive({
    topic: 'stats',
    actorId: opts.actorId,
  });
  if (opts.notifyUserIds && opts.notifyUserIds.length > 0) {
    publishLive({
      topic: 'notification',
      userIds: opts.notifyUserIds,
      actorId: opts.actorId,
      taskId: opts.taskId,
    });
  }
}
