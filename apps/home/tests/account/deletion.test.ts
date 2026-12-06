import {describe, expect, test} from 'bun:test';

import {runDeletion, type DeletionStep} from '../../lib/account';

/** Steps that record their runs; `failures` makes a step fail that many times. */
function steps(failures: Record<string, number>) {
  const runs: string[] = [];
  const list: DeletionStep[] = ['first', 'second', 'third'].map(name => ({
    name,
    async run(uid) {
      runs.push(`${name} ${uid}`);
      const left = failures[name] ?? 0;
      if (left > 0) {
        failures[name] = left - 1;
        throw Object.assign(new Error(`failed for ${uid}`), {code: 14});
      }
    },
  }));
  return {runs, list};
}

describe('account deletion steps', () => {
  test('run in order', async () => {
    const {runs, list} = steps({});
    expect(await runDeletion('u', list, () => {})).toBe(true);
    expect(runs).toEqual(['first u', 'second u', 'third u']);
  });

  test('stop at a failed step, log it without the uid, and resume on retry', async () => {
    const {runs, list} = steps({second: 1});
    const logs: string[] = [];
    expect(await runDeletion('uid-secret', list, m => logs.push(m))).toBe(
      false,
    );
    expect(runs).toEqual(['first uid-secret', 'second uid-secret']);
    expect(logs).toEqual(['delete account: second: firestore: status 14']);

    expect(await runDeletion('uid-secret', list, m => logs.push(m))).toBe(true);
    expect(runs.slice(2)).toEqual([
      'first uid-secret',
      'second uid-secret',
      'third uid-secret',
    ]);
    expect(logs).toHaveLength(1);
  });
});
