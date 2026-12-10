import { assert } from 'chai';

import {
  REDACTED,
  isSensitiveHeader,
  redactHeaders,
  redactConfiguration,
  redactArgv,
  redactResults,
} from '../../lib/redact';
import prettifyResponse from '../../lib/prettifyResponse';

describe('redact', () => {
  describe('isSensitiveHeader()', () => {
    [
      'Authorization',
      'proxy-authorization',
      'Cookie',
      'Set-Cookie',
      'X-API-Key',
      'X-Api_Key',
      'X-Auth-Token',
      'X-Session-Id',
      'X-Client-Secret',
    ].forEach((name) => {
      it(`treats ${name} as sensitive`, () =>
        assert.isTrue(isSensitiveHeader(name)));
    });

    ['Content-Type', 'Accept', 'X-Request-Id', 'Author'].forEach((name) => {
      it(`does not treat ${name} as sensitive`, () =>
        assert.isFalse(isSensitiveHeader(name)));
    });
  });

  it('redactHeaders() replaces only sensitive values and copies the object', () => {
    const headers = { Authorization: 'Basic Y2k6c2VjcmV0', Accept: '*/*' };
    assert.deepEqual(redactHeaders(headers), {
      Authorization: REDACTED,
      Accept: '*/*',
    });
    assert.equal(headers.Authorization, 'Basic Y2k6c2VjcmV0');
  });

  it('redactConfiguration() hides --user and sensitive --header values', () => {
    const redacted = redactConfiguration({
      user: 'ci:secret',
      header: [
        'Authorization: Basic Y2k6c2VjcmV0',
        'X-API-Key: abc',
        'Accept: application/json',
      ],
    });
    assert.equal(redacted.user, REDACTED);
    assert.deepEqual(redacted.header, [
      `Authorization: ${REDACTED}`,
      `X-API-Key: ${REDACTED}`,
      'Accept: application/json',
    ]);
  });

  it('prettifyResponse() does not print credentials', () => {
    const output = prettifyResponse({
      headers: { Authorization: 'Basic Y2k6c2VjcmV0', Accept: '*/*' },
    });
    assert.notInclude(output, 'Y2k6c2VjcmV0');
    assert.include(output, `Authorization: ${REDACTED}`);
    assert.include(output, 'Accept: */*');
  });

  describe('redactConfiguration() with short aliases and raw argv (#187)', () => {
    const redacted = redactConfiguration({
      u: 'bob:PWSECRET',
      h: ['Authorization: Bearer TOPSECRET', 'Accept: */*'],
      custom: {
        cwd: '/x',
        argv: [
          'api.yaml',
          'http://127.0.0.1',
          '-u',
          'bob:PWSECRET',
          '--user=al:PW2SECRET',
          '-h',
          'Authorization: Bearer TOPSECRET',
          '--header=X-Api-Key:K2SECRET',
          '--header',
          'Accept: */*',
        ],
      },
    });
    const output = JSON.stringify(redacted);

    it('leaves no credential in the output', () => {
      assert.notInclude(output, 'SECRET');
    });
    it('keeps harmless headers', () => {
      assert.deepEqual(redacted.h, [
        `Authorization: ${REDACTED}`,
        'Accept: */*',
      ]);
      assert.include(redacted.custom.argv, 'Accept: */*');
    });
    it('keeps the other argv entries in place', () => {
      assert.deepEqual(redacted.custom.argv, [
        'api.yaml',
        'http://127.0.0.1',
        '-u',
        REDACTED,
        `--user=${REDACTED}`,
        '-h',
        `Authorization: ${REDACTED}`,
        `--header=X-Api-Key: ${REDACTED}`,
        '--header',
        'Accept: */*',
      ]);
      assert.equal(redacted.custom.cwd, '/x');
    });
  });

  describe('redactArgv()', () => {
    it('returns non-arrays unchanged', () => {
      assert.isUndefined(redactArgv(undefined));
    });
    it('handles a flag with no value at the end', () => {
      assert.deepEqual(redactArgv(['-u']), ['-u']);
    });
  });

  describe('redactResults() (#187)', () => {
    const results = {
      valid: true,
      fields: {
        headers: {
          valid: true,
          values: {
            expected: { 'Content-Type': 'application/json' },
            actual: {
              'content-type': 'application/json',
              'x-api-key': 'SECRET123',
            },
          },
        },
        body: { valid: true },
      },
    };
    const redacted = redactResults(results);

    it('redacts sensitive actual header values', () => {
      assert.equal(
        redacted.fields.headers.values.actual['x-api-key'],
        REDACTED,
      );
      assert.equal(
        redacted.fields.headers.values.actual['content-type'],
        'application/json',
      );
    });
    it('does not change the input', () => {
      assert.equal(
        results.fields.headers.values.actual['x-api-key'],
        'SECRET123',
      );
    });
    it('keeps other fields', () => {
      assert.deepEqual(redacted.fields.body, { valid: true });
    });
    it('returns results without header values unchanged', () => {
      const plain = { valid: false };
      assert.strictEqual(redactResults(plain), plain);
    });
  });
});
