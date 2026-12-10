import fs from 'fs';

import { assert } from 'chai';

import { buildSnapshot, snapshotPath } from '../fixtures/openapi30-golden/corpus.mjs';

// Guards the OpenAPI 3.0 output while 3.0 moves off the API Elements parser
// (#190). If a change here is intended, run
// `node scripts/update-openapi30-snapshot.mjs` and review the diff.
describe('OpenAPI 3.0 golden snapshot', () => {
  const expected = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  let actual;

  before(async () => {
    actual = await buildSnapshot();
  });

  it('covers the same documents', () => {
    assert.deepEqual(Object.keys(actual), Object.keys(expected));
  });

  Object.keys(expected).forEach((file) => {
    it(`compiles ${file} as recorded`, () => {
      assert.deepEqual(actual[file], expected[file]);
    });
  });
});
