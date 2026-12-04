import type { Metadata } from "next";
import "../../by-nino-library.css";
import { notFound } from "next/navigation";
import { SessionRecord } from "../../components/SessionRecord";
import { getDemoStory } from "../../demo-stories";
import {
  demoSessions as fallbackDemoSessions,
  getDemoSnapshot,
} from "../../demos";

export function generateStaticParams() {
  return fallbackDemoSessions.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const { sessions } = await getDemoSnapshot();
  const entry = sessions.find((session) => session.slug === slug);

  if (!entry) return {};

  return {
    title: entry.title,
    description: entry.summary,
    alternates: { canonical: `/demos/${entry.slug}` },
  };
}

export default async function DemoSessionPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { sessions: demoSessions, techniques: appliedTechniques } =
    await getDemoSnapshot();
  const index = demoSessions.findIndex((entry) => entry.slug === slug);

  if (index < 0) {
    notFound();
  }

  const entry = demoSessions[index];
  const story = await getDemoStory("session", entry.slug, entry.storyHref);
  if (!story) {
    notFound();
  }
  const previous = demoSessions[index - 1];
  const next = demoSessions[index + 1];
  const recordId = `S${String(index + 1).padStart(2, "0")}`;
  const relatedTechnique = entry.relatedTechniqueSlug
    ? appliedTechniques.find(
        (technique) => technique.slug === entry.relatedTechniqueSlug,
      )
    : undefined;

  return (
    <SessionRecord
      entry={entry}
      story={story}
      recordId={recordId}
      relatedTechnique={relatedTechnique}
      previous={previous}
      next={next}
    />
  );
}
