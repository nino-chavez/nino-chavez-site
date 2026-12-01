# Audit captures live in Git history

The repository keeps only media that the site, a test or a page in the repository loads. Audit
screenshots are evidence of past work. They stay in Git history and leave the current tree. The
owner set this rule on 2026-12-01.

## What left the tree on 2026-12-01

The last commit that holds every file below is `3b9de61`.

| Folder | Files | MiB |
|---|---|---|
| `docs/audit/2026-09-29-frontend-implementation/evidence` | 219 | 14.06 |
| `docs/audit/2026-09-29-critical-frontend/evidence` | 50 | 9.62 |
| `docs/audit/2026-09-29-assessment-challenge/evidence` | 8 | 1.17 |
| Total | 277 | 24.85 |

222 PNG and 55 JPEG images left. Every verdict, review, brief, manifest and JSON receipt in
those folders is still here, and so are the findings ledgers that `AGENTS.md` and
`tests/audit-regression.test.mjs` name.

## What stayed

- `work-a-mobile.jpg`, `work-b-mobile.jpg` and `work-c-mobile.jpg` in
  `docs/audit/2026-09-29-frontend-implementation/evidence`. The page
  `docs/design/work-concepts/comparison.html` loads them.

## Not assessed in this pass

Only `docs/audit` was in scope. Media under `docs/design/concepts`,
`docs/design/referral-concepts`, `art-direction`, `research` and `_archive` was not looked at.

## Records that point at removed files

The reviews, verdicts, briefs and capture manifests in the three audit folders name captures
that are no longer in the tree. So do `docs/audit/2026-09-30-site-model/RED-TEAM-ASSESSMENT.md`
and the file list in `docs/design/concepts/20260930/implementation/main-snapshot.json`. Their
text is unchanged, and each capture resolves at `3b9de61`.

## Getting a file back

To read one file, run `git show 3b9de61:<path> > <file>`. To look at a whole folder, run
`git checkout 3b9de61 -- <folder>`, and undo it afterwards with
`git restore --staged --worktree <folder>`. Do not commit the restored files.

## New captures

`docs/AUDIT-PLAN.md` sends new audit captures to `docs/audit/evidence/<sha>/`, and `.gitignore`
already ignores the `shots/` and `html/` folders there, because screenshots and rendered HTML
can be rebuilt from a commit. The JSON reports beside them are tracked. The September audits
wrote their screenshots into their own `evidence` folders, which that rule did not cover.
