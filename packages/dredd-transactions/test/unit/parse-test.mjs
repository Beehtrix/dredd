import parse from '../../parse/index.js';

import { assert, fixtures } from '../support.mjs';

function parseSync(source) {
  let parsed;
  parse(source, (err, result) => {
    if (err) { throw err; }
    parsed = result;
  });
  return parsed;
}

const types = (annotations) => annotations.map((annotation) => annotation.type);

describe('parse()', () => {
  const reMediaType = /\w+\/[\w.+]+/;

  describe('when valid document gets correctly parsed', () => {
    fixtures('ordinary').forEachDescribe(({ apiDescription }) => {
      const { mediaType, apiElements } = parseSync(apiDescription);

      it('produces media type', () => {
        assert.match(mediaType, reMediaType);
      });
      it('produces no annotations', () => {
        assert.deepEqual(apiElements.annotations, []);
      });
      it('keeps the parsed document and its source', () => {
        assert.equal(apiElements.openapi.document.info.title, 'Action');
        assert.equal(apiElements.openapi.source, apiDescription);
        assert.isTrue(apiElements.openapi.openapi30);
      });
    });
  });

  describe('when invalid document causes error', () => {
    fixtures('parser-error').forEachDescribe(({ apiDescription }) => {
      const { mediaType, apiElements } = parseSync(apiDescription);

      it('produces media type', () => {
        assert.match(mediaType, reMediaType);
      });
      it('produces only error annotations', () => {
        assert.isNotEmpty(apiElements.annotations);
        assert.deepEqual(types(apiElements.annotations), apiElements.annotations.map(() => 'error'));
      });
      it('reports a YAML syntax error with a line number', () => {
        assert.match(apiElements.annotations[0].message, /^YAML Syntax: /);
        assert.isArray(apiElements.annotations[0].location);
        assert.isAbove(apiElements.annotations[0].location[0][0], 0);
      });
      it('produces no document', () => {
        assert.isUndefined(apiElements.openapi);
      });
    });
  });

  describe('when defective document causes warning', () => {
    fixtures('parser-warning').forEachDescribe(({ apiDescription }) => {
      const { apiElements } = parseSync(apiDescription);

      it('produces only warning annotations', () => {
        assert.isNotEmpty(apiElements.annotations);
        assert.deepEqual(types(apiElements.annotations), apiElements.annotations.map(() => 'warning'));
      });
      it('names the invalid key, at its line', () => {
        assert.equal(
          apiElements.annotations[0].message,
          "'Operation Object' contains invalid key 'foo'"
        );
        const line = apiDescription.split('\n').findIndex((text) => /^\s*foo:/.test(text)) + 1;
        assert.equal(apiElements.annotations[0].location[0][0], line);
      });
    });
  });

  describe('OpenAPI 3.0 structural checks (#190)', () => {
    const source = [
      'openapi: 3.0.0',
      'info: {title: Q}',
      'paths:',
      '  /a:',
      '    get:',
      '      foo: 1',
      '    post:',
      '      responses:',
      "        '200': {content: {application/json: {schema: {type: object}}}}",
    ].join('\n');
    const { annotations } = parseSync(source).apiElements;
    const messages = annotations.map((annotation) => `${annotation.type}: ${annotation.message}`);

    it('reports each missing required property as an error', () => {
      assert.includeMembers(messages, [
        "error: 'Info Object' is missing required property 'version'",
        "error: 'Operation Object' is missing required property 'responses'",
        "error: 'Response Object' is missing required property 'description'",
      ]);
    });
    it('reports an invalid key as a warning', () => {
      assert.include(messages, "warning: 'Operation Object' contains invalid key 'foo'");
    });
    it('gives the location of the object, 1-based, end exclusive', () => {
      const info = annotations.find((annotation) => annotation.message.includes("'version'"));
      assert.deepEqual(info.location, [[2, 7], [2, 17]]);
    });
    it('reports nothing else', () => {
      assert.lengthOf(annotations, 4);
    });
  });

  describe('JSON input', () => {
    const { apiElements } = parseSync(JSON.stringify({
      openapi: '3.0.3', info: { title: 'J', version: '1' }, paths: {},
    }));
    it('is parsed like YAML', () => {
      assert.deepEqual(apiElements.annotations, []);
      assert.equal(apiElements.openapi.document.info.title, 'J');
    });
  });

  describe('unsupported versions', () => {
    ['swagger: "2.0"\ninfo: {title: S, version: "1"}\npaths: {}', 'openapi: 4.0.0', 'just text'].forEach((source) => {
      it(`rejects ${JSON.stringify(source.split('\n')[0])}`, () => {
        const { apiElements } = parseSync(source);
        assert.lengthOf(apiElements.annotations, 1);
        assert.equal(apiElements.annotations[0].type, 'error');
        assert.match(apiElements.annotations[0].message, /^Unrecognized API description format/);
        assert.isUndefined(apiElements.openapi);
      });
    });
  });
});
