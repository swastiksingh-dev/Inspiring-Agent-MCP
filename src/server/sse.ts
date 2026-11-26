import type { ServerResponse } from 'node:http';
import type { EventSink } from '../types.js';

/** Fire-and-forget SSE hub: one stream per client, heartbeat, no per-client state. */
export class EventHub implements EventSink {
  private readonly clients = new Set<ServerResponse>();
  private readonly heartbeat: ReturnType<typeof setInterval>;

  constructor() {
    this.heartbeat = setInterval(() => {
      for (const response of this.clients) {
        if (!response.writableEnded) response.write(': heartbeat\n\n');
      }
    }, 25_000);
    this.heartbeat.unref?.();
  }

  add(response: ServerResponse): void {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    response.write(': connected\n\n');
    this.clients.add(response);
    response.once('close', () => this.clients.delete(response));
  }

  emit(type: string, payload: Record<string, unknown>): void {
    const frame = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const response of this.clients) {
      if (response.writableEnded) {
        this.clients.delete(response);
        continue;
      }
      try {
        response.write(frame);
      } catch {
        this.clients.delete(response);
      }
    }
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const response of this.clients) response.end();
    this.clients.clear();
  }
}
