# Event Ticket Booking — TDD Checklist

## Red-Green-Refactor workflow

Apply this cycle to every feature:

1. **Red:** Add focused tests for the expected behavior and confirm they fail for the intended reason.
2. **Green:** Implement the smallest change that makes those tests pass.
3. **Refactor:** Improve structure without changing behavior; rerun the focused tests.
4. Run related tests after each phase and the complete backend suite during integration.

Tests use Jest and Supertest. Use a controlled clock for time-bound cases. Concurrency tests must run against a MongoDB configuration capable of validating the selected atomicity/transaction approach.

## Phase 1 — Project setup and health API

- [ ] Test health endpoint success status and response shape. (Recommended operational endpoint; not in the agreed business API list.)
- [ ] Test malformed JSON returns a client error.
- [ ] Test unknown routes return not found.
- [ ] Test standard error response shape and request ID behavior, if enabled.
- [ ] Test unexpected errors do not expose stack traces or internal details.

## Phase 2 — User registration and validation

- [ ] **Positive:** Valid registration creates a standard user and returns a safe profile.
- [ ] **Positive:** Password is stored hashed and is not returned in the response.
- [ ] **Negative:** Missing required values, malformed email, and invalid password input are rejected.
- [ ] **Boundary:** Duplicate normalized email (including case/whitespace variants) returns conflict.
- [ ] **Security edge:** Request body containing `role: "admin"` cannot create an admin.
- [ ] **Security edge:** Request body containing `userId` cannot choose the created account ID.
- [ ] **Negative:** Password hash and other internal fields are not exposed.

## Phase 3 — Login and JWT authentication

- [ ] **Positive:** Valid credentials return a JWT and safe user profile.
- [ ] **Negative:** Wrong password and unknown email return generic authentication failures.
- [ ] **Negative:** Missing, malformed, expired, or invalid-signature JWT is rejected.
- [ ] **Positive/negative:** Valid user token grants user access but not admin access; admin token grants admin access.
- [ ] **Security edge:** Body-supplied `role` or `userId` does not alter identity or authorization.
- [ ] **Security edge:** Responses and logs do not reveal password hashes or JWT secrets.

## Phase 4 — Event creation and validation

- [ ] **Positive:** Admin creates an event with valid name, venue, category, UTC start time, INR price with at most two decimal places, and positive capacity.
- [ ] **Authorization:** Unauthenticated and non-admin callers cannot create events.
- [ ] **Negative:** Missing fields, invalid category, invalid timestamp, and invalid price are rejected.
- [ ] **Boundary:** Reject zero/negative/non-integer seat count; test the agreed price lower bound.
- [ ] **Boundary:** Test creation at/past the start-time boundary according to the final policy.
- [ ] **Integrity:** Server generates unique event code; client cannot choose or later change it.
- [ ] **Invariant:** New event has `availableSeats === totalSeats`.
- [ ] **Security edge:** Caller-supplied `availableSeats` cannot bypass the invariant.

## Phase 5 — Event listing and search

- [ ] **Authorization:** Unauthenticated listing and search are rejected.
- [ ] **Positive:** Upcoming non-deleted events are listed in start-time order.
- [ ] **Boundary:** Events at or before `startsAt <= now` are excluded.
- [ ] **Positive:** Search independently filters by name, venue, category, date range, and price range.
- [ ] **Positive:** Multiple filters combine correctly.
- [ ] **Boundary:** `from` is inclusive and `to` is exclusive.
- [ ] **Negative:** Invalid timestamps, reversed date ranges, invalid price values, more than two decimal places, and `minPriceRupees > maxPriceRupees` are rejected.
- [ ] **Pagination:** Default page/limit and configured maximum limit work; invalid values are rejected or normalized as specified.
- [ ] **Edge:** Sold-out upcoming events are returned with `availableSeats: 0`.
- [ ] **Edge:** Soft-deleted events are excluded.

## Phase 6 — Event update and deletion

- [ ] **Authorization:** Only admins can update or soft-delete.
- [ ] **Positive:** Admin can update allowed fields.
- [ ] **Negative:** Unknown event ID returns not found; malformed updates return validation errors.
- [ ] **Integrity:** Event code is immutable; clients cannot directly set seat counts.
- [ ] **Price snapshot edge:** Updating event price does not alter existing booking prices.
- [ ] **Soft-delete:** Event is marked deleted and excluded from discovery; event and booking history remain present.
- [ ] **Booking edge:** Soft-deleted event cannot receive new bookings.
- [ ] **Policy edge:** Verify agreed behavior for changing event details/dates with existing bookings.

## Phase 7 — Add seats

- [ ] **Authorization:** Only admins can add seats.
- [ ] **Positive:** Adding `N` seats increases both `totalSeats` and `availableSeats` by exactly `N`.
- [ ] **Negative:** Reject zero, negative, decimal, missing, and malformed seat amounts.
- [ ] **Edge:** Missing or soft-deleted event returns the specified error.
- [ ] **Invariant:** Seat invariant remains true after the operation.
- [ ] **Concurrency:** Concurrent additions do not lose updates or violate the invariant.

## Phase 8 — Ticket booking

- [ ] **Positive:** Authenticated user books a valid quantity; booking uses JWT identity and decrements availability by exactly `tickets`.
- [ ] **Negative:** Reject zero, negative, decimal, missing, and malformed ticket counts.
- [ ] **Boundary:** Booking exactly all remaining seats succeeds; booking one more than available fails.
- [ ] **Negative:** Reject booking for a missing, soft-deleted, or started event.
- [ ] **Integrity:** Failed booking creates no booking and does not change availability.
- [ ] **Price snapshot:** `unitPriceRupees` is the event price at booking time; `totalPriceRupees === unitPriceRupees * tickets`, to two decimal places.
- [ ] **Security edge:** Body-supplied `userId` cannot change booking owner.
- [ ] **Concurrency — oversell:** With one seat available, submit multiple bookings concurrently; no more than one ticket is confirmed and final availability is zero.
- [ ] **Concurrency — capacity:** With `N` seats, successful concurrent bookings cannot confirm more than `N` total tickets.
- [ ] **Invariant:** Confirm invariant after both successful and failed concurrent requests.

## Phase 9 — My bookings and cancellation

- [ ] **Positive:** `/api/bookings/me` returns the authenticated user’s bookings only.
- [ ] **Security edge:** Supplying another `userId` in body/query cannot expose another user's bookings.
- [ ] **Positive:** Booking owner cancels strictly before event start.
- [ ] **Authorization:** Non-owner cannot cancel.
- [ ] **Boundary:** Cancellation at exactly the event start and after start is rejected.
- [ ] **Integrity:** Successful cancellation sets status and `cancelledAt`, preserving booking ID, ticket count, and price snapshot.
- [ ] **Exactly once:** Repeating cancellation does not restore seats twice.
- [ ] **Concurrency:** Simultaneous cancellation attempts restore seats exactly once.
- [ ] **Soft-delete edge:** A booking for a soft-deleted event remains viewable and can be cancelled before start.
- [ ] **Invariant:** Restored availability never exceeds `totalSeats`.

## Phase 10 — Integration testing

- [ ] Test register → login → authenticated event search → booking → view own booking → cancellation.
- [ ] Test admin provisioning and admin-only create/update/delete/add-seats routes.
- [ ] Test user cannot invoke admin endpoints or cancel another user’s booking.
- [ ] Test event price changes do not affect historical booking snapshots.
- [ ] Test soft deletion preserves bookings and prevents new bookings.
- [ ] Test seat counts match confirmed bookings across success, failure, cancellation, and concurrency cases.
- [ ] Run concurrency scenarios against the MongoDB test deployment used for transaction/atomicity validation.
- [ ] Run focused tests after each phase, then the full backend Jest suite.
- [ ] Verify consistent status codes and error response shapes across all endpoints.

## Completion criteria

- [ ] All business-rule tests pass, including seat invariant and concurrent booking/cancellation tests.
- [ ] No test depends on wall-clock timing; time boundaries use a controlled clock.
- [ ] Failed requests leave no partial booking or inventory changes.
- [ ] Authorization, ownership, and request-body identity/role protections are covered.
- [ ] The full backend test suite passes before project implementation is considered complete.
