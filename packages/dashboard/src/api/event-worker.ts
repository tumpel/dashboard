import { serveEventPorts } from "./event-worker-ports.ts";

serveEventPorts(self, self.name);
