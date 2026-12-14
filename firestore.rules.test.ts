/**
 * Reference Firestore Rules Adversarial Test Specification (Dirty Dozen)
 * Run with @firebase/rules-unit-testing against a local Firestore emulator.
 */

export const DIRTY_DOZEN_CASES = [
  { name: '01_unauthenticated_read', collection: 'users/uid1', op: 'get', auth: null, expected: 'PERMISSION_DENIED' },
  { name: '02_unverified_email_write', collection: 'users/uid1', op: 'create', auth: { uid: 'uid1', token: { email_verified: false } }, expected: 'PERMISSION_DENIED' },
  { name: '03_cross_user_pii_read', collection: 'users/uid1', op: 'get', auth: { uid: 'uid2', token: { email_verified: true } }, expected: 'PERMISSION_DENIED' },
  { name: '04_blanket_list_scraping', collection: 'seoDrafts', op: 'list', auth: { uid: 'uid1', token: { email_verified: true } }, expected: 'PERMISSION_DENIED' },
  { name: '05_identity_spoofing_create', collection: 'seoDrafts/d1', op: 'create', auth: { uid: 'uid2', token: { email_verified: true } }, payload: { userId: 'uid1' }, expected: 'PERMISSION_DENIED' },
  { name: '06_shadow_field_injection', collection: 'users/uid1', op: 'create', auth: { uid: 'uid1', token: { email_verified: true } }, payload: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: '07_orphaned_video_injection', collection: 'videos/v1', op: 'create', auth: { uid: 'uid1', token: { email_verified: true } }, payload: { channelDocId: 'missing' }, expected: 'PERMISSION_DENIED' },
  { name: '08_backdated_timestamp', collection: 'seoDrafts/d1', op: 'create', auth: { uid: 'uid1', token: { email_verified: true } }, payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'PERMISSION_DENIED' },
  { name: '09_immutable_owner_tamper', collection: 'seoDrafts/d1', op: 'update', auth: { uid: 'uid1', token: { email_verified: true } }, payload: { userId: 'uid2' }, expected: 'PERMISSION_DENIED' },
  { name: '10_audit_log_tamper', collection: 'metadataAuditLogs/l1', op: 'update', auth: { uid: 'uid1', token: { email_verified: true } }, payload: { operationStatus: 'success' }, expected: 'PERMISSION_DENIED' },
  { name: '11_id_poisoning', collection: `seoDrafts/${'a'.repeat(500)}`, op: 'create', auth: { uid: 'uid1', token: { email_verified: true } }, expected: 'PERMISSION_DENIED' },
  { name: '12_array_type_poisoning', collection: 'seoDrafts/d1', op: 'create', auth: { uid: 'uid1', token: { email_verified: true } }, payload: { tags: [12345] }, expected: 'PERMISSION_DENIED' },
];
