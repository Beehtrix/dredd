// OpenAPI 3.0 support on the in-house compiler (#190).
//
// `upgradeOpenAPI30()` returns a copy of a 3.0 document in which every Schema
// Object is rewritten into the JSON Schema 2020-12 form the 3.1/3.2 compiler
// (compile/openapi31.js) works with. Everything else in 3.0 (paths,
// parameters, media types, headers, examples) is already shaped as in 3.1, so
// the compiler can take the result as is.
//
// What changes, per OpenAPI 3.0.3 "Schema Object":
// - `nullable: true` allows null: "null" joins `type`, joins `enum` when there
//   is one, and a schema without `type` (e.g. only `allOf`/`oneOf`/`$ref`)
//   becomes `anyOf: [<schema>, {type: "null"}]` (#183);
// - boolean `exclusiveMinimum`/`exclusiveMaximum` become numeric bounds;
// - keywords next to `$ref` are ignored in 3.0, so they are dropped (except
//   `nullable`, handled above).
//
// `stripWriteOnlyFromRequired()` applies the 3.0 rule that a property that is
// both required and writeOnly is required in requests only (#182).

/* eslint-disable no-param-reassign */

const SCHEMA_KEYWORDS_SINGLE = [
  'items', 'not', 'additionalProperties', 'additionalItems', 'contains',
  'propertyNames', 'if', 'then', 'else',
];
const SCHEMA_KEYWORDS_ARRAY = ['allOf', 'anyOf', 'oneOf', 'prefixItems'];
const SCHEMA_KEYWORDS_MAP = ['properties', 'patternProperties', '$defs', 'definitions'];

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function convertExclusiveBound(schema, exclusiveKey, boundKey) {
  if (typeof schema[exclusiveKey] !== 'boolean') {
    return;
  }
  if (schema[exclusiveKey] === true && typeof schema[boundKey] === 'number') {
    schema[exclusiveKey] = schema[boundKey];
    delete schema[boundKey];
  } else {
    delete schema[exclusiveKey];
  }
}

// Converts one Schema Object (and the schemas nested in it) in place. Returns
// the converted schema, which may be a new object (the `anyOf` wrapper).
function convertSchema(schema) {
  if (!isObject(schema)) {
    return schema;
  }

  const nullable = schema.nullable === true;
  delete schema.nullable;

  if (typeof schema.$ref === 'string') {
    Object.keys(schema).forEach((key) => {
      if (key !== '$ref') { delete schema[key]; }
    });
    return nullable ? { anyOf: [schema, { type: 'null' }] } : schema;
  }

  convertExclusiveBound(schema, 'exclusiveMinimum', 'minimum');
  convertExclusiveBound(schema, 'exclusiveMaximum', 'maximum');

  SCHEMA_KEYWORDS_SINGLE.forEach((keyword) => {
    if (isObject(schema[keyword])) {
      schema[keyword] = convertSchema(schema[keyword]);
    }
  });
  SCHEMA_KEYWORDS_ARRAY.forEach((keyword) => {
    if (Array.isArray(schema[keyword])) {
      schema[keyword] = schema[keyword].map(convertSchema);
    }
  });
  SCHEMA_KEYWORDS_MAP.forEach((keyword) => {
    if (isObject(schema[keyword])) {
      Object.keys(schema[keyword]).forEach((name) => {
        schema[keyword][name] = convertSchema(schema[keyword][name]);
      });
    }
  });

  if (!nullable) {
    return schema;
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(null)) {
    schema.enum.push(null);
  }
  if (typeof schema.type === 'string') {
    schema.type = [schema.type, 'null'];
    return schema;
  }
  if (Array.isArray(schema.type)) {
    if (!schema.type.includes('null')) { schema.type.push('null'); }
    return schema;
  }
  return { anyOf: [schema, { type: 'null' }] };
}

// Walks the document and converts every value found under a `schema` key
// (Parameter, Header and Media Type Objects). Schemas nested inside those are
// converted by convertSchema itself, so the walk does not descend into them.
// Examples and extensions are data, not schemas, so the walk skips them.
// (Not `default`: under `responses` it is a Response Object.)
const NOT_SCHEMA_CONTAINERS = ['example', 'examples'];

function convertSchemasIn(node, seen) {
  if (!node || typeof node !== 'object' || seen.has(node)) {
    return;
  }
  seen.add(node);
  if (Array.isArray(node)) {
    node.forEach((item) => convertSchemasIn(item, seen));
    return;
  }
  Object.keys(node).forEach((key) => {
    if (NOT_SCHEMA_CONTAINERS.includes(key) || key.startsWith('x-')) {
      return;
    }
    if (key === 'schema' && isObject(node[key])) {
      node[key] = convertSchema(node[key]);
    } else {
      convertSchemasIn(node[key], seen);
    }
  });
}

export function upgradeOpenAPI30(document) {
  const upgraded = structuredClone(document);
  const seen = new Set();
  const schemas = isObject(upgraded.components) && upgraded.components.schemas;
  if (isObject(schemas)) {
    Object.keys(schemas).forEach((name) => {
      schemas[name] = convertSchema(schemas[name]);
    });
    seen.add(schemas); // already converted
  }
  convertSchemasIn(upgraded, seen);
  return upgraded;
}

// Removes writeOnly properties from `required`, throughout an already
// dereferenced (cloned) response schema. Mutates and returns the schema.
export function stripWriteOnlyFromRequired(schema, seen = new Set()) {
  if (!schema || typeof schema !== 'object' || seen.has(schema)) {
    return schema;
  }
  seen.add(schema);
  if (Array.isArray(schema)) {
    schema.forEach((item) => stripWriteOnlyFromRequired(item, seen));
    return schema;
  }
  if (Array.isArray(schema.required) && isObject(schema.properties)) {
    schema.required = schema.required.filter((name) => !(
      isObject(schema.properties[name]) && schema.properties[name].writeOnly === true
    ));
    if (!schema.required.length) { delete schema.required; }
  }
  Object.keys(schema).forEach((key) => stripWriteOnlyFromRequired(schema[key], seen));
  return schema;
}

// Exposed only for unit tests.
export { convertSchema as _convertSchema };
