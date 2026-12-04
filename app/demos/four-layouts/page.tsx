import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../../by-nino-library.css";
import "../../aisles-shop.css";
import { AislesShop } from "../../components/AislesShop";
import { Breadcrumbs } from "../../components/Breadcrumbs";
import { SessionSequence } from "../../components/SessionRecord";
import { demoSessions, getDemoSnapshot } from "../../demos";

const slug = "four-layouts";
const bundled = demoSessions.find((entry) => entry.slug === slug)!;
const image = { url: "/images/aisles/share.jpg", width: 1200, height: 630, alt: bundled.artifact.alt };

export const metadata: Metadata = {
  title: bundled.title,
  description: bundled.summary,
  alternates: { canonical: `/demos/${slug}` },
  openGraph: { type: "article", title: bundled.title, description: bundled.summary, images: [image] },
  twitter: { card: "summary_large_image", title: bundled.title, description: bundled.summary, images: [image] },
};

/** The Aisles session opens as the shop itself. Its nine chapters sit behind it at ./record. */
export default async function AislesShopPage() {
  const { sessions } = await getDemoSnapshot();
  const index = sessions.findIndex((entry) => entry.slug === slug);
  if (index < 0) notFound();

  return (
    <div className="demo-detail-page">
      <AislesShop />
      <div className="page-shell aisles-after">
        <Breadcrumbs items={[{ label: "Sessions", href: "/demos" }, { label: sessions[index].title }]} />
        <SessionSequence previous={sessions[index - 1]} next={sessions[index + 1]} />
      </div>
    </div>
  );
}
