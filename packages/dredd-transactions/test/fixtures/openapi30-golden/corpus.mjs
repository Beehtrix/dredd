// The OpenAPI 3.0 documents whose compiled output is recorded in
// `snapshot.json`. Used to prove that moving 3.0 off the API Elements parser
// (#190) changes nothing except the intended fixes.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

import parse from '../../../parse/index.js';
import compile from '../../../compile/index.js';

const packageDir = path.resolve(import.meta.dirname, '../../..');
const repoDir = path.resolve(packageDir, '../..');
export const snapshotPath = path.join(import.meta.dirname, 'snapshot.json');

// Every tracked .yml/.yaml file in the repository that declares OpenAPI 3.0,
// plus the extra inputs next to this file.
export function corpusFiles() {
  const tracked = execFileSync(
    'git', ['ls-files', '*.yml', '*.yaml'], { cwd: repoDir, encoding: 'utf8' },
  ).split('\n').filter(Boolean);
  return tracked
    .filter((file) => /^openapi:\s*['"]?3\.0\./m.test(
      fs.readFileSync(path.join(repoDir, file), 'utf8'),
    ))
    .sort();
}

function compileSource(source) {
  return new Promise((resolve, reject) => {
    parse(source, (err, parseResult) => {
      if (err) { reject(err); return; }
      resolve(compile(parseResult.mediaType, parseResult.apiElements, 'apiDescription.yaml'));
    });
  });
}

// Keeps what users and Dredd's runner see; drops source-map positions, which
// differ between parsers and are checked separately.
function summarize(result) {
  return {
    transactions: result.transactions.map((transaction) => ({
      name: transaction.name,
      request: transaction.request,
      response: transaction.response,
      origin: transaction.origin,
    })),
    annotations: result.annotations.map((annotation) => ({
      type: annotation.type,
      component: annotation.component,
      message: annotation.message,
    })),
  };
}

export async function buildSnapshot() {
  const snapshot = {};
  for (const file of corpusFiles()) {
    const source = fs.readFileSync(path.join(repoDir, file), 'utf8');
    snapshot[file] = summarize(await compileSource(source));
  }
  return snapshot;
}
