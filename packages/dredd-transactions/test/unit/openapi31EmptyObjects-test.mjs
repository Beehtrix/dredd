import { assert } from 'chai';

import parse from '../../parse/index.js';
import compile from '../../compile/index.js';

function compileSource(source) {
  return new Promise((resolve, reject) => {
    parse(source, (err, parseResult) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(compile(parseResult.mediaType, parseResult.apiElements, 'apiDescription.yaml'));
    });
  });
}

function document(version, pathItem) {
  return [
    `openapi: "${version}"`,
    'info: {title: API, version: "1"}',
    'paths:',
    ...pathItem.map((line) => `  ${line}`),
  ].join('\n');
}

['3.1.0', '3.2.0'].forEach((version) => {
  describe(`OpenAPI ${version} empty objects and unusual names (#180, #181)`, () => {
    it('compiles an empty response Media Type Object like {}', async () => {
      const result = await compileSource(document(version, [
        '/e:',
        '  get:',
        '    responses:',
        "      '200': {description: ok, content: {application/json: }}",
      ]));
      assert.lengthOf(result.transactions, 1);
      assert.equal(result.transactions[0].response.status, '200');
      assert.deepInclude(result.transactions[0].response.headers,
        { name: 'Content-Type', value: 'application/json' });
      assert.notProperty(result.transactions[0].response, 'schema');
    });

    it('compiles an empty request Media Type Object like {}', async () => {
      const result = await compileSource(document(version, [
        '/e:',
        '  post:',
        '    requestBody: {content: {application/json: }}',
        '    responses:',
        "      '204': {description: ok}",
      ]));
      assert.lengthOf(result.transactions, 1);
      assert.deepInclude(result.transactions[0].request.headers,
        { name: 'Content-Type', value: 'application/json' });
    });

    it('does not crash on a response with no value', async () => {
      const result = await compileSource(document(version, [
        '/e:',
        '  get:',
        '    responses:',
        "      '200':",
      ]));
      assert.lengthOf(result.transactions, 1);
      assert.equal(result.transactions[0].response.status, '200');
    });

    it('rejects a path template with an unclosed brace', async () => {
      const result = await compileSource(document(version, [
        "'/v/{x{y}':",
        '  get:',
        '    responses:',
        "      '200': {description: ok}",
      ]));
      assert.lengthOf(result.transactions, 0);
      assert.deepEqual(
        result.annotations.map((a) => [a.type, a.component, a.message, a.name]),
        [['error', 'uriTemplateExpansion', 'Failed to parse URI template: /v/{x{y}',
          'API > /v/{x{y}']],
      );
    });

    ['1', '1,2', 'a.b'].forEach((name) => {
      it(`expands a path parameter named '${name}'`, async () => {
        const result = await compileSource(document(version, [
          `'/v/{${name}}':`,
          '  get:',
          `    parameters: [{name: '${name}', in: path, required: true, schema: {type: string}, example: val}]`,
          '    responses:',
          "      '200': {description: ok}",
        ]));
        assert.deepEqual(
          result.annotations.filter((a) => a.type === 'error'), [],
        );
        assert.lengthOf(result.transactions, 1);
        assert.equal(result.transactions[0].request.uri, '/v/val');
      });
    });
  });
});
