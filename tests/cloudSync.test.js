import { describe, expect, it } from 'vitest';
import { createDemoState, createEmptyState } from '../src/store/defaults.js';
import { canonicalStateJson, decideSyncAction } from '../src/store/cloudSync.js';

describe('Cloud Sync decision engine', () => {
  it('mengunggah data lokal jika cloud masih kosong dan lokal sudah onboarded', () => {
    const localState = { ...createDemoState(), onboarded: true };
    const decision = decideSyncAction({ localState, remoteDoc: null, lastSyncedRevision: 0, hasPendingLocal: false });
    expect(decision.action).toBe('push');
    expect(decision.reason).toBe('cloud_empty');
  });

  it('menarik data dari cloud secara otomatis jika perangkat lokal belum onboarding', () => {
    const cloudState = { ...createDemoState(), onboarded: true };
    const localState = { ...createEmptyState('2027-01'), onboarded: false };
    const decision = decideSyncAction({
      localState,
      remoteDoc: { payloadJson: canonicalStateJson(cloudState), revision: 3, updatedAt: '2027-02-01T10:00:00Z' },
      lastSyncedRevision: 0,
      hasPendingLocal: false
    });
    expect(decision.action).toBe('pull');
    expect(decision.revision).toBe(3);
    expect(decision.remoteState.debts.length).toBe(cloudState.debts.length);
  });

  it('menganggap tersinkronisasi tanpa konflik jika isi lokal dan cloud identik', () => {
    const base = { ...createDemoState(), onboarded: true };
    const decision = decideSyncAction({
      localState: { ...base, storageRevision: 999 },
      remoteDoc: { payloadJson: canonicalStateJson(base), revision: 5, updatedAt: '2027-02-01T10:00:00Z' },
      lastSyncedRevision: 0,
      hasPendingLocal: false
    });
    expect(decision.action).toBe('synced');
    expect(decision.revision).toBe(5);
  });

  it('meminta pilihan pengguna saat login pertama kali jika lokal dan cloud berbeda', () => {
    const localState = { ...createDemoState(), onboarded: true };
    const cloudState = { ...createEmptyState('2027-02'), onboarded: true };
    const decision = decideSyncAction({
      localState,
      remoteDoc: { payloadJson: canonicalStateJson(cloudState), revision: 2, updatedAt: '2027-02-01T10:00:00Z' },
      lastSyncedRevision: 0,
      hasPendingLocal: false
    });
    expect(decision.action).toBe('conflict');
    expect(decision.reason).toBe('initial_divergence');
  });

  it('menarik pembaruan otomatis jika cloud lebih baru dan tidak ada perubahan offline lokal', () => {
    const localState = { ...createEmptyState('2027-01'), onboarded: true };
    const cloudState = { ...createDemoState(), onboarded: true };
    const decision = decideSyncAction({
      localState,
      remoteDoc: { payloadJson: canonicalStateJson(cloudState), revision: 4, updatedAt: '2027-02-02T10:00:00Z' },
      lastSyncedRevision: 3,
      hasPendingLocal: false
    });
    expect(decision.action).toBe('pull');
    expect(decision.reason).toBe('remote_newer');
  });

  it('mengunggah perubahan offline lokal jika cloud tidak berubah selama offline', () => {
    const localState = { ...createDemoState(), onboarded: true };
    const cloudState = { ...createEmptyState('2027-01'), onboarded: true };
    const decision = decideSyncAction({
      localState,
      remoteDoc: { payloadJson: canonicalStateJson(cloudState), revision: 3, updatedAt: '2027-02-01T10:00:00Z' },
      lastSyncedRevision: 3,
      hasPendingLocal: true
    });
    expect(decision.action).toBe('push');
    expect(decision.reason).toBe('local_newer');
  });

  it('menolak payload cloud yang rusak agar tidak menimpa data lokal', () => {
    const localState = { ...createDemoState(), onboarded: true };
    const decision = decideSyncAction({
      localState,
      remoteDoc: { payloadJson: '{}', revision: 9, updatedAt: '2027-02-05T10:00:00Z' },
      lastSyncedRevision: 3,
      hasPendingLocal: false
    });
    expect(decision.action).toBe('invalid_remote');
  });
});
