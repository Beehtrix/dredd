// Redaction of credentials in Dredd's own output (CLI and file reporters,
// debug logs). Only what Dredd prints is redacted; the requests Dredd sends
// keep the real values.

export const REDACTED = '[REDACTED]';

const SENSITIVE_HEADERS = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
];

// Header names that usually carry a credential, e.g. X-API-Key,
// X-Auth-Token, X-Session-Id. Matches whole words of the name.
const SENSITIVE_HEADER_PATTERN =
  /(^|[-_])(auth|token|secret|api[-_]?key|password|passwd|session)([-_]|$)/i;

export function isSensitiveHeader(name: string): boolean {
  const lowerCased = String(name).toLowerCase();
  return (
    SENSITIVE_HEADERS.includes(lowerCased) ||
    SENSITIVE_HEADER_PATTERN.test(lowerCased)
  );
}

// Returns a copy of a `{ name: value }` headers object with the values of
// sensitive headers replaced.
export function redactHeaders(
  headers: Record<string, any> | null | undefined,
): Record<string, any> | null | undefined {
  if (!headers || typeof headers !== 'object') {
    return headers;
  }
  return Object.keys(headers).reduce(
    (result, name) => {
      result[name] = isSensitiveHeader(name) ? REDACTED : headers[name];
      return result;
    },
    {} as Record<string, any>,
  );
}

// Returns a copy of a request/response-like object (`{ headers, ... }`) with
// sensitive header values replaced.
export function redactMessage<T extends Record<string, any> | null | undefined>(
  message: T,
): T {
  if (!message || typeof message !== 'object' || !message.headers) {
    return message;
  }
  return { ...message, headers: redactHeaders(message.headers) };
}

function redactHeaderLine(header: any): any {
  if (typeof header !== 'string') {
    return header;
  }
  const separator = header.indexOf(':');
  if (separator === -1) {
    return header;
  }
  const name = header.slice(0, separator);
  return isSensitiveHeader(name.trim()) ? `${name}: ${REDACTED}` : header;
}

function redactHeaderList(headers: any): any {
  if (Array.isArray(headers)) {
    return headers.map(redactHeaderLine);
  }
  return redactHeaderLine(headers);
}

const USER_FLAGS = ['-u', '--user'];
const HEADER_FLAGS = ['-h', '--header'];

// Returns a copy of a raw command-line argument list with the values of
// `-u`/`--user` and sensitive `-h`/`--header` values replaced. Handles both
// `--user value` and `--user=value`.
export function redactArgv(argv: any): any {
  if (!Array.isArray(argv)) {
    return argv;
  }
  const result: any[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    result.push(arg);
    if (typeof arg !== 'string') {
      continue;
    }
    const equals = arg.indexOf('=');
    const flag = equals === -1 ? arg : arg.slice(0, equals);
    const isUser = USER_FLAGS.includes(flag);
    const isHeader = HEADER_FLAGS.includes(flag);
    if (!isUser && !isHeader) {
      continue;
    }
    const redactValue = (value: any) =>
      isUser ? REDACTED : redactHeaderLine(value);
    if (equals !== -1) {
      result[result.length - 1] =
        `${flag}=${redactValue(arg.slice(equals + 1))}`;
    } else if (i + 1 < argv.length) {
      i += 1;
      result.push(redactValue(argv[i]));
    }
  }
  return result;
}

// Returns a copy of a Dredd configuration with credentials replaced: `user`
// and sensitive entries of `header` ('Name: value' strings), under their long
// names and their short aliases (`u`, `h`), and inside the raw argument list
// (`custom.argv`).
export function redactConfiguration(
  configuration: Record<string, any>,
): Record<string, any> {
  const redacted: Record<string, any> = { ...configuration };
  for (const key of ['user', 'u']) {
    if (redacted[key]) {
      redacted[key] = REDACTED;
    }
  }
  for (const key of ['header', 'h']) {
    if (redacted[key] != null) {
      redacted[key] = redactHeaderList(redacted[key]);
    }
  }
  if (redacted.custom && typeof redacted.custom === 'object') {
    redacted.custom = {
      ...redacted.custom,
      argv: redactArgv(redacted.custom.argv),
    };
  }
  return redacted;
}

// Returns a copy of a validation result (`{ valid, fields }`) with the header
// values it quotes (`fields.headers.values.expected` / `.actual`) redacted.
export function redactResults<T>(results: T): T {
  const fields = (results as any)?.fields;
  const values = fields?.headers?.values;
  if (!values || typeof values !== 'object') {
    return results;
  }
  return {
    ...(results as any),
    fields: {
      ...fields,
      headers: {
        ...fields.headers,
        values: {
          ...values,
          expected: redactHeaders(values.expected),
          actual: redactHeaders(values.actual),
        },
      },
    },
  };
}
