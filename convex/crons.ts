import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Retry notices that n8n didn't accept yet (backoff is per notice).
crons.interval("deliver notices", { minutes: 1 }, internal.outbox.deliver, {});

export default crons;
