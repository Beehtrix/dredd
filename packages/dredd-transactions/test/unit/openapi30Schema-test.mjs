import { assert } from 'chai';

import parse from '../../parse/index.js';
import compile from '../../compile/index.js';
import { _convertSchema as normalizeSchema } from '../../compile/openapi30.js';

function compileSource(source, callback) {
  parse(source, (err, parseResult) => {
    if (err) {
      callback(err);
      return;
    }
    callback(
      null,
      compile(parseResult.mediaType, parseResult.apiElements, 'apiDescription.yaml')
    );
  });
}

describe('OpenAPI 3.0 schema augmentation', () => {
  describe('normalizeSchema()', () => {
    it('turns nullable: true into a JSON Schema null type', () => {
      assert.deepEqual(
        normalizeSchema({ type: 'string', nullable: true }),
        { type: ['string', 'null'] }
      );
    });

    it('drops nullable: false', () => {
      assert.deepEqual(
        normalizeSchema({ type: 'string', nullable: false }),
        { type: 'string' }
      );
    });

    it('turns a boolean exclusiveMinimum into a numeric bound', () => {
      assert.deepEqual(
        normalizeSchema({ type: 'integer', minimum: 1, exclusiveMinimum: true }),
        { type: 'integer', exclusiveMinimum: 1 }
      );
    });

    it('recurses into nested properties', () => {
      assert.deepEqual(
        normalizeSchema({
          type: 'object',
          properties: { a: { type: 'string', nullable: true } },
        }),
        { type: 'object', properties: { a: { type: ['string', 'null'] } } }
      );
    });
  });

  describe('compile() with an OpenAPI 3.0 document', () => {
    it('attaches a response schema for a typed response', (done) => {
      const source = [
        'openapi: "3.0.3"',
        'info: {title: API, version: "1"}',
        'paths:',
        '  /x:',
        '    get:',
        '      responses:',
        '        "200":',
        '          description: ok',
        '          content:',
        '            application/json:',
        '              schema: {type: object, properties: {n: {type: integer}}}',
      ].join('\n');

      compileSource(source, (err, result) => {
        if (err) {
          done(err);
          return;
        }
        const { schema } = result.transactions[0].response;
        assert.isString(schema);
        const parsed = JSON.parse(schema);
        assert.propertyVal(parsed, 'type', 'object');
        assert.propertyVal(parsed.properties.n, 'type', 'integer');
        done();
      });
    });

    it('does not attach a schema for an example-only response', (done) => {
      const source = [
        'openapi: "3.0.3"',
        'info: {title: API, version: "1"}',
        'paths:',
        '  /x:',
        '    get:',
        '      responses:',
        '        "200":',
        '          description: ok',
        '          content:',
        '            application/json:',
        '              example: {n: 1}',
      ].join('\n');

      compileSource(source, (err, result) => {
        if (err) {
          done(err);
          return;
        }
        assert.isUndefined(result.transactions[0].response.schema);
        done();
      });
    });

    it('terminates on a self-referential schema instead of overflowing the stack', (done) => {
      const source = [
        'openapi: "3.0.3"',
        'info: {title: API, version: "1"}',
        'components:',
        '  schemas:',
        '    Node:',
        '      type: object',
        '      properties:',
        '        value: {type: string}',
        '        next: {$ref: "#/components/schemas/Node"}',
        'paths:',
        '  /nodes:',
        '    get:',
        '      responses:',
        '        "200":',
        '          description: ok',
        '          content:',
        '            application/json:',
        '              schema: {$ref: "#/components/schemas/Node"}',
      ].join('\n');

      compileSource(source, (err, result) => {
        if (err) {
          done(err);
          return;
        }
        const parsed = JSON.parse(result.transactions[0].response.schema);
        assert.propertyVal(parsed.properties.value, 'type', 'string');
        assert.deepEqual(parsed.properties.next, {});
        done();
      });
    });
  });

  // Same document compiled through both compile paths (3.0 adapter and the
  // in-house 3.1/3.2 compiler) must attach the same response schemas.
  ['3.0.3', '3.1.0'].forEach((version) => {
    describe(`compile() response schemas, OpenAPI ${version}`, () => {
      const source = [
        `openapi: "${version}"`,
        'info: {title: API, version: "1"}',
        'paths:',
        '  /things/{id}:',
        '    summary: Things',
        '    parameters:',
        '      - {name: id, in: path, required: true, example: "1", schema: {type: string}}',
        '    get:',
        '      parameters:',
        '        - {name: q, in: query, example: a, schema: {type: string}}',
        '      responses:',
        '        "200":',
        '          description: ok',
        '          content:',
        '            application/json:',
        '              schema: {type: object, required: [id]}',
        '              example: {id: 1}',
        '            application/problem+json:',
        '              schema: {type: object}',
        '              example: {}',
        '            text/plain:',
        '              schema: {type: string}',
        '              example: hello',
        '            application/xml:',
        '              schema: {type: object}',
        '              example: "<a/>"',
      ].join('\n');

      let schemas;
      before((done) => {
        compileSource(source, (err, result) => {
          if (err) {
            done(err);
            return;
          }
          schemas = {};
          result.transactions.forEach((transaction) => {
            const contentType = transaction.response.headers
              .find((header) => header.name.toLowerCase() === 'content-type').value;
            schemas[contentType] = transaction.response.schema;
          });
          done();
        });
      });

      it('attaches the schema when the Path Item has a summary', () => {
        assert.deepInclude(JSON.parse(schemas['application/json']), { required: ['id'] });
      });

      it('attaches the schema to a +json media type', () => {
        assert.isString(schemas['application/problem+json']);
      });

      it('does not attach a schema to text/plain', () => {
        assert.isUndefined(schemas['text/plain']);
      });

      it('does not attach a schema to application/xml', () => {
        assert.isUndefined(schemas['application/xml']);
      });
    });
  });
});

describe('$ref sibling keywords in response schemas', () => {
  const source = (version) => [
    `openapi: "${version}"`,
    'info: {title: API, version: "1"}',
    'components:',
    '  schemas:',
    '    Pet: {type: object, properties: {name: {type: string}}}',
    'paths:',
    '  /pet:',
    '    get:',
    '      responses:',
    '        "200":',
    '          description: ok',
    '          content:',
    '            application/json:',
    '              schema: {$ref: "#/components/schemas/Pet", required: [name]}',
  ].join('\n');

  const compileSchema = (version) => new Promise((resolve, reject) => {
    compileSource(source(version), (err, result) => {
      if (err) { reject(err); return; }
      resolve(JSON.parse(result.transactions[0].response.schema));
    });
  });

  it('keeps keywords next to $ref in OpenAPI 3.1 (JSON Schema 2020-12)', async () => {
    const schema = await compileSchema('3.1.0');
    assert.deepEqual(schema.required, ['name']);
    assert.deepEqual(schema.allOf, [{ type: 'object', properties: { name: { type: 'string' } } }]);
  });

  it('ignores keywords next to $ref in OpenAPI 3.0, as the 3.0 spec requires', async () => {
    const schema = await compileSchema('3.0.3');
    assert.notProperty(schema, 'required');
    assert.propertyVal(schema, 'type', 'object');
  });
});

describe('OpenAPI 3.0 rules on the in-house compiler (#182, #183, #184)', () => {
  const compileYaml = (lines) => new Promise((resolve, reject) => {
    compileSource(['openapi: 3.0.3', 'info: {title: API, version: "1"}', ...lines].join('\n'), (err, result) => {
      if (err) { reject(err); return; }
      resolve(result);
    });
  });
  const schemaOf = (transaction) => JSON.parse(transaction.response.schema);

  it('does not require a writeOnly property in a response (#182)', async () => {
    const result = await compileYaml([
      'paths:',
      '  /u:',
      '    get:',
      '      responses:',
      '        "200":',
      '          description: ok',
      '          content:',
      '            application/json:',
      '              schema:',
      '                type: object',
      '                required: [name, password]',
      '                properties:',
      '                  name: {type: string}',
      '                  password: {type: string, writeOnly: true}',
    ]);
    assert.deepEqual(schemaOf(result.transactions[0]).required, ['name']);
  });

  it('allows null in a nullable enum (#183)', () => {
    assert.deepEqual(
      normalizeSchema({ type: 'string', nullable: true, enum: ['a', 'b'] }),
      { type: ['string', 'null'], enum: ['a', 'b', null] }
    );
  });

  it('allows null in a nullable schema without type (#183)', () => {
    assert.deepEqual(
      normalizeSchema({ nullable: true, allOf: [{ $ref: '#/components/schemas/U' }] }),
      { anyOf: [{ allOf: [{ $ref: '#/components/schemas/U' }] }, { type: 'null' }] }
    );
    assert.deepEqual(
      normalizeSchema({ $ref: '#/components/schemas/U', nullable: true, description: 'x' }),
      { anyOf: [{ $ref: '#/components/schemas/U' }, { type: 'null' }] }
    );
  });

  it('validates a default response against its own schema (#184)', async () => {
    const result = await compileYaml([
      'paths:',
      '  /p:',
      '    get:',
      '      responses:',
      '        "200":',
      '          description: ok',
      '          content: {application/json: {schema: {type: object, required: [pet]}}}',
      '        default:',
      '          description: error',
      '          content: {application/json: {schema: {type: object, required: [error]}}}',
    ]);
    assert.lengthOf(result.transactions, 2);
    assert.deepEqual(schemaOf(result.transactions[0]).required, ['pet']);
    assert.deepEqual(schemaOf(result.transactions[1]).required, ['error']);
    assert.match(result.transactions[1].name, / > default$/);
  });

  it('keeps 3.0 names: summaries, and path-level query parameters in the resource', async () => {
    const result = await compileYaml([
      'paths:',
      '  /a:',
      '    summary: Things',
      '    get:',
      '      summary: List things',
      '      responses: {"204": {description: ok}}',
      '  /b:',
      '    parameters:',
      '      - {name: q, in: query, schema: {type: string}, example: x}',
      '    get:',
      '      responses: {"204": {description: ok}}',
    ]);
    assert.deepEqual(result.transactions.map((t) => t.name), [
      'API > Things > List things > 204',
      'API > /b{?q} > GET > 204',
    ]);
  });

  it('runs operations in document order', async () => {
    const result = await compileYaml([
      'paths:',
      '  /a:',
      '    post: {responses: {"204": {description: ok}}}',
      '    get: {responses: {"204": {description: ok}}}',
      '    delete: {responses: {"204": {description: ok}}}',
    ]);
    assert.deepEqual(result.transactions.map((t) => t.request.method), ['POST', 'GET', 'DELETE']);
  });

  it('ignores the 3.2 query operation in a 3.0 document', async () => {
    const result = await compileYaml([
      'paths:',
      '  /a:',
      '    query: {responses: {"204": {description: ok}}}',
      '    get: {responses: {"204": {description: ok}}}',
    ]);
    assert.deepEqual(result.transactions.map((t) => t.request.method), ['GET']);
  });
});
