# AGENTS.md — Arkiv MCP Server

Guidance for AI agents working on this codebase.

## What This Is

A query-only [Model Context Protocol](https://modelcontextprotocol.io/) server that exposes Arkiv database chain querying over stdio. It uses `@arkiv-network/sdk` with a `PublicClient` (no private key, no writes). The single exposed tool is `query_entities`.

## Project Structure

```
arkiv-mcp/
├── src/index.ts       # Everything: server setup, tool definitions, query execution
├── package.json
└── tsconfig.json
```

All logic lives in `src/index.ts`. No separate modules.

## Build & Run

```bash
npm install
npm run dev          # Run with tsx (no build step)
npm run build        # Compile to dist/
npm start            # Run compiled dist/index.js
```

TypeScript target is ES2022, module system is ESNext, `"type": "module"` in package.json.

## How Queries Work

The `query_entities` tool accepts a `filter` string and passes it directly to `client.query()` from the SDK:

```typescript
const result = await client.query(args.filter ?? "$all", {
  includeData: { attributes: true, payload: true, metadata: true },
  resultsPerPage: args.limit,
  cursor: args.cursor,
  atBlock: args.validAtBlock !== undefined ? BigInt(args.validAtBlock) : undefined,
});
```

`client.query()` sends the filter string as-is to the `arkiv_query` JSON-RPC method. No conversion layer. This is the same approach used by `data-explorer` (see `../data-explorer/components/explorer.tsx`).

The filter syntax is documented in `references/api-reference.md` in the installed skill. Key points:
- Operators: `=`, `!=`, `<`, `>`, `<=`, `>=`, `&&`, `||`, `!`, `~` (glob), `!~`
- Synthetic attributes: `$all`, `$owner`, `$creator`, `$key`
- String values are quoted: `status = "active"`
- Numeric values are unquoted: `score > 100`

## Entity Fields

The `Entity` class from the SDK has these fields (not the old names):

```typescript
key: Hex
owner: Hex | undefined
creator: Hex | undefined
createdAtBlock: bigint | undefined       // NOT createdAt
lastModifiedAtBlock: bigint | undefined  // NOT lastUpdatedAt
expiresAtBlock: bigint | undefined       // NOT expiresAt
contentType: MimeType | undefined
payload: Uint8Array | undefined
attributes: Attribute[]
```

Payload is returned as base64. For JSON content, use `entity.toJson()` or `Buffer.from(entity.payload).toString()` then `JSON.parse`.

## Pagination

`client.query()` returns `{ entities, cursor, blockNumber }`. There is no `hasNextPage()` method on this return type (that only exists on the `buildQuery()` result). Pagination: if `cursor` is present in the response, pass it back as `cursor` in the next call.

## Known Issues / TODOs

### 1. No `get_entity` tool

The SDK has `client.getEntity(key)` for fetching a single entity by key. Many workflows involve resolving a key from a query then fetching the full entity — add this tool.

### 2. Payload is opaque base64

For `application/json` content types, agents can't read the payload without decoding. Consider including a decoded `payloadJson` field when `contentType === "application/json"`.

### 3. stdout must stay clean

The MCP server communicates over stdio. Any `console.log()` in server code corrupts the transport. Always use `console.error()` for diagnostics.

## Architecture Decisions

- **Query-only by design**: Only `createPublicClient` is used. No wallet, no writes. Keep it that way.
- **Raw filter string**: The `filter` parameter maps 1:1 to the `arkiv_query` expression syntax. No intermediate JSON predicate format. This gives full operator coverage and stays in sync with the RPC without a conversion layer.
- **Single file**: `src/index.ts` handles everything. If adding more tools, consider splitting into `src/tools/query.ts`, `src/tools/getEntity.ts`.
- **Default chain**: Kaolin testnet via `kaolin.rpcUrls.default.http[0]` from the SDK. Override with `--node-url` or `ARKIV_NODE_URL`.

## Arkiv Concepts Relevant to This Code

- **Entities** are the unit of data. Every entity has: `key`, `owner` (mutable), `creator` (immutable), `payload` (raw bytes), `contentType`, `attributes` (typed key-value for querying), and `expiresAtBlock`.
- **Attributes** are either string or numeric. Numeric attributes support range queries; string attributes support equality and glob.
- **The shared database is public**: All Arkiv data is visible to everyone. Callers should filter by a `project` attribute to scope queries to their app's data.
- **`$owner` vs `$creator`**: `$owner` is the current controller (can change). `$creator` is immutable — use it to verify data came from a trusted source.

## Skill Reference

The `arkiv-best-practices` skill is installed at `.agents/skills/arkiv-best-practices/`. Key files:
- `SKILL.md` — Overview, core concepts, CRUD examples, all 14 best practices
- `references/sdk-reference.md` — Full SDK API: all PublicClient/WalletClient methods, query builder, ExpirationTime helpers
- `references/api-reference.md` — Raw `arkiv_query` JSON-RPC syntax, filter expression language, response format
- `references/advanced-patterns.md` — Schema validation, modeling list relationships
