// Checks an OpenAPI 3.0 document against the official OpenAPI 3.0 JSON Schema
// (via @apidevtools/openapi-schemas) and turns the problems into annotations
// with line and column numbers, in the style the API Elements parser used:
//
//   error:   'Info Object' is missing required property 'version'
//   warning: 'Operation Object' contains invalid key 'foo'
//
// A missing required property is an error, as it was with the API Elements
// parser; every other problem is a warning, so documents that used to run
// still run (#190).

import { createRequire } from 'module';

import Ajv from 'ajv';

const require = createRequire(import.meta.url);
const officialSchema = require('@apidevtools/openapi-schemas/schemas/v3.0/schema.json');

// Names used in messages, as the OpenAPI 3.0 specification names its objects.
const OBJECT_NAMES = {
  Info: 'Info Object',
  Contact: 'Contact Object',
  License: 'License Object',
  Server: 'Server Object',
  ServerVariable: 'Server Variable Object',
  Components: 'Components Object',
  Schema: 'Schema Object',
  Discriminator: 'Discriminator Object',
  XML: 'XML Object',
  Response: 'Response Object',
  MediaType: 'Media Type Object',
  Example: 'Example Object',
  Header: 'Header Object',
  Paths: 'Paths Object',
  PathItem: 'Path Item Object',
  Operation: 'Operation Object',
  Responses: 'Responses Object',
  SecurityRequirement: 'Security Requirement Object',
  Tag: 'Tag Object',
  ExternalDocumentation: 'External Documentation Object',
  Parameter: 'Parameter Object',
  RequestBody: 'Request Body Object',
  SecurityScheme: 'Security Scheme Object',
  OAuthFlows: 'OAuth Flows Object',
  OAuthFlow: 'OAuth Flow Object',
  Link: 'Link Object',
  Callback: 'Callback Object',
  Encoding: 'Encoding Object',
};

// The published schema is JSON Schema draft-04. Ajv's default dialect differs
// only in `id` (now `$id`) and boolean `exclusiveMinimum`, so convert those,
// and tag each definition with its name for the messages.
function prepareSchema() {
  const schema = structuredClone(officialSchema);
  schema.$id = schema.id;
  delete schema.id;
  delete schema.$schema;
  schema['x-object-name'] = 'OpenAPI Object';
  Object.keys(schema.definitions || {}).forEach((name) => {
    if (OBJECT_NAMES[name]) {
      schema.definitions[name]['x-object-name'] = OBJECT_NAMES[name];
    }
  });
  (function convert(node) {
    if (!node || typeof node !== 'object') { return; }
    if (node.exclusiveMinimum === true && typeof node.minimum === 'number') {
      node.exclusiveMinimum = node.minimum;
      delete node.minimum;
    }
    Object.values(node).forEach(convert);
  }(schema));
  return schema;
}

let validate;
function getValidator() {
  if (!validate) {
    const ajv = new Ajv({
      allErrors: true, strict: false, verbose: true, validateFormats: false,
    });
    validate = ajv.compile(prepareSchema());
  }
  return validate;
}

function decodePointer(pointer) {
  return pointer.split('/').slice(1)
    .map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'));
}

// Ajv reports, for a value that matches no branch of a `oneOf`, the errors of
// every branch plus the `oneOf` failure itself. Branch errors (and the
// Reference Object alternative) are noise; keep the errors that are not inside
// a branch, and a `oneOf` failure only where nothing more specific was found.
function selectErrors(errors) {
  const inBranch = (error) => /\/(oneOf|anyOf)\/\d+\//.test(error.schemaPath)
    || (error.parentSchema && error.parentSchema.required
      && error.parentSchema.required.length === 1
      && error.parentSchema.required[0] === '$ref');
  const specific = errors.filter((error) => !inBranch(error) && error.keyword !== 'oneOf');
  const covered = (path) => specific.some((error) => error.instancePath === path
    || error.instancePath.startsWith(`${path}/`));
  const deeper = (path, candidates) => candidates.some(
    (error) => error.instancePath.startsWith(`${path}/`)
  );
  const oneOfs = errors.filter((error) => error.keyword === 'oneOf'
    && !covered(error.instancePath));
  const seenOneOf = new Set();
  const general = oneOfs.filter((error) => {
    if (deeper(error.instancePath, oneOfs) || seenOneOf.has(error.instancePath)) {
      return false;
    }
    seenOneOf.add(error.instancePath);
    return true;
  });
  return specific.concat(general);
}

// Header and Parameter Objects share the `SchemaXORContent` rule; name the
// object by where it sits.
function nameFromPath(instancePath) {
  const segments = instancePath.split('/');
  const container = segments[segments.length - 2];
  if (container === 'headers') { return 'Header Object'; }
  if (container === 'parameters') { return 'Parameter Object'; }
  return undefined;
}

function describe(error) {
  if (/SchemaXORContent\/oneOf$/.test(error.schemaPath) && nameFromPath(error.instancePath)) {
    return {
      type: 'warning',
      message: `'${nameFromPath(error.instancePath)}' must have either 'schema' or 'content'`,
    };
  }
  const name = (error.parentSchema && error.parentSchema['x-object-name'])
    || `Value at '${error.instancePath || '/'}'`;
  const quoted = name.startsWith('Value') ? name : `'${name}'`;
  switch (error.keyword) {
    case 'required':
      return { type: 'error', message: `${quoted} is missing required property '${error.params.missingProperty}'` };
    case 'additionalProperties':
      return { type: 'warning', message: `${quoted} contains invalid key '${error.params.additionalProperty}'`, key: error.params.additionalProperty };
    case 'type':
      return { type: 'warning', message: `${quoted} is not ${/^[aeiou]/.test(error.params.type) ? 'an' : 'a'} ${error.params.type}` };
    case 'oneOf':
      return { type: 'warning', message: `${quoted} does not match any of its allowed forms` };
    default:
      return { type: 'warning', message: `${quoted}: ${error.message}` };
  }
}

// `locate(path, key)` returns [[line, column], [line, column]] (1-based, end
// exclusive) for the node at `path`, or for its `key` when given.
export default function validateOpenAPI30(document, locate) {
  const valid = getValidator()(document);
  if (valid) {
    return [];
  }
  const seen = new Set();
  return selectErrors(getValidator().errors).map((error) => {
    const { type, message, key } = describe(error);
    return {
      type,
      component: 'apiDescriptionParser',
      message,
      location: locate(decodePointer(error.instancePath), key),
    };
  }).filter((annotation) => {
    const id = `${annotation.type}|${annotation.message}|${JSON.stringify(annotation.location)}`;
    if (seen.has(id)) { return false; }
    seen.add(id);
    return true;
  });
}
