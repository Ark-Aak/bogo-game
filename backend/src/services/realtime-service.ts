import type { GameEventPayload } from '../types.js';

type Client = {
  id: string;
  connection: {
    send: (data: string) => void;
    close: (code?: number, data?: string) => void;
    on: (event: string, listener: () => void) => void;
    readyState?: number;
  };
};

const clients = new Map<string, Client>();

export function registerRealtimeClient(clientId: string, connection: Client['connection']) {
  clients.set(clientId, { id: clientId, connection });

  const cleanup = () => {
    clients.delete(clientId);
  };

  connection.on('close', cleanup);
}

export async function broadcastGameEvent(event: GameEventPayload) {
  const message = JSON.stringify(event);
  const staleClientIds: string[] = [];

  await Promise.all(
    Array.from(clients.values()).map(async (client) => {
      try {
        if (client.connection.readyState !== undefined && client.connection.readyState !== 1) {
          staleClientIds.push(client.id);
          return;
        }
        client.connection.send(message);
      } catch {
        staleClientIds.push(client.id);
      }
    })
  );

  for (const clientId of staleClientIds) {
    clients.delete(clientId);
  }
}
