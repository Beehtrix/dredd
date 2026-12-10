// Parses an OpenAPI 3.0, 3.1 or 3.2 description (YAML or JSON) for the
// compiler. All three versions go through the in-house compiler
// (compile/openapi31.js); 3.0 documents are first checked against the official
// OpenAPI 3.0 schema and have their schemas rewritten into the 3.1 form
// (compile/openapi30.js, #190).
//
// The callback receives `{ mediaType, apiElements }`. `apiElements` is kept as
// the name of the field Dredd passes to compile(); it is a plain object:
//
//   {
//     annotations: [{ type, component, message, location }],
//     openapi: { document, source, openapi30 } | undefined,
//   }

import YAML from 'yaml';

import { upgradeOpenAPI30 } from '../compile/openapi30.js';
import validateOpenAPI30 from './validateOpenAPI30.js';

const MEDIA_TYPE = 'application/vnd.oai.openapi';

function createLocator(yamlDocument, lineCounter) {
  const position = (offset) => {
    const { line, col } = lineCounter.linePos(offset);
    return [line, col];
  };
  return (path, key) => {
    try {
      let node = path.length ? yamlDocument.getIn(path, true) : yamlDocument.contents;
      if (key !== undefined && node && Array.isArray(node.items)) {
        const pair = node.items.find((item) => item.key && item.key.value === key);
        node = pair ? pair.key : node;
      }
      if (!node || !node.range) {
        return null;
      }
      return [position(node.range[0]), position(node.range[1])];
    } catch (e) {
      return null;
    }
  };
}

function parse(apiDescription, callback) {
  const annotations = [];
  const result = () => ({ mediaType: MEDIA_TYPE, apiElements: { annotations, openapi: undefined } });

  const lineCounter = new YAML.LineCounter();
  const yamlDocument = YAML.parseDocument(String(apiDescription), {
    lineCounter, prettyErrors: false, uniqueKeys: false,
  });

  if (yamlDocument.errors.length) {
    yamlDocument.errors.forEach((error) => {
      const [start, end] = error.pos || [];
      annotations.push({
        type: 'error',
        component: 'apiDescriptionParser',
        message: `YAML Syntax: ${error.message.split('\n')[0]}`,
        location: typeof start === 'number'
          ? [Object.values(lineCounter.linePos(start)), Object.values(lineCounter.linePos(end))]
          : null,
      });
    });
    callback(null, result());
    return;
  }

  const document = yamlDocument.toJS({ maxAliasCount: 1000 });
  const version = document && typeof document === 'object' ? document.openapi : undefined;
  const isOpenAPI30 = typeof version === 'string' && /^3\.0\.\d+(-.+)?$/.test(version);
  const isOpenAPI31 = typeof version === 'string' && /^3\.[12]\.\d+(-.+)?$/.test(version);

  if (!isOpenAPI30 && !isOpenAPI31) {
    annotations.push({
      type: 'error',
      component: 'apiDescriptionParser',
      message: 'Unrecognized API description format. '
        + 'Only OpenAPI 3.0, 3.1, and 3.2 descriptions are supported.',
      location: null,
    });
    callback(null, result());
    return;
  }

  if (isOpenAPI30) {
    annotations.push(...validateOpenAPI30(document, createLocator(yamlDocument, lineCounter)));
  }

  callback(null, {
    mediaType: MEDIA_TYPE,
    apiElements: {
      annotations,
      openapi: isOpenAPI30
        ? { document: upgradeOpenAPI30(document), source: apiDescription, openapi30: true }
        : { document, source: apiDescription },
    },
  });
}

export default parse;
