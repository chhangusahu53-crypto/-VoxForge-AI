# VoxForge AI Security Specification

## 1. Data Invariants
- Users may only read and modify their own `/users/{userId}` document; PII (`email`) is never exposed to other standard users.
- Standard users cannot self-assign `role: "admin"`, upgrade their own `plan`, or raise `creditsLimit` / `liveSessionsLimit`.
- Every document in `generations`, `downloads`, `voiceProfiles`, `interviewSessions`, `planRequests`, and `activityLogs` must carry `ownerId == request.auth.uid` on create and keep `ownerId` and `createdAt` immutable on update.
- `list` queries on user-scoped collections must evaluate `resource.data.ownerId == request.auth.uid || isAdmin()`.
- `admins` and `systemSettings` writes are restricted strictly to verified admins (`isAdmin()`).
- Every string field enforces `.size()` limits, every ID validates against `^[a-zA-Z0-9_\-]+$`, and timestamps enforce `request.time`.

## 2. Adversarial Scenarios ("Dirty Dozen")
1. Self-registering with `role: "admin"` -> Denied.
2. Self-registering with `plan: "studio"` or `creditsLimit: 999999` -> Denied.
3. Updating own `users/{uid}` to add shadow field `isVerified: true` -> Denied.
4. Reading another user's `/users/{otherUid}` email -> Denied.
5. Creating a `generations` record with spoofed `ownerId` -> Denied.
6. Updating a `generations` record to mutate `ownerId` or `createdAt` -> Denied.
7. Listing all `generations` without `where('ownerId', '==', uid)` as a non-admin -> Denied.
8. Injecting a 10KB string into `title` or document ID -> Denied.
9. Creating a `voiceProfiles` record of `kind: "cloned"` with `consentGiven: false` -> Denied.
10. Modifying `planRequests/{id}` status to `"active"` as a non-admin -> Denied.
11. Spoofing admin email when `email_verified` is `false` -> Denied.
12. Writing to `systemSettings/limits` as a non-admin -> Denied.
