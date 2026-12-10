# Dredd Transactions

Dredd Transactions turns an OpenAPI 3.0, 3.1 or 3.2 description into _HTTP
transactions_: request and expected-response pairs that
[Dredd][dredd] sends to an API and checks.

This package is part of the [stacklych/dredd](https://github.com/stacklych/dredd)
monorepo, a maintained fork of the archived Apiary Dredd.

## Installation

```
npm install @stacklych/dredd-transactions
```

Requires Node.js 22.22.2 or later. The package is an ES module.

## Usage

```javascript
import { parse, compile } from '@stacklych/dredd-transactions';

parse(source, (error, { mediaType, apiElements }) => {
  const { transactions, annotations } = compile(mediaType, apiElements, './openapi.yaml');
});
```

`source` is the description as a string, in YAML or JSON. `parse()` calls back
synchronously and does not throw on a bad document: problems become
annotations. The third argument of `compile()` is the file name used in
transaction origins.

## How it works

| Step | What happens |
|---|---|
| Read | YAML or JSON is read with the [`yaml`](https://eemeli.org/yaml/) package, keeping line and column numbers. A syntax error becomes an `error` annotation. |
| Check (3.0) | OpenAPI 3.0 documents are checked against the official OpenAPI 3.0 JSON Schema. A missing required property is an `error`; any other problem (an unknown key, a wrong type) is a `warning`. |
| Convert (3.0) | 3.0 schemas are rewritten into the 3.1 form: `nullable`, boolean `exclusiveMinimum`/`exclusiveMaximum`, keywords next to `$ref` dropped. |
| Compile | One compiler for all three versions turns each operation, request media type and response media type into a transaction. |

Any other document (OpenAPI 2.0/Swagger, API Blueprint, an unknown `openapi`
version) gives one `error` annotation: `Unrecognized API description format`.

## What is supported

- Parameters (path, query, header, cookie) with a value from `example`, the
  first `examples` entry, or the schema's `example`, `default`, `const` or first
  `enum` value. An operation parameter replaces a path-level parameter with the
  same `name` and `in`. A required parameter without a value is an `error`, and
  its operation produces no transactions.
- Path `simple`, `label` and `matrix`; query `form`, `spaceDelimited`,
  `pipeDelimited` and `deepObject`; arrays, objects and `explode`.
- Request bodies for each media type, from an explicit example or a value built
  from the schema; `application/x-www-form-urlencoded` objects are form-encoded.
- Responses for each media type, each transaction sending a matching `Accept`
  header. Response headers are expected only when `required: true`. Status
  ranges such as `2XX` are reported and skipped. A `default` response is tested
  as `200` against its own schema.
- Local `$ref` values. In 3.1/3.2, keywords next to a `$ref` apply too.
- Response schemas for JSON media types (`application/json`, `+json`), with the
  dialect the document declares (`$schema`, then `jsonSchemaDialect`, then the
  OpenAPI 3.1 dialect).
- OpenAPI 3.2: the `query` method, `additionalOperations`, and
  `in: querystring` parameters. Streaming media (`itemSchema`,
  `text/event-stream`) is reported with a warning and not validated as a stream.

Not covered yet: external references, callbacks, links, webhooks, multipart
encoding objects.

### OpenAPI 3.0 specifics

- A property that is `required` and `writeOnly` is not required in responses.
- `nullable: true` also allows `null` in an `enum`, and in a schema with no
  `type` (for example only `allOf` or `$ref`).
- Transaction names use summaries (see [Transaction names][names]); 3.1 and 3.2
  names use the path and method.
- A `{name}` in the path with no declared parameter is a `warning`, and the
  operation is skipped; in 3.1/3.2 it is an `error`.

## Data structures

### Parse result

| Field | Type | Meaning |
|---|---|---|
| `mediaType` | string | Always `application/vnd.oai.openapi` |
| `apiElements.annotations` | array of [Annotation](#annotation) | Problems found while reading and checking |
| `apiElements.openapi` | object or `undefined` | The document to compile; `undefined` when it could not be read |

`apiElements` keeps its historical name; it is a plain object, not API Elements.

### Compile result

| Field | Type | Meaning |
|---|---|---|
| `mediaType` | string | As above |
| `transactions` | array of [Transaction](#transaction) | The compiled transactions |
| `annotations` | array of [Annotation](#annotation) | Parse annotations first, then compiler ones |

### Transaction

| Field | Type | Meaning |
|---|---|---|
| `name` | string | Unique name used by hooks and `--only`, e.g. `My API > /items > GET > 200 > application/json` |
| `origin` | object | The parts of the name: `filename`, `apiName`, `resourceGroupName` (always empty), `resourceName`, `actionName`, `exampleName` |
| `request.method` | string | HTTP method |
| `request.uri` | string | Path and query, parameters filled in |
| `request.headers` | array of `{ name, value }` | In order, original casing |
| `request.body` | string | Request body, or `''` |
| `response.status` | string | Expected status code |
| `response.headers` | array of `{ name, value }` | Expected headers |
| `response.body` | string, optional | Example body |
| `response.schema` | string, optional | JSON Schema of the body, as a JSON string |

### Annotation

| Field | Type | Meaning |
|---|---|---|
| `type` | `error` or `warning` | Dredd stops on any `error` |
| `component` | `apiDescriptionParser`, `parametersValidation` or `uriTemplateExpansion` | Where it came from |
| `message` | string | Human-readable text |
| `location` | `[[line, column], [line, column]]` or `null` | 1-based start and end (end exclusive), when known |
| `name`, `origin` | string, object | On compiler annotations (`parametersValidation`, `uriTemplateExpansion`): the operation it is about |

## Development

```
yarn workspace @stacklych/dredd-transactions test
```

Every tracked OpenAPI 3.0 document in the repository is compiled and compared
with `test/fixtures/openapi30-golden/snapshot.json`. After an intended change
to 3.0 output, run `node scripts/update-openapi30-snapshot.mjs` and review the
diff.

[dredd]: https://stacklych.github.io/dredd/
[names]: https://stacklych.github.io/dredd/hooks/index.html#transaction-names
