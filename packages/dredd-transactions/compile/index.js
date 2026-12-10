import compileOpenAPI from './openapi31.js';

// Compiles the result of parse() into HTTP transactions. All supported
// versions (OpenAPI 3.0, 3.1 and 3.2) share the in-house compiler; the
// annotations parse() found come first.
function compile(mediaType, apiElements, filename) {
  const parseAnnotations = (apiElements && apiElements.annotations) || [];
  if (!apiElements || !apiElements.openapi) {
    return { mediaType, transactions: [], annotations: parseAnnotations };
  }
  const result = compileOpenAPI(apiElements, filename);
  return {
    mediaType: result.mediaType,
    transactions: result.transactions,
    annotations: parseAnnotations.concat(result.annotations),
  };
}

export default compile;
