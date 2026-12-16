The panel recommendations discussed on 9 December 2026 are implemented in the web workspace and its API. The fixed learning modules remain the core curriculum. Teacher-authored reading activities appear alongside the existing material and homework flows.

| Recommendation | Implementation |
| --- | --- |
| Teacher temporary password and pending status | Newly created teachers stay pending through email verification and password rotation. A subsequent login activates the account. Both role-protected API routes and direct database access enforce the pending status. |
| Email verification tips | Removed the two explanatory cards below the verification form. Email verification remains enabled. |
| Assigned classes and grade levels | Removed grade-wide automatic roster assignment. Section membership determines the teacher roster and lesson access. Admin section creation validates the adviser’s assigned grade. |
| Section during enrollment | Parents can choose an existing section in the selected grade, or leave the administrator to assign it later. Teacher student lists have a class filter. |
| Teacher adds words, phrases, and sentences | “Mga Gawain sa Pagbasa” in the teacher’s Mga Aralin page accepts up to 30 text items per activity, a class, an instructional level, and optional meanings. Teachers can assign practice or reading homework with a deadline. |
| System reads added content | Student activities use the shared Filipino TTS, normal/slow playback, microphone recognition, server transcript comparison, and saved per-item attempts. Teachers can inspect current classroom results. Client-supplied targets and scores are ignored. |
| Pure Tagalog and stress | New learning controls and feedback use Tagalog. Text preserves Unicode tuldik and distinct homographs, such as búkas and bukás. The teacher sees a preview and has accent-entry buttons; the student sees syllable boundaries and underlined stressed syllables. Existing Filipino voice restrictions remain in use. |
| Improve error and syllable feedback | Existing module/practice results and teacher-created activities return guides for omitted or substituted target words. These use the shared Filipino syllabifier and retain the teacher’s marked text. |
| Feedback by level | Praise and encouragement differ for Beginner, Intermediate, and Advanced. User-facing level and score labels are Tagalog. |
| Searchable dropdowns and cohesive date controls | Existing native select and date/time/month controls now use shared searchable dropdowns and styled calendar/time controls. Dropdowns support keyboard navigation and work inside dialogs. |

Speech scores compare recognized text. They do not measure acoustic stress, rhythm, or vowel quality. A matching unaccented transcript cannot establish that a learner pronounced the correct stress of a homograph. Tuldik is a pronunciation guide, not a claim of automatic stress diagnosis. Teachers should listen to generated examples before giving new material to a class.

Reading activities store separate supplemental results. They do not rewrite the fixed module sequence or grant module XP. Homework completion counts attempted items and preserves actual scores; learners can retry. Published content is kept stable for results and can be archived.

Before using the new flows against Supabase, apply these migrations in order:

1. `075_teacher_recommendations.sql`
2. `076_teacher_reading_activities.sql`
3. `077_classroom_access_guards.sql`

Confirm that existing pupils have section memberships before migration 075. It archives links that have no matching classroom membership in `roster_scope_migration_archive`, then removes those links from the active roster. Student accounts and their reading history are retained. Class links are maintained by membership triggers afterward. Existing active teacher accounts are not forced through onboarding; newly created accounts are.

The migrations have been executed against disposable local PostgreSQL, including role and storage restrictions, RPC access, retry idempotency, classroom isolation, and target/score integrity. They have not been applied to the live Supabase database. This workspace has an application service key, but no configured database-owner migration connection.

Validation commands and evidence:

- `node scripts/verify-recommendations.mjs` — TypeScript, production build, backend tests, UI tests, and source lint. Generated artifacts are excluded from the source lint scope.
- `node scripts/qa-recommendations-sql.mjs` — 16 integration checks on a fresh disposable database.
- `node scripts/qa-recommendations-browser.mjs` — synthetic teacher/student/admin/parent browser flows, with desktop and mobile screenshots.
- Reports and screenshots: `output/recommendations/`. The latest full suites passed 722 backend tests (2 staging checks skipped) and 335 UI tests. Source lint has no errors and 11 existing warnings.

Browser tests simulate recognized microphone text and use isolated accounts and API responses. They do not call the live audio provider or validate pronunciation by listening. Actual Filipino audio and recordings from the intended classroom still need a human listening check. Two existing backend staging tests remain skipped without their staging configuration.

Two items remain outside this implementation:

- The final handwritten authentication recommendation is unreadable to both the user and implementer, so its meaning needs confirmation before a change is specified.
- Research manuscript revisions (respondent interpretation, demographics, and conclusions) require the manuscript and actual survey results. No respondent data was invented.

This implementation covers the current web repository and API. Separate mobile clients would need to consume the new reading-activity endpoints to expose the new activities.
