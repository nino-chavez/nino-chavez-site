import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../../../by-nino-library.css";
import { SessionRecord } from "../../../components/SessionRecord";
import { getDemoStory } from "../../../demo-stories";
import { aislesRecord, getDemoSnapshot } from "../../../demos";

const slug = "four-layouts";

export const metadata: Metadata = {
  title: aislesRecord.title,
  description: "How the Aisles prototype inferred who was shopping and built a page to fit, in nine chapters.",
  alternates: { canonical: `/demos/${slug}/record` },
};

export default async function AislesRecordPage() {
  const { sessions } = await getDemoSnapshot();
  const index = sessions.findIndex((entry) => entry.slug === slug);
  const entry = sessions[index];
  const story = entry && (await getDemoStory("session", slug, entry.storyHref));
  if (!story) notFound();

  return (
    <SessionRecord
      entry={{ ...entry, ...aislesRecord }}
      story={story}
      recordId={`S${String(index + 1).padStart(2, "0")}`}
      previous={sessions[index - 1]}
      next={sessions[index + 1]}
      parent={{ title: entry.title, href: entry.href.replace("https://ninochavez.co", "") }}
    />
  );
}
