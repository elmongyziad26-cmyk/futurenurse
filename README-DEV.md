# Future Nurse: development build

Two sites come out of this one source:

- the public site, built with no admin code in it at all (`/futurenurse/demo/`)
- the founder's site, with the admin screens and a fixed demo login (`/futurenurse/<secret>/`)

`owner-path.txt` holds the folder name of the founder site. Do not put it anywhere the public
build can read: it is copied into the deploy only.

## Run it
    npm install
    npm run dev                                  # public version, no admin
    ADMIN_BUILD=1 npm run dev                    # founder version, admin at #/admin
    npx vite build                               # public build
    ADMIN_BUILD=1 npx vite build                 # founder build

`__ADMIN__` is set from `ADMIN_BUILD`; it is a literal at build time, so the public bundle
carries no admin route, no admin chunk and no admin wording.

## What is in it
- Questions, flashcards, dictionary, daily question, exam (560-question bank).
- Accounts: first name, family name, email, password.
- Premium: granted by the founder from a student's invitation card, or a premium code the
  student redeems on their account page. Never self-assigned.
- Founder area: visits and visitors per day, each student's progress and weakest subject,
  questions (add, edit, hide, import a reviewed batch, publish), subjects and specialties,
  announcements, videos by link or upload, grant or revoke premium, certificates.
- Certificates: after a finished exam, printable as one A4 landscape page.
- Specialties: 8 groups covering the 25 subjects, extendable.

## Where the data lives
`src/db.ts` keeps everything in localStorage (video files in IndexedDB). One browser, one device.
`src/data.ts` merges the question bank with the founder's edits, hidden questions and new ones.
Both sites share one origin, so the same browser shares one store.

## Making it real
`supabase/schema.sql` is the database for the online version: tables, premium rules and
row-level security, so the founder area, premium content and each student's progress are
protected by the database and not by the page. `src/db.ts` is the only file that changes.

## Publishing
`GITHUB_TOKEN=... ./deploy-demo.sh` builds both and pushes them to gh-pages.
