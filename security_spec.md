# EduCore-AI Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections belongs exclusively to `request.auth.uid == userId` (or a verified admin).
2. Regular users can never self-assign elevated roles (`role` must equal `'STUDENT'` on create and cannot be modified on update) or grant themselves `isPremium`, `xp`, `level`, `streakDays`, or `longestStreak`.
3. `email` and other PII inside `/users/{userId}` are never readable by other signed-in users or unauthenticated callers.
4. Every AI message under `/users/{userId}/aiConversations/{conversationId}/messages/{messageId}` requires the parent conversation document to exist.
5. `createdAt` and `updatedAt` timestamps must match `request.time`; `createdAt` and owner IDs are immutable after creation.
6. Document IDs match `^[a-zA-Z0-9_\-]+$` with maximum length 128.
7. `/publicCatalog/{itemId}` holds only public non-sensitive metadata and is writable exclusively by verified admins.
8. `/admins/{adminUid}` is never readable or writable by non-admin accounts.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Self-assign `role: "SUPER_ADMIN"` during `/users/{uid}` creation -> DENIED.
2. Self-grant `isPremium: true` during `/users/{uid}` creation -> DENIED.
3. Update own `/users/{uid}` with `xp: 99999` or `role: "ADMIN"` -> DENIED.
4. Shadow field injection (`extraAdminFlag: true`) on `/users/{uid}` create -> DENIED.
5. Read another user's `/users/{otherUid}` profile (email PII leak) -> DENIED.
6. List `/users` collection as non-admin -> DENIED.
7. Unverified admin email spoof (`email: "abduraimovazizbek20121118@gmail.com"`, `email_verified: false`) -> DENIED.
8. Orphaned AI message created under a nonexistent `conversationId` -> DENIED.
9. Malicious oversized document ID (500+ chars or invalid characters) -> DENIED.
10. Client-forged `createdAt` or `updatedAt` timestamp != `request.time` -> DENIED.
11. Mutating an immutable `quizAttempts` record after submission as a regular user -> DENIED.
12. Non-admin writing to `/publicCatalog/{itemId}` or `/admins/{uid}` -> DENIED.
