# Arkiv MCP Server

A [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server that exposes Arkiv database chain querying capabilities to AI agents and applications.

## Features

- Query entities from Arkiv database chains (L3)
- Supports rich filtering with predicates (eq, neq, gt, gte, lt, lte, and, or, not)
- Filter by owner, creator, block number
- Pagination support with cursor
- Configurable return fields (attributes, metadata, payload)
- Defaults to Kaolin testnet

## Installation

```bash
# Navigate to arkiv-mcp directory
cd arkiv-mcp

# Install dependencies
npm install

# Build the project
npm run build

# Or use tsx for development
npm run dev
```

## Usage

### Start the server

```bash
# Using default Kaolin testnet
npm start

# With custom node URL
npm start -- --node-url https://your-arkiv-node.rpc

# Or with tsx for development
npm run dev -- --node-url https://your-arkiv-node.rpc
```

### Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `ARKIV_PRIVATE_KEY` | Private key (for future write operations) | No |
| `ARKIV_NODE_URL` | Alternative way to set node URL | No |

### Command Line Options

| Option | Description | Default |
|--------|-------------|---------|
| `--node-url <url>` | Arkiv node RPC URL | Kaolin testnet |
| `--help`, `-h` | Show help | - |

## MCP Tool

### `query_entities`

Query entities from an Arkiv database chain.

#### Parameters

| Parameter | Type | Description | Default |
|-----------|------|-------------|---------|
| `predicates` | string | JSON string of query predicates | - |
| `ownedBy` | string | Filter by owner address (0x...) | - |
| `createdBy` | string | Filter by creator address (0x...) | - |
| `limit` | number | Maximum number of entities to return | - |
| `cursor` | string | Cursor for pagination | - |
| `withAttributes` | boolean | Include attributes in results | true |
| `withMetadata` | boolean | Include metadata in results | true |
| `withPayload` | boolean | Include payload in results (base64) | true |
| `validAtBlock` | number | Query state at specific block | - |

#### Example Predicates

```json
// Simple equality
[{"type": "eq", "key": "category", "value": "documentation"}]

// And combination
[{"type": "and", "predicates": [
  {"type": "eq", "key": "category", "value": "documentation"},
  {"type": "eq", "key": "status", "value": "active"}
]}]

// Or combination
[{"type": "or", "predicates": [
  {"type": "eq", "key": "category", "value": "documentation"},
  {"type": "eq", "key": "category", "value": "tutorial"}
]}]

// Range query
[{"type": "gte", "key": "price", "value": 100}]

// Nested
[{"type": "and", "predicates": [
  {"type": "eq", "key": "category", "value": "documentation"},
  {"type": "or", "predicates": [
    {"type": "eq", "key": "status", "value": "active"},
    {"type": "eq", "key": "status", "value": "archived"}
  ]}
]}]
```

#### Response Format

```json
{
  "entities": [
    {
      "key": "0x...",
      "owner": "0x...",
      "creator": "0x...",
      "createdAt": "123456",
      "lastUpdatedAt": "123456",
      "expiresAt": "123456",
      "contentType": "application/json",
      "payload": "base64-encoded-payload",
      "attributes": {
        "category": "documentation",
        "version": "1.0"
      }
    }
  ],
  "hasNextPage": true,
  "cursor": "next-page-cursor",
  "count": 10
}
```

## Development

The server uses:
- [@arkiv-network/sdk](https://github.com/Arkiv-Network/arkiv-sdk-js) - Arkiv TypeScript SDK
- [@modelcontextprotocol/sdk](https://github.com/modelcontextprotocol/typescript-sdk) - MCP Server SDK

### Project Structure

```
arkiv-mcp/
├── src/
│   └── index.ts          # Main server implementation
├── package.json
├── tsconfig.json
└── README.md
```

## License

MIT
