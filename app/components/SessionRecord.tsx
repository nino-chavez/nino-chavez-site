import Link from "next/link";
import type { DemoStory as DemoStoryRecord } from "../demo-stories";
import type { AppliedTechnique, DemoSession } from "../demos";
import { Breadcrumbs } from "./Breadcrumbs";
import { DemoStory } from "./DemoStory";

type Neighbor = Pick<DemoSession, "slug" | "title"> | undefined;

/** The links to the sessions before and after this one. */
export function SessionSequence({ previous, next }: { previous: Neighbor; next: Neighbor }) {
  return (
    <nav className="sequence-navigation" aria-label="Demo sequence">
      {previous ? (
        <Link href={`/demos/${previous.slug}`}>
          <span>← Previous session</span>
          <strong>{previous.title}</strong>
        </Link>
      ) : (
        <Link href="/demos#sessions">
          <span>Sequence start</span>
          <strong>Return to all sessions</strong>
        </Link>
      )}
      {next ? (
        <Link href={`/demos/${next.slug}`}>
          <span>Next session →</span>
          <strong>{next.title}</strong>
        </Link>
      ) : (
        <Link href="/demos">
          <span>Sequence complete</span>
          <strong>Return to Sessions</strong>
        </Link>
      )}
    </nav>
  );
}

/** A session told as a chaptered story, with what it shows and what to reuse. */
export function SessionRecord({
  entry,
  story,
  recordId,
  relatedTechnique,
  previous,
  next,
  parent,
}: {
  entry: Pick<DemoSession, "title" | "summary" | "audience" | "evidence" | "practice">;
  story: DemoStoryRecord;
  recordId: string;
  relatedTechnique?: AppliedTechnique;
  previous: Neighbor;
  next: Neighbor;
  /** The page this story sits behind, when it is not the session's own page. */
  parent?: { title: string; href: string };
}) {
  return (
    <div className="detail-page demo-detail-page">
      <div className="page-shell demo-story-breadcrumbs">
        <Breadcrumbs
          items={[
            { label: "Sessions", href: "/demos" },
            ...(parent ? [{ label: parent.title, href: parent.href }] : []),
            { label: entry.title },
          ]}
        />
        <p className="record-maker">Created and presented by Nino Chavez.</p>
      </div>

      <DemoStory story={story} recordLabel={`Session ${recordId}`} />

      <div className="page-shell demo-record-context">
        <header className="demo-record-context__header">
          <div>
            <p className="eyebrow">What happened</p>
            <h2>{entry.title}</h2>
            <p>{entry.summary}</p>
          </div>
          <dl className="fact-list">
            <div>
              <dt>Collection</dt>
              <dd>Ways of Working</dd>
            </div>
            <div>
              <dt>Record</dt>
              <dd>{recordId}</dd>
            </div>
            <div>
              <dt>Format</dt>
              <dd>Session</dd>
            </div>
          </dl>
        </header>

        <section className="session-reading" aria-labelledby="session-audience">
          <div>
            <span>01 / Reader</span>
            <h2 id="session-audience">Who this is for</h2>
            <p>{entry.audience}</p>
          </div>
          <div>
            <span>02 / Evidence</span>
            <h2>What the session shows</h2>
            <p>{entry.evidence}</p>
          </div>
          <div>
            <span>03 / Practice</span>
            <h2>What to reuse</h2>
            <p>{entry.practice}</p>
            {relatedTechnique ? (
              <Link
                className="related-callout"
                href={`/demos/applied/${relatedTechnique.slug}`}
              >
                <span>Applied technique</span>
                <strong>{relatedTechnique.title}</strong>
                <small>{relatedTechnique.summary}</small>
              </Link>
            ) : null}
          </div>
        </section>

        <SessionSequence previous={previous} next={next} />
      </div>
    </div>
  );
}
