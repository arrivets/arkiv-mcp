# AGENTS.md — Arkiv MCP Server

Guidance for AI agents working on this codebase.

## What This Is

A query-only [Model Context Protocol](https://modelcontextprotocol.io/) server that exposes Arkiv database chain querying over stdio. It uses `@arkiv-network/sdk` with a `PublicClient` (no private key, no writes). The single exposed tool is `query_entities`.

## Project Structure

```
arkiv-mcp/
├── src/index.ts       # Everything: server setup, tool definitions, query execution
├── package.json
├── tsconfig.json
└── .env.example
```

All logic lives in `src/index.ts`. No separate modules yet.

## Build & Run

```bash
npm install
npm run dev          # Run with tsx (no build step)
npm run build        # Compile to dist/
npm start            # Run compiled dist/index.js
```

TypeScript target is ES2022, module system is ESNext, `"type": "module"` in package.json.

## Known Issues / TODOs

### 1. `parsePredicates` is broken — the most critical bug

`parsePredicates` returns plain `JSON.parse()` output (plain JS objects), then passes them directly to `query.where()`. The SDK's `.where()` expects actual predicate instances returned by SDK functions (`eq()`, `gt()`, etc.), not raw JSON. The imported predicate functions (`eq`, `neq`, `gt`, etc.) are never called anywhere.

Two ways to fix:

**Option A — Convert JSON predicate tree to SDK calls (current README format):**
```typescript
// Recursively walk the JSON predicate tree and call SDK functions
function buildPredicate(node: any) {
  switch (node.type) {
    case 'eq':  return eq(node.key, node.value);
    case 'neq': return neq(node.key, node.value);
    case 'gt':  return gt(node.key, node.value);
    case 'gte': return gte(node.key, node.value);
    case 'lt':  return lt(node.key, node.value);
    case 'lte': return lte(node.key, node.value);
    case 'and': return and(...node.predicates.map(buildPredicate));
    case 'or':  return or(...node.predicates.map(buildPredicate));
    case 'not': return not(buildPredicate(node.predicate));
    default: throw new Error(`Unknown predicate type: ${node.type}`);
  }
}
```

**Option B — Replace `predicates` with a raw `filter` string parameter:**
The underlying `arkiv_query` RPC takes a filter expression string like `"type = \"note\" && status = \"active\""`. If the SDK's query builder exposes a `.rawFilter(string)` method, use that. This is simpler for AI agents to construct. Check the SDK surface for this option.

### 2. Unused imports

`ArkivRpcSchema` (imported from `@arkiv-network/sdk/types`) is never used. `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `and`, `or`, `not` are imported but not called (consequence of bug #1).

### 3. Dead code in `initializeServer`

```typescript
const privateKey = process.env.ARKIV_PRIVATE_KEY;
if (privateKey) {
  console.log("Private key loaded from ARKIV_PRIVATE_KEY");
}
```

This is a no-op and logs to stdout, which corrupts MCP stdio transport. Either remove it or log to stderr: `console.error(...)`.

### 4. `getClient` cache logic is confusing

```typescript
if (!client || nodeUrl) { ... }
```

If `nodeUrl` is passed, it always creates a new client even if a cached one exists. The comment says "Get or create" but the behaviour is actually "always recreate if nodeUrl given". This is fine for current usage (called once at init) but will surprise future callers.

### 5. Missing `get_entity` tool

The SDK has `publicClient.getEntity(entityKey)` for fetching a single entity by key. Many real workflows — resolve a key from a query, then fetch the full entity — are blocked without this tool. Add it.

### 6. Payload is base64 and opaque to agents

The response returns `payload` as a base64-encoded string. For `application/json` content types, agents can't read it without decoding. Consider:
- Auto-decoding JSON payloads: if `contentType === 'application/json'`, include a decoded `payloadJson` field alongside the base64 raw.
- Or use `entity.toJson()` from the SDK when content type is JSON.

### 7. No stdout logging from server code

The MCP server communicates over stdio. Any `console.log()` in server code corrupts the protocol. Use `console.error()` for all debug/info output, or a file-based logger. Check all existing `console.log` calls.

## Architecture Decisions

- **Query-only by design**: Only `createPublicClient` is used, no `createWalletClient`. This is intentional — the MCP server is read-only. Keep it that way unless explicitly extending.
- **Defaults to Kaolin testnet**: The default RPC is `kaolin.rpcUrls.default.http[0]` from the SDK chains config. Override via `--node-url` or `ARKIV_NODE_URL` env var.
- **Single file**: `src/index.ts` handles everything. Acceptable for this scope. If adding more tools or predicate conversion logic, split into `src/query.ts` and `src/server.ts`.

## Arkiv Concepts Relevant to This Code

- **Entities** are the unit of data. Every entity has: `key` (unique identifier), `owner` (current controller, mutable), `creator` (original author, immutable), `payload` (raw bytes with a content type), `attributes` (typed key-value pairs for querying), and `expiresAt` (block number when it disappears).
- **Attributes** are either string or numeric. Numeric attributes support range queries (`gt`, `lt`, etc.); string attributes only support equality and glob matching.
- **The shared database is public**: All Arkiv data is visible to everyone. A `project` attribute should be used to namespace and filter entities per-app (see Best Practices #1 in the arkiv-best-practices skill).
- **`$owner` vs `$creator`**: Use `.ownedBy()` for current ownership checks; use `.createdBy()` to verify data provenance (immutable, tamper-proof).
- **Pagination**: `result.hasNextPage()` tells you if there's more data. The `cursor` from the response is passed back in the next query. `result.next()` is a convenience method that fetches the next page automatically.

## Skill Reference

The `arkiv-best-practices` skill is installed at `.agents/skills/arkiv-best-practices/`. Key files:
- `SKILL.md` — Overview, core concepts, CRUD examples, all 14 best practices
- `references/sdk-reference.md` — Full SDK API surface, all WalletClient/PublicClient methods, query builder API
- `references/api-reference.md` — Raw `arkiv_query` JSON-RPC syntax, filter expression language, response format
- `references/advanced-patterns.md` — Schema validation (zod/valibot), modeling list relationships

Read these before making changes to query logic.
