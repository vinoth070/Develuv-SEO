# Develuv SEO Security Specification (Firestore Rules TDD)

## 1. Data Invariants
1. Every document in `users`, `connectedChannels`, `videos`, `seoDrafts`, `seoReports`, `analyticsSnapshots`, and `metadataAuditLogs` belongs to a single verified Firebase Auth user (`request.auth.uid`) with `email_verified == true`.
2. `users/{userId}` contains user PII (`email`, `displayName`) and is readable/writable ONLY by `request.auth.uid == userId`.
3. Every `videos` and `analyticsSnapshots` document references a `channelDocId` that MUST exist in `connectedChannels` and belong to `request.auth.uid`.
4. All `createdAt` and `updatedAt` timestamps MUST equal `request.time`. `createdAt` and ownership IDs (`uid`, `userId`, `youtubeChannelId`, `youtubeVideoId`, `channelDocId`) are immutable after creation.
5. No collection allows blanket `list` without `resource.data.userId == request.auth.uid` (and `users` disallows `list` completely).
6. OAuth access tokens and refresh tokens are NEVER stored in Firestore; they remain strictly encrypted on the Express server.

## 2. The Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read**: Anonymous `get` on `/users/uid1` -> DENIED.
2. **Unverified email write**: `create` on `/users/uid1` with `email_verified: false` -> DENIED.
3. **Cross-user PII read**: User `uid2` attempts `get` on `/users/uid1` -> DENIED.
4. **Blanket list scraping**: `list` on `/seoDrafts` without `where('userId', '==', uid)` -> DENIED.
5. **Identity spoofing on create**: User `uid2` creates `/seoDrafts/d1` with `userId: "uid1"` -> DENIED.
6. **Shadow field injection**: User `uid1` creates `/users/uid1` with extra field `isAdmin: true` -> DENIED.
7. **Orphaned video injection**: User `uid1` creates `/videos/v1` referencing nonexistent `channelDocId` or another user's channel -> DENIED.
8. **Backdated timestamp spoofing**: User `uid1` creates `/seoDrafts/d1` with `createdAt: Timestamp(2020-01-01)` -> DENIED.
9. **Immutable owner tampering**: User `uid1` updates `/seoDrafts/d1` changing `userId` to `uid2` -> DENIED.
10. **Audit log tampering**: User `uid1` attempts `update` on `/metadataAuditLogs/l1` -> DENIED (append-only).
11. **ID poisoning (Denial of Wallet)**: User `uid1` writes `/seoDrafts/<2000-char-id>` or oversized description > 10KB -> DENIED.
12. **Array element type poisoning**: User `uid1` writes `/seoDrafts/d1` with `tags: [12345]` -> DENIED.
