import { randomUUID } from 'node:crypto';
import { invariant } from './contracts.ts';
export type LifecycleAction = 'install' | 'update' | 'uninstall' | 'purge';
export interface LifecycleState { mode: 'fixture'; installedVersion: string | null; availableVersion: string; revision: number; lastReceipt: unknown }
interface Plan { planId: string; action: LifecycleAction; status: 'planned' | 'staged' | 'applied'; expectedRevision: number; expiresAt: number }
export class FixtureLifecycle {
  state: LifecycleState;
  plans = new Map<string, Plan>();
  constructor(state?: LifecycleState) { this.state = state ?? { mode: 'fixture', installedVersion: '0.1.0-demo', availableVersion: '0.1.1-demo', revision: 0, lastReceipt: null }; }
  status() { return { ...structuredClone(this.state), simulated: true, updateAvailable: this.state.installedVersion !== null && this.state.installedVersion !== this.state.availableVersion,
    installAvailable: this.state.installedVersion === null,
    source: 'bundled-fixture', checkedAt: null, realProvider: { status: 'unsupported', reason: 'No package download, signature verification, OMP registration, updater, or uninstaller is implemented.' } }; }
  plan(action: LifecycleAction, expectedRevision: number) {
    invariant(['install', 'update', 'uninstall'].includes(action), 'invalid_action', 'Unknown lifecycle action.');
    invariant(expectedRevision === this.state.revision, 'revision_conflict', 'Lifecycle state changed. Refresh the page.', 409);
    const plan: Plan = { planId: randomUUID(), action, status: 'planned', expectedRevision, expiresAt: Date.now() + 600_000 };
    this.plans.set(plan.planId, plan);
    return { ...plan, simulated: true, scope: 'global-user-installation', changes: [`Simulate global ${action}; no files, OMP installation or operating-system settings will be changed.`], userDataPolicy: 'preserve' };
  }
  stage(planId: string, expectedRevision: number) {
    const plan = this.plans.get(planId);
    invariant(plan && plan.status === 'planned', 'invalid_plan', 'A planned lifecycle receipt is required.', 409);
    this.validate(plan, expectedRevision);
    plan.status = 'staged';
    this.state.revision++;
    plan.expectedRevision = this.state.revision;
    return { ...plan, simulated: true, verification: 'fixture-only; no artifact exists or has been verified' };
  }
  apply(planId: string, expectedRevision: number) {
    const plan = this.plans.get(planId);
    invariant(plan && plan.status === 'staged', 'invalid_plan', 'Stage this lifecycle plan before applying it.', 409);
    this.validate(plan, expectedRevision);
    this.state.installedVersion = plan.action === 'uninstall' ? null : this.state.availableVersion;
    this.state.revision++;
    plan.status = 'applied';
    const receipt = { receiptId: randomUUID(), action: plan.action, status: 'simulated', simulated: true, revision: this.state.revision,
      message: 'Simulation completed. No installed package, filesystem data or service was changed.', occurredAt: new Date().toISOString() };
    this.state.lastReceipt = receipt;
    return receipt;
  }
  validate(plan: Plan, revision: number) {
    invariant(plan.expiresAt > Date.now(), 'expired_plan', 'The lifecycle plan expired.', 409);
    invariant(revision === this.state.revision && plan.expectedRevision === revision, 'revision_conflict', 'Lifecycle state changed. Create a new plan.', 409);
  }
}
