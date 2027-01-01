# Security hardening

This document covers the January 2027 hardening work: Firestore rules, Next.js, browser headers, and email/SMS abuse controls.

## Deploy Firestore rules

Merging this pull request does **not** deploy Firestore rules. After the app that no longer reads or writes polls from the browser is live, deploy the rules from a machine logged into the Firebase project:

```bash
firebase deploy --only firestore:rules
```

Deploy the Next.js app first. The new rules deny all client access to `/polls/{pollId}` documents, so an older frontend would stop loading polls.

To run the rules tests locally:

```bash
npm run test:rules
```

That command starts the Firestore emulator and checks that clients cannot list or mutate polls, and that voters can only write a vote whose document id matches their email.

## What changed in `firestore.rules`

- Poll documents are no longer readable or writable from the client SDK. Knowing a poll id is not enough to fetch the organiser `editToken`.
- Poll create, organiser edits, deletes, admin lists, and portal lists now go through server routes that use the Admin SDK.
- Votes remain readable by poll id so the voting and results pages can show responses. A voter can create or update only `votes/{email}` when the email field matches that id. Vote deletes are organiser-only and go through `/api/organiser/managePoll`.
- Unused `suggestions` and `reviewTokens` subcollections are denied to clients.
- Existing partner, portal user, and rentals rules are unchanged.
- Everything else is denied by default.

Anonymous voters can still overwrite a vote if they know that voter's email. That is the current product identity model.

## Next.js

The app is pinned to Next.js `15.5.31`, the Maintenance LTS release from the 15 December 2026 security advisory. Next 16.5.2 would also patch those issues, but it is a major upgrade and this Pages Router app stays on 15.5. React and `eslint-config-next` were updated to matching versions.

## Browser headers

Responses now send HSTS with `includeSubDomains` and `preload`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and a restrictive `Permissions-Policy`. `X-Powered-By` is disabled. The Content Security Policy is sent as `Content-Security-Policy-Report-Only` until production traffic confirms every third-party host.

## Remaining email and SMS risks

Several reminder routes are still callable without a user session. Some are already retired in production by organiser helpers; others now require `CRON_SECRET` or an organiser edit token. In-memory rate limits help on a single server instance and are weaker across Vercel isolates. Vote documents still include attendee emails, and anyone with a poll id can list those votes.
