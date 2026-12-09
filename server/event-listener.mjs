import { EventEmitter } from "node:events";
import pg from "pg";

export function listenForEvents(connectionString) {
  const events = new EventEmitter().setMaxListeners(0);
  let client,
    retry,
    stopped = false;
  async function connect() {
    if (stopped) return;
    const current = new pg.Client({
      connectionString,
      connectionTimeoutMillis: 5000,
    });
    client = current;
    let disconnected = false;
    function reconnect() {
      if (disconnected) return;
      disconnected = true;
      void current.end().catch(() => {});
      if (!stopped) retry = setTimeout(connect, 5000).unref();
    }
    current.on("error", reconnect);
    current.on("end", reconnect);
    current.on("notification", (message) => events.emit(message.payload));
    try {
      await current.connect();
      await current.query("LISTEN relay_events");
    } catch {
      reconnect();
    }
  }
  void connect();
  return {
    subscribe(workspace, callback) {
      events.on(workspace, callback);
      return () => events.off(workspace, callback);
    },
    close() {
      stopped = true;
      clearTimeout(retry);
      void client?.end().catch(() => {});
    },
  };
}
