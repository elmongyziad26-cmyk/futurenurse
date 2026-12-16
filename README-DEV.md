# Future Nurse: development build

This folder is the next version of the site, built against a database that lives in the browser.
Nothing here is online yet. The live site (elmongyziad26-cmyk.github.io/futurenurse) is untouched.

## Run it
    npm install
    npm run dev        # opens on a local port
    npx vite build     # builds to dist/

## What is in it
- Questions, flashcards, dictionary, daily question, exam (the same 560-question bank as the live site).
- Accounts: students register with first name, family name, email, password.
- Premium: never self-served. The admin grants it from a student's invitation card, or makes a
  premium code the student redeems on their account page.
- Admin area at #/admin, first visit asks the owner to choose his own admin email and password:
  visits and visitors per day, each student's progress and weakest subject, questions
  (add, edit, hide, import a reviewed batch, publish), subjects and specialties, announcements,
  videos (link or uploaded file), grant or revoke premium.
- Certificates: after a finished exam a student can open and print a certificate (A4 landscape).
- Specialties: 8 groups covering the 25 subjects, extendable in the admin area.

## Where the data lives
`src/db.ts` keeps everything in localStorage, and uploaded video files in IndexedDB.
One browser, one device: visits and students only exist there.
`src/data.ts` merges the shipped question bank with the admin's edits, hidden questions and new ones.

## Making it real
`supabase/schema.sql` is the database for the online version: tables, the premium rules and
row-level security, so the admin area, premium content and each student's progress are protected
by the database and not by the page. `src/db.ts` is the only file that changes.

## Publishing the demo
`./deploy-demo.sh` with GITHUB_TOKEN set pushes the build to /futurenurse/demo/.
