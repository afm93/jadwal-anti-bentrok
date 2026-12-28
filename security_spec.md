# Security Specification — Jadwal Mengajar Anti Bentrok

## 1. Data Invariants

1. **Private User Isolation**: `/users/{userId}` may only be read, created, or updated by the authenticated user matching `userId` with verified email on writes.
2. **Single-Owner School Workspace**: Every `/schools/{schoolId}` document and all subcollections (`subjects`, `teachers`, `classrooms`, `assignments`, `classSchedules`) belong strictly to `ownerId == request.auth.uid`.
3. **Master Gate Sync**: Every subcollection operation verifies that the parent `/schools/{schoolId}` document exists and belongs to `request.auth.uid`.
4. **Unique Teacher Identity & Bounded Lists**: Teachers store `subjectIds` (`<= 15`) and `unavailableSlots` (`<= 120`) as bounded lists; schools store `activeDays` (`<= 7`) and `timeSlots` (`<= 20`) as bounded lists; `classSchedules` store `entries` as a bounded map (`<= 100`).
5. **Immutable Ownership & Timestamps**: `ownerId`, `schoolId`, `classId` (where applicable), and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must strictly equal `request.time`.
6. **Zero-Trust Validation & No Shadow Fields**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` runs `isValid[Entity](incoming())` and `affectedKeys().hasOnly(...)`.
7. **No Blanket List Reads**: Every `allow list` explicitly requires `isSignedIn() && resource.data.ownerId == request.auth.uid`.
8. **ID Poisoning Guard**: Every single-document operation (`get`, `create`, `update`, `delete`) validates path variables via `isValidId()`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing on School Create**: User A tries creating `/schools/s1` with `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/schools/s1`. Expected: `PERMISSION_DENIED`.
3. **Shadow Field Injection**: User A creates a teacher with an unexpected ghost field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
4. **Cross-Tenant Subcollection Read**: User B attempts `get` on `/schools/s1/teachers/t1` owned by User A. Expected: `PERMISSION_DENIED`.
5. **Blanket Collection Scrape (`list`)**: User B runs an unfiltered `list` query on `/schools`. Expected: `PERMISSION_DENIED`.
6. **ID Poisoning Attack**: User A tries creating `/schools/bad$id!with*invalid@chars` or >128 chars. Expected: `PERMISSION_DENIED`.
7. **Client Timestamp Tampering**: User A creates a subject with `createdAt: 2020-01-01T00:00:00Z` instead of server `request.time`. Expected: `PERMISSION_DENIED`.
8. **Immutable Field Modification**: User A updates `/schools/s1/assignments/a1` attempting to alter `ownerId` or `createdAt`. Expected: `PERMISSION_DENIED`.
9. **Value Poisoning on Update**: User A updates teacher `maxJpPerWeek` to `"9999"` (string) or `500` (out of range). Expected: `PERMISSION_DENIED`.
10. **Orphaned Subcollection Write**: User A attempts creating `/schools/nonexistent/teachers/t1`. Expected: `PERMISSION_DENIED`.
11. **Unbounded Array Exhaustion**: User A creates a teacher with `subjectIds` containing 50 items (> 15 cap) or `unavailableSlots` with 200 items (> 120 cap). Expected: `PERMISSION_DENIED`.
12. **PII Leak on User Profile**: User B attempts reading `/users/userA` containing `email`. Expected: `PERMISSION_DENIED`.
