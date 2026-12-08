import { ConvexError } from "convex/values";

export type ChatWebhook = { type: "discord" | "slack"; url: string };

const ALLOWED: { type: ChatWebhook["type"]; hosts: string[]; path: string }[] = [
  { type: "discord", hosts: ["discord.com", "discordapp.com"], path: "/api/webhooks/" },
  { type: "slack", hosts: ["hooks.slack.com"], path: "/services/" },
];

/**
 * Accept only real Discord or Slack webhook links, so a user can't point
 * n8n at an internal address (server-side request forgery).
 */
export function parseChatWebhook(raw: string): ChatWebhook {
  const text = raw.trim();
  let u: URL;
  try {
    u = new URL(text);
  } catch {
    throw new ConvexError("That doesn't look like a link");
  }
  const match = ALLOWED.find((a) => a.hosts.includes(u.hostname) && u.pathname.startsWith(a.path));
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.search || u.hash || !match || text.length > 300) {
    throw new ConvexError("Paste a Discord or Slack webhook link (https://discord.com/api/webhooks/… or https://hooks.slack.com/services/…)");
  }
  return { type: match.type, url: u.toString() };
}
