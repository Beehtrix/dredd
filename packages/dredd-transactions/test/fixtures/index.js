import fs from 'fs';
import path from 'path';

import parse from '../../parse/index.js';

const FORMATS = {
  openapi3: { name: 'OpenAPI 3', ext: '.yml', mediaType: 'application/vnd.oai.openapi' },
};

// parse() calls back synchronously, so fixtures can be prepared up front.
function parseSync(apiDescription) {
  let parsed;
  parse(apiDescription, (err, result) => {
    if (err) { throw err; }
    parsed = result;
  });
  return parsed.apiElements;
}

function forEachDescribe(fn) {
  return this.forEach((fixture) => {
    describe(fixture.formatName, () => fn(fixture));
  });
}

function fixtures(basename) {
  const array = Object.keys(FORMATS)
    .map((format) => ({
      format,
      formatName: FORMATS[format].name,
      mediaType: FORMATS[format].mediaType,
      apiDescriptionPath: path.join(import.meta.dirname, format, `${basename}${FORMATS[format].ext}`),
    }))
    // skip formats which do not have the requested fixture
    .filter((fixture) => fs.existsSync(fixture.apiDescriptionPath))
    .map((fixture) => {
      const apiDescription = fs.readFileSync(fixture.apiDescriptionPath, 'utf8');
      return { apiDescription, apiElements: parseSync(apiDescription), ...fixture };
    });

  // prevent invalid fixture names
  if (array.length < 1) {
    throw new Error(`The fixture '${basename}' doesn't exist for any API description format`);
  }

  // add convenience helper for Mocha tests
  array.forEachDescribe = forEachDescribe;

  // add convenience shortcuts to individual formats
  array.forEach((fixture) => {
    array[fixture.format] = fixture;
  });

  return array;
}

export default fixtures;
