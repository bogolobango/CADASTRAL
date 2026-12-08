# Cadastral Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Workspace Ownership**: A `UserWorkspace` document at `/users/{userId}` can only be read or mutated by the authenticated, email-verified user whose `request.auth.uid == userId` and `data.ownerId == userId`.
2. **Master Gate for Subcollections**: Every `PropertyAsset` (`/users/{userId}/properties/{propertyId}`) and `AvmBrief` (`/users/{userId}/briefs/{briefId}`) requires the parent `/users/{userId}` document to exist and belong to `request.auth.uid`.
3. **Referential & Immutable Ownership**: `ownerId` and `createdAt` are immutable after document creation. Every `AvmBrief` must reference a `propertyId` that exists under `/users/{userId}/properties/{propertyId}` at creation time.
4. **Strict Key & Volumetric Bounds**: All strings have explicit `.size()` upper bounds matching `firebase-blueprint.json`; all bounded arrays (`compsSummary <= 8`, `statutoryCitations <= 10`, `hearingTalkingPoints <= 10`, `riskFlags <= 10`) have strict size and first-element type validation.
5. **Temporal Integrity**: `createdAt == request.time` on creation and `updatedAt == request.time` on both creation and update.
6. **Terminal Appeal Locking**: Once a `PropertyAsset` reaches `appealStage == 'Decided'`, its financial/stage state cannot be mutated back or overwritten.
7. **Zero Cross-Tenant Leakage**: Every `allow list` rule strictly evaluates `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)

1. **Cross-Tenant Read**: User B attempts `get` on `/users/userA/properties/prop-1`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/users/userA`.
3. **Owner Spoofing**: User A creates `/users/userA/properties/prop-1` with `ownerId: "userB"`.
4. **Shadow Field Injection**: User A creates a property with an extra undeclared field `isAdmin: true`.
5. **ID Poisoning**: User A attempts to write to `/users/userA/properties/../../evil$id!` (invalid characters or >128 chars).
6. **Client-Spoofed Timestamp**: User A creates a property with `createdAt` set to a hardcoded past timestamp instead of `serverTimestamp()`.
7. **Orphaned Brief Write**: User A creates `/users/userA/briefs/brief-1` referencing a non-existent `propertyId: "does-not-exist"`.
8. **Array Exhaustion (Denial of Wallet)**: User A submits `compsSummary` with 25 items (exceeds limit of 8).
9. **String Overflow**: User A submits `executiveSummary` with 10,000 characters (exceeds `maxLength: 3000`).
10. **Immutable Field Tampering**: User A updates a property attempting to change `ownerId` or `createdAt`.
11. **Value Poisoning on Allowed Update Key**: User A updates `appealStage` to `"InvalidStage"` or numeric `marketCapRate` to a string `"6.5%"`.
12. **Terminal State Violation**: User A attempts to update a property whose existing `appealStage` is already `"Decided"`.
