// Rewrites test/fixtures/openapi30-golden/snapshot.json from the current code.
// Run only when a change to the 3.0 output is intended, and review the diff.
import fs from 'fs';

import { buildSnapshot, snapshotPath } from '../test/fixtures/openapi30-golden/corpus.mjs';

const snapshot = await buildSnapshot();
fs.writeFileSync(snapshotPath, `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(`Wrote ${Object.keys(snapshot).length} documents to ${snapshotPath}`);
