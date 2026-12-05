import type { Metadata } from "next";
import Link from "next/link";
import "../../by-nino-library.css";
import "../../yes-once.css";
import { Breadcrumbs } from "../../components/Breadcrumbs";
import { YesOnce } from "../../components/YesOnce";

const title = "You Say Yes Once";
const description =
  "Run a made-up baking shop for a day. Approve what goes with what, and software adds it to every order email that fits.";
const image = { url: "/images/yes-once/share.jpg", width: 1200, height: 630, alt: "Six pairs of baking products to approve, beside three order emails" };

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/demos/yes-once" },
  openGraph: { type: "article", title, description, images: [image] },
  twitter: { card: "summary_large_image", title, description, images: [image] },
};

const credit = (
  <p className="credit">The idea grew out of a shared discussion in 2026 about smarter order emails. The approve-once rules and this demo are later work.</p>
);

export default function YesOncePage() {
  return (
    <div className="demo-detail-page">
      <YesOnce credit={credit} />
      <div className="page-shell yes-once-after">
        <Breadcrumbs items={[{ label: "Sessions", href: "/demos" }, { label: title }]} />
        <p>Another shop you can use: <Link href="/demos/four-layouts">This Shop Won’t Ask</Link></p>
      </div>
    </div>
  );
}
