import test from 'node:test';
import assert from 'node:assert/strict';
import { FixtureLifecycle } from '../src/lifecycle.ts';

test('global lifecycle requires staged revision-bound plans and only changes simulated state', () => {
  const lifecycle = new FixtureLifecycle();
  assert.equal(lifecycle.status().realProvider.status, 'unsupported');
  const plan = lifecycle.plan('update', 0);
  assert.equal(plan.scope, 'global-user-installation');
  assert.throws(() => lifecycle.apply(plan.planId, 0), { code: 'invalid_plan' });
  const staged = lifecycle.stage(plan.planId, 0);
  assert.throws(() => lifecycle.apply(plan.planId, 0), { code: 'revision_conflict' });
  const receipt = lifecycle.apply(plan.planId, staged.expectedRevision);
  assert.equal(receipt.simulated, true);
  assert.equal(lifecycle.status().updateAvailable, false);
  assert.throws(() => lifecycle.apply(plan.planId, lifecycle.state.revision), { code: 'invalid_plan' });
  const uninstall = lifecycle.plan('uninstall', lifecycle.state.revision);
  const stagedUninstall = lifecycle.stage(uninstall.planId, uninstall.expectedRevision);
  lifecycle.apply(uninstall.planId, stagedUninstall.expectedRevision);
  assert.equal(lifecycle.status().installedVersion, null);
  assert.equal(lifecycle.status().updateAvailable, false);
  assert.equal(lifecycle.status().installAvailable, true);
  assert.equal(lifecycle.status().realProvider.status, 'unsupported');
});
