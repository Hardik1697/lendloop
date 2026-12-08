/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_chat from "../lib/chat.js";
import type * as lib_hmac from "../lib/hmac.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_rules from "../lib/rules.js";
import type * as n8n from "../n8n.js";
import type * as notices from "../notices.js";
import type * as outbox from "../outbox.js";
import type * as requests from "../requests.js";
import type * as seed from "../seed.js";
import type * as tools from "../tools.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  crons: typeof crons;
  http: typeof http;
  "lib/auth": typeof lib_auth;
  "lib/chat": typeof lib_chat;
  "lib/hmac": typeof lib_hmac;
  "lib/notify": typeof lib_notify;
  "lib/rules": typeof lib_rules;
  n8n: typeof n8n;
  notices: typeof notices;
  outbox: typeof outbox;
  requests: typeof requests;
  seed: typeof seed;
  tools: typeof tools;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
