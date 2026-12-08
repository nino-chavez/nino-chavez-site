import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { redirectTarget, render, stopWorker, visibleDocument } from "./worker.mjs";

const templateRoot = new URL("../", import.meta.url);
after(stopWorker);

// The text of <title>, entities decoded. A renderer may or may not escape an
// apostrophe or quote in text (React's server renderer did; vinext 1.0's metadata
// does not), and both are valid HTML, so compare what a reader sees.
function titleText(html) {
  // The document's title is the one in <head>; an inline SVG diagram in the body
  // can carry its own <title>.
  const raw = html.split("</head>")[0].match(/<title>([^<]*)<\/title>/)?.[1];
  return raw
    ?.replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function htmlFor(path) {
  const response = await render(path);
  assert.equal(response.status, 200, `${path} should render`);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  return (await response.text()).replaceAll("<!-- -->", "");
}

function jsonLdNodes(html) {
  return [...html.matchAll(/<script\b(?=[^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)]
    .flatMap(([, value]) => {
      const data = JSON.parse(value);
      return data["@graph"] ?? [data];
    });
}

function personNode(html, path) {
  const person = jsonLdNodes(html).find((node) => node["@type"] === "Person");
  assert.ok(person, `${path} should render a Person JSON-LD node`);
  return person;
}

test("shared activity loads once on public entrances and stays off private review", async () => {
  for (const path of ["/", "/work/blueprint", "/photography", "/blog", "/demos"]) {
    const html = await htmlFor(path);
    const scripts = [...html.matchAll(/<script\b[^>]*>/g)]
      .map(([tag]) => tag)
      .filter((tag) => tag.includes('src="/photography/site-activity.js?v=1"'));
    assert.equal(scripts.length, process.env.SITE_VISIBILITY === "public" ? 1 : 0, path);
    if (scripts.length) {
      assert.match(scripts[0], /data-site-navigation="react"/);
      assert.match(scripts[0], /\bdefer(?:=|\s|>)/);
    }
  }
});

test("public entrances keep their own canonical URL on the shared domain", async () => {
  for (const [path, canonical] of [
    ["/", "https://ninochavez.co/"],
    ["/work?domain=Volleyball", "https://ninochavez.co/work"],
    ["/demos", "https://ninochavez.co/demos"],
    ["/learn", "https://ninochavez.co/learn"],
    ["/learn/builder", "https://ninochavez.co/learn/builder"],
    ["/blog", "https://ninochavez.co/blog"],
    ["/about", "https://ninochavez.co/about"],
    ["/now", "https://ninochavez.co/now"],
    ["/links", "https://ninochavez.co/links"],
    ["/cv", "https://ninochavez.co/cv"],
    ["/privacy", "https://ninochavez.co/privacy"],
    ["/search?q=Blueprint", "https://ninochavez.co/search"],
  ]) {
    const html = await htmlFor(path);
    const links = [...html.matchAll(/<link\b(?=[^>]*rel="canonical")[^>]*>/g)];
    assert.equal(links.length, 1, `${path} has one canonical`);
    // Compared as parsed URLs: the URL standard makes "https://ninochavez.co" and
    // "https://ninochavez.co/" the same address, and vinext 1.0 emits the first.
    assert.equal(new URL(links[0][0].match(/href="([^"]+)"/)?.[1]).href, new URL(canonical).href, path);
  }
});

test("connects the homepage and person endpoint to one verified Person entity", async () => {
  const [homeHtml, aboutHtml, cvHtml, endpoint] = await Promise.all([
    htmlFor("/"),
    htmlFor("/about"),
    htmlFor("/cv"),
    render("/api/person.json"),
  ]);
  assert.equal(endpoint.status, 200);
  const endpointPerson = await endpoint.json();
  const relatedEndpoints = await Promise.all(
    ["contact", "expertise", "experience"].map(async (name) => {
      const path = `/api/${name}.json`;
      const response = await render(path);
      assert.equal(response.status, 200, path);
      return [path, await response.json()];
    }),
  );
  const homeNodes = jsonLdNodes(homeHtml);
  const homePerson = personNode(homeHtml, "/");
  const website = homeNodes.find((node) => node["@type"] === "WebSite");
  assert.ok(website, "/ should render a WebSite JSON-LD node");

  const expectedCore = {
    "@id": "https://ninochavez.co/#person",
    "@type": "Person",
    name: "Nino Chavez",
    alternateName: "Antonino Chavez",
    url: "https://ninochavez.co",
    image: "https://ninochavez.co/work/nino.jpg",
    sameAs: [
      "https://www.linkedin.com/in/nino-chavez/",
      "https://github.com/nino-chavez",
      "https://www.instagram.com/nino.chavez.photo/",
      "https://soundcloud.com/ni-no-cha-vez",
    ],
  };

  for (const [path, person] of [
    ["/", homePerson],
    ["/about", personNode(aboutHtml, "/about")],
    ["/cv", personNode(cvHtml, "/cv")],
    ["/api/person.json", endpointPerson],
    ...relatedEndpoints.map(([path, data]) => [path, data.about]),
  ]) {
    for (const [field, expected] of Object.entries(expectedCore)) {
      assert.deepEqual(person[field], expected, `${path}: ${field}`);
    }
  }
  assert.deepEqual(relatedEndpoints[0][1].sameAs, expectedCore.sameAs);

  assert.equal(website["@id"], "https://ninochavez.co/#website");
  assert.equal(website.name, "Nino Chavez");
  assert.equal(website.url, "https://ninochavez.co");
  assert.deepEqual(website.publisher, { "@id": expectedCore["@id"] });
  const canonical = homeHtml.match(/<link\b(?=[^>]*rel="canonical")[^>]*>/)?.[0];
  assert.ok(canonical, "/ should retain its canonical link");
  assert.equal(
    new URL(canonical.match(/href="([^"]+)"/)?.[1]).href,
    "https://ninochavez.co/",
  );
  const robotsTag = homeHtml.match(/<meta\b(?=[^>]*name="robots")[^>]*>/)?.[0];
  const directives = (robotsTag?.match(/content="([^"]*)"/)?.[1] ?? "")
    .split(",").map((directive) => directive.trim().toLowerCase());
  assert.ok(directives.includes(process.env.SITE_VISIBILITY === "public" ? "index" : "noindex"));
  assert.ok(!directives.includes(process.env.SITE_VISIBILITY === "public" ? "noindex" : "index"));
});

test("server-renders the selected Masthead home", async () => {
  const response = await render("/");
  const html = (await response.text()).replaceAll("<!-- -->", "");

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(
    response.headers.get("referrer-policy"),
    "strict-origin-when-cross-origin",
  );

  assert.match(html, /id="masthead"/);
  assert.match(html, /<h1 class="wordmark"><a\b(?=[^>]*href="\/")[^>]*>Nino <span>Chavez<\/span><\/a><\/h1>/);
  assert.match(html, /Nino Chavez — Product architect and builder/);
  assert.match(html, /Product architect and builder in Chicago/);
  assert.match(html, /id="about"/);
  const statement = html.match(/<p class="statement">[\s\S]*?<\/p>/)?.[0];
  assert.ok(statement, "home should include the authored statement");
  assert.equal(
    statement.replace(/<span class="visually-hidden">[^<]*<\/span>/g, "").replace(/<[^>]+>/g, ""),
    "I’m a product architect in Chicago. Outside work, I run volleyball events, take photographs, write, and DJ.",
  );
  for (const href of ["/work", "https://letspepper.com/", "https://ninochavez.co/photography/albums", "https://ninochavez.co/blog/archive", "https://soundcloud.com/ni-no-cha-vez"]) {
    assert.match(statement, new RegExp(`href="${escapeRegExp(href)}"`));
  }
  assert.match(html, /src="\/work\/nino\.jpg"[^>]*alt="Portrait of Nino Chavez"|alt="Portrait of Nino Chavez"[^>]*src="\/work\/nino\.jpg"/);
  const mast = html.match(/<header\b[^>]*class="mast"[^>]*>[\s\S]*?<\/header>/)?.[0];
  assert.ok(mast, "home should include the Masthead header");
  for (const [name, href] of [
    ["Work", "/work"],
    ["Writing", "https://ninochavez.co/blog/archive"],
    ["Photography", "https://ninochavez.co/photography/albums"],
    ["About", "/about"],
    ["Email", "mailto:nino@ninochavez.co"],
  ]) {
    assert.match(mast, new RegExp(`href="${escapeRegExp(href)}"[^>]*>${name}(?:<|\\s)`));
  }
  assert.match(html, /id="projects"/);
  assert.match(html, /id="contact"/);
  assert.match(html, /Selected work/);
  for (const [name, src, alt, descriptor] of [
    ["Minder", "/work/minder.jpg", "Minder app preview showing a fictional sample day", "Activities, tasks, and selected calendars in one view of your day."],
    ["Rally HQ", "/work/rally-hq.webp", "Rally HQ tournament interface", "Tournament registration, brackets, schedules, and live court scoring."],
    ["The Rotation", "/work/rotation.png", "The Rotation schedule and must-watch match cards", "Find college volleyball matches and where to watch them."],
  ]) {
    assert.match(html, new RegExp(`src="${escapeRegExp(src)}"[^>]*alt="${escapeRegExp(alt)}"`));
    assert.match(html, new RegExp(`>${escapeRegExp(name)}(?:<|\\s)`));
    assert.match(html, new RegExp(escapeRegExp(descriptor)));
  }
  assert.match(html, /Published app preview; fictional sample day\./);
  assert.match(html, /href="https:\/\/ninochavez\.co\/blog\/archive"[^>]*>Writing(?:<|\s)/);
  assert.match(html, /href="https:\/\/ninochavez\.co\/photography\/albums"[^>]*>Photography(?:<|\s)/);
  assert.match(html, /href="\/work"/);
  const footer = html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer, "the Masthead stream should include its own footer");
  assert.match(footer, /href="\/privacy"[^>]*>Privacy<\/a>/);
  assert.ok((footer.match(/<a\b/g) ?? []).length >= 3, "the footer keeps ordinary discovery links");
  assert.doesNotMatch(html, /class="profile-header"/);
  assert.doesNotMatch(html, /class="profile-home"|field-opening|home-hero-frame/);
});

test("inner profile pages retain the existing document header", async () => {
  const html = await htmlFor("/work");
  const header = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0];
  assert.ok(header);
  for (const href of [
    "/",
    "https://ninochavez.co/blog/archive",
    "https://ninochavez.co/photography/albums",
    "/links",
    "mailto:nino@ninochavez.co",
  ]) {
    assert.match(header, new RegExp(`href="${escapeRegExp(href)}"`));
  }
  assert.doesNotMatch(html, /id="masthead"/);
  assert.doesNotMatch(html, /site-navigation-dialog|Search this site|menu-button/);
});

test("preserves the canonical entity endpoints and generated root sitemap", async () => {
  const [person, expertise, experience, contact, sitemap] = await Promise.all([
    render("/api/person.json"),
    render("/api/expertise.json"),
    render("/api/experience.json"),
    render("/api/contact.json"),
    render("/sitemap.xml"),
  ]);

  for (const response of [person, expertise, experience, contact]) {
    assert.equal(response.status, 200);
    assert.match(
      response.headers.get("content-type") ?? "",
      /^application\/ld\+json/i,
    );
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.equal(response.headers.get("x-frame-options"), "DENY");
  }

  const personData = await person.json();
  const expertiseData = await expertise.json();
  const experienceData = await experience.json();
  const contactData = await contact.json();
  assert.equal(personData.name, "Nino Chavez");
  assert.equal(expertiseData.about.name, "Nino Chavez");
  assert.equal(experienceData.about.name, "Nino Chavez");
  assert.equal(contactData.email, "nino@ninochavez.co");

  assert.equal(sitemap.status, 200);
  assert.match(
    sitemap.headers.get("content-type") ?? "",
    /^application\/xml/i,
  );
  const sitemapXml = await sitemap.text();
  // 2026-12-04: 74 urls. The Aisles chapters gained their own page behind the shop.
  // 2026-10-10: 73 urls, including the volleyball coverage page. The Rally
  // capture technique adds one route to 18 sessions, 12 techniques, 7 learn
  // tracks, work items, and durable pages. The
  // doesNotMatch guards below are the real contract; this total exists to
  // catch a route silently dropping out of the generated map.
  assert.equal((sitemapXml.match(/<url>/g) ?? []).length, 75);
  assert.match(sitemapXml, /https:\/\/ninochavez\.co\/photography\/coverage/);
  assert.match(sitemapXml, /https:\/\/ninochavez\.co\/demos\/yes-once</);
  assert.match(sitemapXml, /https:\/\/ninochavez\.co\/work\/film-room/);
  assert.doesNotMatch(sitemapXml, /\/work\/whitepapers/);
  assert.doesNotMatch(sitemapXml, /\/work\/presentations/);
  assert.match(sitemapXml, /https:\/\/ninochavez\.co\/demos\/browse-tool/);
  assert.match(sitemapXml, /https:\/\/ninochavez\.co\/learn\/enterprise/);
  assert.doesNotMatch(sitemapXml, /\/api\//);
});

test("finds featured products in Building filters and site search", async () => {
  for (const [query, destination, availability] of [
    ["Minder", "https://apps.apple.com/us/app/minder-your-day/id6803974428", "On the App Store"],
    ["The Rotation", "https://therotation.tv/", "Live website"],
    ["Cutting Board", "https://apps.ninochavez.co/cutting-board/", "Public alpha"],
    ["Yawn", "https://apps.ninochavez.co/yawn/", "Internal alpha"],
    ["Work Library", "https://library.ninochavez.co/commerce/bc-shared-cart-pattern", "Public studies"],
  ]) {
    const [filtered, search] = await Promise.all([
      htmlFor(`/work?q=${encodeURIComponent(query)}`),
      htmlFor(`/search?q=${encodeURIComponent(query)}`),
    ]);
    for (const html of [filtered, search]) {
      assert.ok(html.includes(`href="${destination}"`), `${query} must keep its real destination in search`);
      assert.ok(html.includes(availability), `${query} must retain its availability qualifier`);
    }
    assert.doesNotMatch(filtered, /No work matches these filters/);
  }
});

test("renders the full-volume work and demos collections", async () => {
  const demoSnapshot = JSON.parse(
    await readFile(
      new URL("../app/demo-data.json", import.meta.url),
      "utf8",
    ),
  );
  const sessionCount = demoSnapshot.sessions.length;
  const techniqueCount = demoSnapshot.techniques.length;
  const [
    workHtml,
    filteredWorkHtml,
    emptyWorkHtml,
    demosHtml,
    filteredDemosHtml,
    emptyDemosHtml,
  ] = await Promise.all([
    htmlFor("/work?view=all"),
    htmlFor("/work?domain=Publishing&state=live"),
    htmlFor("/work?q=no-such-work"),
    htmlFor("/demos"),
    htmlFor("/demos?type=technique"),
    htmlFor("/demos?q=no-such-demo"),
  ]);

  assert.match(workHtml, /<h1>Work<\/h1>/);
  const selectedHtml = await htmlFor("/work");
  assert.match(selectedHtml, /Selected work/);
  assert.match(selectedHtml, /href="\/work\?view=all"/);
  assert.doesNotMatch(visibleDocument(selectedHtml), /class="library-controls"/);
  assert.match(workHtml, /Minder/);
  assert.match(workHtml, /The Rotation/);
  assert.match(workHtml, /Cutting Board/);
  assert.match(workHtml, /Yawn/);
  assert.match(workHtml, /Source-backed publications and private handoffs/);
  assert.match(selectedHtml, /Public draft/);
  assert.match(workHtml, /id="work-library"/);
  assert.match(workHtml, /Status says what is available today/);
  assert.match(workHtml, /34<\/strong> shown/);
  assert.doesNotMatch(workHtml, /Nothing selected/);
  assert.doesNotMatch(workHtml, /objects in view/);
  assert.match(workHtml, /Blueprint/);
  assert.match(workHtml, /Rally HQ/);
  assert.match(workHtml, /Commerce architecture/);
  assert.match(workHtml, /published/);
  assert.match(workHtml, /experience/);
  assert.match(workHtml, /maintained/);
  assert.match(workHtml, /28 Jul/);
  const filteredDocument = visibleDocument(filteredWorkHtml);
  assert.match(filteredDocument, /2 active filters/);
  assert.match(filteredDocument, /Signal Dispatch/);
  assert.doesNotMatch(filteredDocument, /Blueprint/);
  assert.match(emptyWorkHtml, /No work matches these filters/);
  assert.match(emptyWorkHtml, /query “no-such-work”/);
  assert.match(emptyWorkHtml, /Search the whole site for “no-such-work”/);

  assert.match(demosHtml, /How the work gets done/);
  assert.match(demosHtml, /<h1>Sessions<\/h1>/);
  // The page may render from the live index, which can run ahead of the
  // bundled snapshot while a new record is mid-publish. Assert the rendered
  // counts are internally consistent and never behind the bundle.
  const heroCounts = Object.fromEntries(
    [...demosHtml.matchAll(
      /<strong>(\d+)<\/strong><span>(Sessions|Techniques)<\/span>/g,
    )].map((m) => [m[2], Number(m[1])]),
  );
  assert.ok(heroCounts.Sessions >= sessionCount);
  assert.ok(heroCounts.Techniques >= techniqueCount);
  assert.match(demosHtml, /See the work as it happened/);
  assert.match(demosHtml, /Reuse a tested technique/);
  assert.match(
    demosHtml,
    new RegExp(
      `${heroCounts.Sessions + heroCounts.Techniques}<\\/strong> sessions and techniques in view`,
    ),
  );
  assert.match(demosHtml, /Full sessions/);
  assert.match(demosHtml, /Techniques/);
  assert.match(demosHtml, /S01/);
  assert.match(
    demosHtml,
    new RegExp(`A${String(techniqueCount).padStart(2, "0")}`),
  );
  assert.match(demosHtml, /S01[\s\S]*Twelve Messages/);
  assert.match(demosHtml, /A01[\s\S]*Two Ways to Draw a System/);
  assert.match(demosHtml, /The Sycophancy Was in the Config/);
  assert.match(demosHtml, /One Component I Didn&#x27;t Already Have/);
  assert.match(demosHtml, /Run the Subtraction Before You Install/);
  assert.match(demosHtml, /Two Ways to Draw a System/);
  assert.match(demosHtml, /href="\/demos\/config-probe"/);
  assert.match(demosHtml, /href="\/demos\/applied\/config-probe"/);
  assert.match(demosHtml, /href="\/demos\/adopt-or-skip"/);
  assert.match(demosHtml, /href="\/demos\/applied\/adopt-or-skip"/);
  assert.doesNotMatch(demosHtml, /Three sessions, shown in their own form/);
  assert.doesNotMatch(
    demosHtml,
    /href="https:\/\/demos\.ninochavez\.co/,
  );

  const filteredDemosDocument = visibleDocument(filteredDemosHtml);
  assert.match(
    filteredDemosDocument,
    new RegExp(
      `${heroCounts.Techniques}<\\/strong> of <strong>${heroCounts.Sessions + heroCounts.Techniques}`,
    ),
  );
  assert.match(filteredDemosDocument, /1 active filter/);
  assert.match(filteredDemosDocument, /Two Ways to Draw a System/);
  assert.doesNotMatch(
    filteredDemosDocument,
    /The Sycophancy Was in the Config/,
  );
  assert.match(
    emptyDemosHtml,
    /No sessions or techniques match these filters/,
  );
  assert.match(emptyDemosHtml, /query “no-such-demo”/);
  assert.match(emptyDemosHtml, /Search the whole site for “no-such-demo”/);
});

test("keeps the complete demo corpus available as native stories", async () => {
  const [index, stories] = await Promise.all([
    readFile(new URL("../app/demo-data.json", import.meta.url), "utf8").then(
      JSON.parse,
    ),
    readFile(
      new URL("../app/demo-stories.json", import.meta.url),
      "utf8",
    ).then(JSON.parse),
  ]);

  assert.equal(stories.schemaVersion, 1);
  assert.equal(stories.sessionCount, index.sessionCount);
  assert.equal(stories.techniqueCount, index.techniqueCount);
  assert.deepEqual(
    stories.sessions.map((story) => story.slug),
    index.sessions.map((entry) => entry.slug),
  );
  assert.deepEqual(
    stories.techniques.map((story) => story.slug),
    index.techniques.map((entry) => entry.slug),
  );
  assert.equal(
    [...stories.sessions, ...stories.techniques].reduce(
      (total, story) => total + story.sectionCount,
      0,
    ),
    // 2026-10-10: 254 across 18 sessions and 12 techniques, from a clean sync
    // at nc-demos 2e39353. Rally contributes six sections. A drop without a sync means a
    // story lost chapters.
    254,
  );

  // This test owns the corpus totals — nothing else should assert them.
  assert.equal(index.sessionCount, 18);
  assert.equal(index.techniqueCount, 12);

  for (const story of [...stories.sessions, ...stories.techniques]) {
    assert.match(story.sourceHash, /^[a-f0-9]{64}$/);
    assert.match(story.sourceRevision, /^[a-f0-9]{40}$/);
    assert.equal(story.sectionCount, story.sections.length);
    assert.equal(
      new Set(story.sections.map((section) => section.id)).size,
      story.sections.length,
      `${story.kind}/${story.slug} should have unique chapter IDs`,
    );
    assert.ok(story.style.includes(".slide"));
    assert.ok(
      story.sections.every((section) => !/<script\b/i.test(section.html)),
      `${story.kind}/${story.slug} should not ship executable source markup`,
    );
  }
});

test("server-renders every session and applied technique as a native route", async () => {
  const index = JSON.parse(
    await readFile(
      new URL("../app/demo-data.json", import.meta.url),
      "utf8",
    ),
  );
  const routes = [
    ...index.sessions.map((entry) => ({
      entry,
      // The Aisles session opens as the shop; its chapters sit behind it.
      path: entry.slug === "four-layouts" ? "/demos/four-layouts/record" : `/demos/${entry.slug}`,
      storyKey: `session-${entry.slug}`,
    })),
    ...index.techniques.map((entry) => ({
      entry,
      path: `/demos/applied/${entry.slug}`,
      storyKey: `technique-${entry.slug}`,
    })),
  ];

  await Promise.all(
    routes.map(async ({ entry, path, storyKey }) => {
      const html = await htmlFor(path);
      assert.ok(
        titleText(html) === `${entry.title} — Nino Chavez`,
        `${path} should use the story title in metadata`,
      );
      assert.match(html, new RegExp(`id="story-${storyKey}"`));
      assert.match(html, /Scroll to read/);
      assert.match(html, /Skip to the record/);
      assert.doesNotMatch(html, /<iframe\b/i);
      assert.doesNotMatch(html, /class="demo-source-frame"/);
    }),
  );
});

test("the order-email demo has its real credit line, not the placeholder", async () => {
  assert.doesNotMatch(await htmlFor("/demos/yes-once"), /Credit goes here/);
});

test("the order-email demo renders as a working shop without JavaScript", async () => {
  const html = await htmlFor("/demos/yes-once");
  assert.match(html, /<h1>You say yes once<\/h1>/);
  assert.equal(html.match(/class="pairing"/g)?.length, 6);
  assert.match(html, /Three of today’s 12 orders/);
  assert.match(html, /isn’t a live product/);
  assert.ok(html.indexOf("What this is") < html.indexOf("<h1>You say yes once"), "the preamble comes before the title");
  assert.match(html, /images\/yes-once\/share\.jpg/);
});

test("the Aisles session opens as the shop and says what it is without JavaScript", async () => {
  const [html, library] = await Promise.all([htmlFor("/demos/four-layouts"), htmlFor("/demos")]);

  assert.equal(titleText(html), "This Shop Won’t Ask — Nino Chavez");
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1);
  assert.match(html, /Aisles is an online store prototype I built in 2026 and have stopped work on\. This is a recreation/);
  assert.match(html, /Haven is a fictional shop/);
  assert.match(html, /href="\/demos\/four-layouts\/record"/);
  for (const shopper of ["Just looking", "In a hurry", "Comparing", "Buying a gift"]) {
    assert.ok(html.includes(shopper), `the ending must show the ${shopper} page`);
  }
  assert.match(library, /This Shop Won’t Ask/);

  const record = await htmlFor("/demos/four-layouts/record");
  assert.match(record, /The full pipeline read from source/, "the chapters keep their own description");
  assert.doesNotMatch(library, /The full pipeline read from source/);
});

test("preserves late chapters, diagrams, and rewritten internal demo links", async () => {
  const [sessionHtml, techniqueHtml] = await Promise.all([
    htmlFor("/demos/agentic-gates"),
    htmlFor("/demos/applied/two-ways"),
  ]);

  assert.equal(
    (
      sessionHtml.match(
        /id="story-session-agentic-gates-s\d+"/g,
      ) ?? []
    ).length,
    9,
  );
  assert.match(sessionHtml, /Make artifacts declare themselves/);
  assert.match(sessionHtml, /Gates lag failures, by definition/);
  assert.match(sessionHtml, /href="\/demos\/said-it-checked"/);

  assert.equal(
    (
      techniqueHtml.match(
        /id="story-technique-two-ways-s\d+"/g,
      ) ?? []
    ).length,
    8,
  );
  assert.match(techniqueHtml, /<svg id="mmd-arch"/);
  assert.match(techniqueHtml, /Audience &times; change-rate/);
  assert.match(techniqueHtml, /href="\/demos\/browse-tool"/);
  assert.doesNotMatch(techniqueHtml, /<iframe\b/i);
});

test("renders seven grounded learning paths without positional placeholders", async () => {
  const learnHtml = await htmlFor("/learn");

  assert.match(learnHtml, /<h1>Guides<\/h1>/);
  assert.match(learnHtml, /Choose what you need to make/);
  assert.match(learnHtml, /Explorer/);
  assert.match(learnHtml, /Enterprise/);
  assert.doesNotMatch(learnHtml, /L0[1-7]/);
  assert.match(learnHtml, /Personal cognitive mirror and bridge to creation/);
  assert.match(learnHtml, /Reusable team skill with quality gates/);
  assert.doesNotMatch(learnHtml, /This seven-way fork belongs here/);

  for (const slug of [
    "explorer",
    "builder",
    "architect",
    "strategist",
    "author",
    "voice",
    "enterprise",
  ]) {
    const html = await htmlFor(`/learn/${slug}`);
    assert.match(html, /See the work behind the path/);
    assert.match(html, /Know whether this is your path/);
    assert.match(html, /5(?:<!-- -->)?\s*stages to the finished work/);
    assert.equal(
      (html.match(/class="learn-level-title"/g) ?? []).length,
      5,
      `${slug} should render five stages`,
    );
    assert.doesNotMatch(html, /Relationship slots|prototype.{0,20}sample/i);
  }

  const builderHtml = await htmlFor("/learn/builder");
  assert.match(builderHtml, /href="\/work\/rally-hq"/);
  assert.match(builderHtml, /href="\/demos\/browse-tool"/);
  assert.match(
    builderHtml,
    /href="\/blog#the-scaffolding-the-agent-doesnt-build"/,
  );
  assert.match(builderHtml, /Deployed production application/);
  assert.doesNotMatch(builderHtml, /create-specchain|Ask BC/);

  const enterpriseHtml = await htmlFor("/learn/enterprise");
  assert.match(
    enterpriseHtml,
    /href="https:\/\/github\.com\/nino-chavez\/agentic-ways-of-working\/tree\/main\/champions"[^>]*target="_blank"/,
  );
  assert.doesNotMatch(enterpriseHtml, /href="\/work\/ai-champions-kit"/);

  const source = await readFile(
    new URL("../app/learn/[track]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /index\s*%\s*\w+\.length/);
});

test("keeps uncategorized writing labeled and reachable through its subject filter", async () => {
  const search = visibleDocument(await htmlFor("/search?q=Five%20Months%20Later"));
  assert.match(search, /Uncategorized/);
  assert.doesNotMatch(search, /·\s*·/);
  const filtered = await htmlFor("/blog?subject=Uncategorized&q=Five%20Months%20Later");
  assert.match(filtered, /Five Months Later, the Evidence Showed Up/);
  assert.match(filtered, /2 active filters/);
});

test("renders the complete Signal Dispatch publication and real article handoffs", async () => {
  const writingSnapshot = JSON.parse(
    await readFile(
      new URL("../app/writing-data.json", import.meta.url),
      "utf8",
    ),
  );
  const [writingHtml, whitepapersHtml, emptyHtml, searchHtml] =
    await Promise.all([
      htmlFor("/blog"),
      htmlFor("/blog?type=Whitepaper"),
      htmlFor("/blog?q=no-such-writing"),
      htmlFor("/search?q=Scaffolding"),
    ]);

  assert.match(writingHtml, /Signal Dispatch/);
  assert.match(writingHtml, /<h1>Writing<\/h1>/);
  assert.match(
    writingHtml,
    new RegExp(
      `${writingSnapshot.publicPieceCount}<\\/strong> published pieces in view`,
    ),
  );
  assert.doesNotMatch(writingHtml, /class="record-number"/);
  assert.match(writingHtml, /Nothing Broke\. It Just Wasn&#x27;t There\./);
  assert.match(writingHtml, /One Component I Didn&#x27;t Already Have/);
  assert.match(writingHtml, /Every Link Resolves\. Nothing Checks the Number\./);
  assert.match(writingHtml, /The Taste Gap/);
  assert.match(
    writingHtml,
    new RegExp(`${writingSnapshot.series.length} authored sequences`),
  );
  assert.match(writingHtml, /The Taste Test/);
  assert.match(writingHtml, /href="https:\/\/ninochavez\.co\/blog\/the-taste-gap"/);
  assert.match(writingHtml, /href="https:\/\/ninochavez\.co\/blog\/series\/the-taste-test"/);
  assert.doesNotMatch(
    writingHtml,
    /href="https:\/\/ninochavez\.co\/blog\/the-taste-gap"[^>]*target="_blank"/,
  );
  assert.doesNotMatch(writingHtml, /Representative content/);
  assert.doesNotMatch(writingHtml, /Shared shell test/);
  assert.doesNotMatch(writingHtml, /240\+/);
  assert.doesNotMatch(writingHtml, /may remain a separate application/);

  assert.match(
    whitepapersHtml,
    new RegExp(
      `${writingSnapshot.kindCounts.Whitepaper}<\\/strong> of <strong>${writingSnapshot.publicPieceCount}`,
    ),
  );
  assert.match(whitepapersHtml, /1 active filter/);
  assert.match(whitepapersHtml, /Lie-Surface/);
  assert.doesNotMatch(
    whitepapersHtml,
    /Nothing Broke\. It Just Wasn&#x27;t There\./,
  );

  assert.match(emptyHtml, /No published pieces match these filters/);
  assert.match(emptyHtml, /query “no-such-writing”/);
  assert.match(emptyHtml, /Search the whole site for “no-such-writing”/);

  assert.match(searchHtml, /The Scaffolding the Agent Doesn&#x27;t Build/);
  assert.match(
    searchHtml,
    /href="https:\/\/ninochavez\.co\/blog\/the-scaffolding-the-agent-doesnt-build"/,
  );
  assert.match(searchHtml, /Essay · Reflection · 2026/);
  assert.match(
    searchHtml,
    /href="https:\/\/ninochavez\.co\/blog\/[^"]+"[^>]*target="_blank"/,
  );

  assert.equal(
    Object.values(writingSnapshot.kindCounts).reduce(
      (total, count) => total + count,
      0,
    ),
    writingSnapshot.publicPieceCount,
  );
  assert.ok(
    writingSnapshot.items.some((item) => item.slug === "the-taste-gap"),
  );
  assert.ok(
    writingSnapshot.items.some(
      (item) => item.slug === "one-component-i-didnt-already-have",
    ),
  );
  assert.ok(
    writingSnapshot.items.some(
      (item) => item.slug === "every-link-resolves-nothing-checks-the-number",
    ),
  );
  assert.ok(
    writingSnapshot.items.some(
      (item) => item.slug === "grade-an-agent-tool-before-you-install-it",
    ),
  );
  assert.ok(
    writingSnapshot.items.some((item) => item.slug === "claim-classes"),
  );
  assert.ok(
    !writingSnapshot.items.some(
      (item) => item.slug === "the-muscle-memory-of-expensive-things",
    ),
  );
});

test("renders About as a personal profile instead of a services or route-design page", async () => {
  const [aboutHtml, searchHtml] = await Promise.all([
    htmlFor("/about"),
    htmlFor("/search?q=IM%20Digital"),
  ]);

  assert.match(aboutHtml, /About Nino Chavez/);
  assert.match(
    aboutHtml,
    /<h1 aria-label="Nino Chavez"><span aria-hidden="true">Nino<\/span><span aria-hidden="true">Chavez<\/span><\/h1>/,
  );
  assert.match(aboutHtml, /more than 25 years/);
  assert.match(aboutHtml, /Building since 1999/);
  assert.match(
    aboutHtml,
    /Director of Solutions Architecture at IM Digital, an independent commerce consultancy/,
  );
  assert.match(aboutHtml, /Let’s Pepper/);
  assert.match(aboutHtml, /Rally HQ/);
  assert.match(aboutHtml, /Flickday Media/);
  assert.match(aboutHtml, /Signal Dispatch/);
  assert.match(aboutHtml, /How I work with agents/);
  assert.match(aboutHtml, /what can be published/);
  assert.match(aboutHtml, /href="\/work\/blueprint"/);
  assert.match(aboutHtml, /href="\/demos"/);
  assert.match(aboutHtml, /href="\/photography"/);
  assert.match(
    aboutHtml,
    /href="https:\/\/soundcloud\.com\/ni-no-cha-vez"/,
  );
  assert.match(aboutHtml, /Where to go next[\s\S]*Now/);
  assert.match(aboutHtml, /href="\/work"[\s\S]*Work/);
  assert.doesNotMatch(aboutHtml, /P0[1-3]/);
  assert.equal(
    (aboutHtml.match(/class="about-section/g) ?? []).length,
    4,
  );
  assert.match(aboutHtml, /type="application\/ld\+json"/);
  assert.match(aboutHtml, /"@type":"Person"/);
  assert.match(aboutHtml, /"jobTitle":"Director of Solutions Architecture"/);
  assert.doesNotMatch(aboutHtml, /Durable biography stays separate/);
  assert.doesNotMatch(aboutHtml, /Human-authorized, agent-executed/);
  assert.doesNotMatch(aboutHtml, /book a call|services/i);

  assert.match(searchHtml, /href="\/about"/);
  assert.match(searchHtml, /<span>Profile<\/span>/);
  assert.match(searchHtml, /About Nino Chavez/);
});

test("states one current role on every page and endpoint", async () => {
  const title = "Director of Solutions Architecture";
  const org = "IM Digital";
  const [homeHtml, aboutHtml, cvHtml, nowHtml, person, contact, expertise, experience] =
    await Promise.all([
      htmlFor("/"),
      htmlFor("/about"),
      htmlFor("/cv"),
      htmlFor("/now"),
      render("/api/person.json").then((response) => response.json()),
      render("/api/contact.json").then((response) => response.json()),
      render("/api/expertise.json").then((response) => response.json()),
      render("/api/experience.json").then((response) => response.json()),
    ]);

  // Prose and labels a visitor reads.
  for (const [path, html] of [["/", homeHtml], ["/about", aboutHtml]]) {
    assert.match(
      visibleDocument(html),
      /now work as Director of Solutions Architecture at IM Digital, an independent commerce consultancy\./,
      path,
    );
  }
  for (const [path, html] of [["/about", aboutHtml], ["/cv", cvHtml]]) {
    assert.match(html, new RegExp(`<dt>Current role</dt><dd>${title}</dd>`), path);
    assert.match(html, new RegExp(`<dt>Organization</dt><dd>${org}</dd>`), path);
  }
  // The role that ended is history on the CV and absent from current-tense copy.
  assert.match(cvHtml, /Dec 2026 – Present/);
  assert.match(cvHtml, /Jan 2026 – Nov 2026/);
  assert.match(cvHtml, /commerce\.com/);
  for (const [path, html] of [["/", homeHtml], ["/about", aboutHtml], ["/now", nowHtml]]) {
    assert.doesNotMatch(
      visibleDocument(html),
      /Product Architect at commerce\.com|Product architecture at commerce\.com|<dd>commerce\.com<\/dd>/,
      `${path} should not state the previous role as current`,
    );
  }

  // Structured data: every Person node agrees on the title and the employer.
  for (const [path, node] of [
    ["/", personNode(homeHtml, "/")],
    ["/about", personNode(aboutHtml, "/about")],
    ["/cv", personNode(cvHtml, "/cv")],
  ]) {
    assert.equal(node.jobTitle, title, path);
  }
  for (const [path, node] of [
    ["/about", personNode(aboutHtml, "/about")],
    ["/cv", personNode(cvHtml, "/cv")],
    ["/api/person.json", person],
  ]) {
    assert.equal(node.worksFor.name, org, path);
    assert.equal(node.worksFor.url, "https://www.imdigital.com", path);
  }
  const jobTitles = [title, "Action Sports Photographer", "Writer", "DJ"];
  assert.deepEqual(person.jobTitle, jobTitles);
  assert.deepEqual(contact.about.jobTitle, jobTitles);
  assert.deepEqual(expertise.about.jobTitle, jobTitles);
  assert.equal(contact.about.worksFor.name, org);
  assert.match(person.description, /day job is Director of Solutions Architecture at IM Digital\./);
  const alumni = person.alumniOf.map((entry) => entry.name);
  assert.ok(alumni.includes("commerce.com"), "the previous employer is an alumnus tie");
  assert.ok(!alumni.includes(org), "the current employer is worksFor, not alumniOf");

  // The dated history: one current role, first, and the count matches the list.
  const roles = experience.itemListElement.map((entry) => entry.item);
  assert.equal(experience.numberOfItems, roles.length);
  assert.deepEqual(
    experience.itemListElement.map((entry) => entry.position),
    roles.map((_, index) => index + 1),
  );
  assert.deepEqual(
    roles.filter((role) => role.isCurrentRole).map((role) => role.worksFor.name),
    [org],
  );
  assert.equal(roles[0].roleName, title);
  assert.equal(roles[0].startDate, "2026-12");
  assert.equal(roles[0].endDate, null);
  assert.equal(roles[1].worksFor.name, "commerce.com");
  assert.equal(roles[1].endDate, "2026-11");
  // Nothing beyond the title and the firm's public description is published
  // for the current role.
  assert.equal(roles[0].responsibilities, undefined);
  assert.equal(roles[0].description, "IM Digital is an independent commerce consultancy.");
});

test("ranks and caps broad site searches", async () => {
  const html = visibleDocument(await htmlFor("/search?q=agent"));
  const summary = html.match(
    /Showing <strong>(\d+)<\/strong> of <strong>(\d+)<\/strong> matches/,
  );

  assert.ok(summary);
  assert.ok(Number(summary[1]) < Number(summary[2]));
  assert.ok(Number(summary[1]) <= 36);
  assert.match(html, /Agentic Ways of Working/);
});

test("renders Now as current work and Links as the selected grouped directory", async () => {
  const [nowHtml, linksHtml, attributedLinksHtml, invalidSourceHtml, searchHtml] =
    await Promise.all([
      htmlFor("/now"),
      htmlFor("/links"),
      htmlFor("/links?src=ig-photo"),
      htmlFor("/links?src=Not%20Valid"),
      htmlFor("/search?q=Flickday%20Media"),
    ]);

  assert.match(nowHtml, /What I’m working on now/);
  assert.match(nowHtml, /dateTime="2026-11-28">28 November 2026/);
  assert.match(
    nowHtml,
    /I start as Director of Solutions Architecture at IM Digital, an independent commerce consultancy, on 1 December 2026\./,
  );
  assert.match(nowHtml, /Four things have my attention/);
  assert.match(nowHtml, /Solutions architecture at IM Digital/);
  assert.match(nowHtml, /Maintaining the public site/);
  assert.match(nowHtml, /Making AI-assisted work easier to verify/);
  assert.match(nowHtml, /Running the volleyball products together/);
  assert.doesNotMatch(nowHtml, /N0[1-4]/);
  assert.match(nowHtml, /Blueprint, Film Room/);
  assert.match(nowHtml, /Let’s Pepper events, Rally HQ/);
  assert.match(nowHtml, /Current, not exhaustive/);
  assert.equal(
    (nowHtml.match(/class="now-register__content"/g) ?? []).length,
    4,
  );
  assert.equal(
    (nowHtml.match(/class="now-register__entry"/g) ?? []).length,
    4,
  );
  assert.match(
    nowHtml,
    /href="\/about" class="now-register__entry"[\s\S]*About Nino/,
  );
  assert.doesNotMatch(nowHtml, /second work inventory|professional timeline/i);

  assert.match(linksHtml, /<h1[^>]*>Links<\/h1>/);
  for (const group of ["Contact", "Writing and code", "Photography and music", "Projects and businesses"]) {
    assert.match(linksHtml, new RegExp(`>${escapeRegExp(group)}<`));
  }
  for (const [name, href] of [
    ["LinkedIn", "https://www.linkedin.com/in/nino-chavez/"],
    ["Email", "mailto:nino@ninochavez.co"],
    ["GitHub", "https://github.com/nino-chavez"],
    ["Signal Dispatch", "https://ninochavez.co/blog"],
    ["Photography", "/photography?src=links"],
    ["Instagram", "https://www.instagram.com/nino.chavez.photo/"],
    ["SoundCloud", "https://soundcloud.com/ni-no-cha-vez"],
    ["Rally HQ", "https://rallyhq.app"],
    ["Let’s Pepper", "https://letspepper.com"],
    ["Flickday Media", "https://flickdaymedia.com"],
    ["Signal X Studio", "https://signalx.studio"],
  ]) {
    assert.match(
      linksHtml,
      new RegExp(`href="${escapeRegExp(href)}"[^>]*>[\\s\\S]*?${escapeRegExp(name)}[\\s\\S]*?<\\/a>\\s*(?:<\\/[^>]+>\\s*)*<p\\b`),
      `${name} must be followed directly by its explanation`,
    );
  }
  assert.match(linksHtml, /href="\/photography\?src=links"/);
  assert.match(
    attributedLinksHtml,
    /href="\/photography\?src=ig-photo"/,
  );
  assert.match(invalidSourceHtml, /href="\/photography\?src=links"/);
  assert.doesNotMatch(linksHtml, /\b11\s+destinations\b|Checked \d{1,2} \w+ \d{4}/);
  assert.doesNotMatch(
    linksHtml,
    /href="mailto:nino@ninochavez\.co"[^>]*target="_blank"/,
  );

  assert.match(searchHtml, /href="\/now"/);
  assert.match(searchHtml, /href="\/links"/);
  assert.match(searchHtml, /Current context/);
  assert.match(searchHtml, /Directory/);
});

test("renders Photography as an owned image collection with live archive paths", async () => {
  const [photographyHtml, attributedHtml, searchHtml] = await Promise.all([
    htmlFor("/photography"),
    htmlFor("/photography?src=ig-photo"),
    htmlFor("/search?q=jersey%20number"),
  ]);
  const photographyDocument = visibleDocument(photographyHtml);

  assert.match(photographyDocument, /<h1>Photography<\/h1>/);

  assert.doesNotMatch(photographyDocument, /photography-opening__image/);
  assert.match(
    photographyDocument,
    /action="\/photography\/explore"/,
  );
  assert.match(photographyDocument, /name="src" value="profile"/);
  assert.match(
    attributedHtml,
    /name="src" value="ig-photo"/,
  );
  assert.match(
    attributedHtml,
    /\/photography\/albums\?src=ig-photo/,
  );
  assert.match(photographyDocument, /Events[\s\S]*By date/);
  assert.match(photographyDocument, /By date[\s\S]*Collections/);
  assert.match(photographyDocument, /Collections[\s\S]*Saved/);
  assert.match(photographyDocument, /Find photos in the full archive/);
  assert.doesNotMatch(photographyDocument, /<strong>Search<\/strong>/);
  assert.doesNotMatch(photographyDocument, />P0[1-5]</);
  assert.match(photographyDocument, /From the archive/);
  assert.equal(
    (photographyDocument.match(/class="photography-frame-grid"/g) ?? [])
      .length,
    1,
  );
  assert.equal(
    (photographyDocument.match(/<figure>/g) ?? []).length,
    12,
  );
  assert.match(photographyDocument, /\/media\/photography\/p-01\.webp/);
  assert.doesNotMatch(
    photographyDocument,
    /\b(?:src|srcset)="\/photography\/[^"]+\.webp/,
  );
  assert.match(
    photographyDocument,
    /https:\/\/ninochavez\.co\/photography\/og\.png/,
  );
  assert.match(
    photographyDocument,
    /rel="canonical" href="https:\/\/ninochavez\.co\/photography"/,
  );
  assert.match(photographyDocument, /Started courtside\. Never left\./);
  for (const route of ["explore", "albums", "timeline", "collections", "favorites"]) {
    assert.doesNotMatch(
      photographyDocument,
      new RegExp(`<a(?=[^>]*href="/photography/${route})(?=[^>]*target="_blank")`, "i"),
    );
  }
  assert.doesNotMatch(photographyDocument, /photography\.ninochavez\.co/);
  assert.doesNotMatch(
    photographyDocument,
    /Image 0|Gallery structure placeholders|separate runtime|shared shell/i,
  );

  assert.match(searchHtml, /href="\/photography"/);
  assert.match(searchHtml, /<span>Collection<\/span>/);
  assert.match(searchHtml, /Photography/);
});

test("renders representative detail, runtime, context, and search routes", async () => {
  for (const path of [
    "/work/blueprint",
    "/work/film-room",
    "/demos/config-probe",
    "/demos/applied/config-probe",
    "/learn",
    "/learn/builder",
    "/blog",
    "/photography",
    "/about",
    "/now",
    "/links",
    "/privacy",
    "/search?q=agent",
    "/search?q=not-a-result",
  ]) {
    await htmlFor(path);
  }
});

test("keeps an unknown route inside the site shell", async () => {
  const response = await render("/route-that-does-not-exist");
  const html = (await response.text()).replaceAll("<!-- -->", "");

  assert.equal(response.status, 404);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  assert.match(html, /<header\b/);
  assert.match(html, /href="\/links"/);
  assert.match(html, /<main\b/);
  assert.match(html, /This path does not resolve/);
  assert.match(html, /href="\/work"/);
  assert.match(html, /href="\/blog"/);
  assert.match(html, /href="\/search"/);
});

test("renders the current privacy policy and makes it globally searchable", async () => {
  const [privacyHtml, searchHtml] = await Promise.all([
    htmlFor("/privacy"),
    htmlFor("/search?q=tracking+cookies"),
  ]);

  assert.match(privacyHtml, /Privacy \/ current policy/);
  assert.match(privacyHtml, /No ads\. No data sales\. No cross-site profiling\./);
  assert.match(privacyHtml, /What the site receives/);
  assert.match(privacyHtml, /What the gallery records/);
  assert.match(privacyHtml, /one-way session identifier/);
  assert.match(privacyHtml, /automatically removed after 90 days/);
  assert.match(privacyHtml, /do not currently expire automatically/);
  assert.match(privacyHtml, /PostHog Cloud/);
  assert.match(privacyHtml, /analytics permission/);
  assert.match(privacyHtml, /Site activity/);
  assert.match(privacyHtml, /action records have no[\s\S]*browser or visit identifier/);
  assert.match(privacyHtml, /href="\/photography\/analytics-preferences"/);
  assert.match(privacyHtml, /not automatically deleted/);
  assert.match(privacyHtml, /What stays on your device/);
  assert.match(privacyHtml, /People in photographs/);
  assert.match(privacyHtml, /submit an athlete tag/);
  assert.match(privacyHtml, /parent or legal guardian/);
  assert.match(privacyHtml, /nino@ninochavez\.co/);
  assert.match(
    privacyHtml,
    /https:\/\/developers\.cloudflare\.com\/web-analytics\/about\//,
  );
  assert.match(privacyHtml, /https:\/\/supabase\.com\/privacy/);
  assert.doesNotMatch(
    privacyHtml,
    /structural prototype|production policy must cover|Vercel Analytics|Cal\.com/i,
  );
  assert.match(
    privacyHtml,
    /href="https:\/\/supabase\.com\/privacy" target="_blank" rel="noopener noreferrer"/,
  );

  assert.match(searchHtml, /href="\/privacy"/);
  assert.match(searchHtml, /<span>Policy<\/span>/);
  assert.match(searchHtml, /What the public site receives/);
});

test("keeps the existing inner shell off the Masthead home", async () => {
  for (const path of [
    "/work",
    "/demos",
    "/learn",
    "/blog",
    "/photography",
    "/privacy",
  ]) {
    const html = await htmlFor(path);
    assert.match(html, /<header\b/);
    assert.match(html, /href="https:\/\/ninochavez\.co\/blog\/archive"/);
    assert.match(html, /href="https:\/\/ninochavez\.co\/photography\/albums"/);
    assert.match(html, /href="\/links"/);
    assert.match(html, /class="profile-footer"/);
    assert.match(html, /href="\/privacy"/);
    assert.equal(
      (visibleDocument(html).match(/<main\b/g) ?? []).length,
      1,
      `${path} should expose one main landmark`,
    );
    assert.doesNotMatch(
      html,
      /structural prototype|production policy must cover|gallery structure placeholders|separate runtime|shared shell/i,
      `${path} should not expose implementation or review placeholder copy`,
    );
  }

  for (const path of ["/about", "/now", "/links"]) {
    const html = await htmlFor(path);
    assert.match(html, /<header\b/);
    assert.match(html, /href="\/links"/);
    assert.match(html, /class="profile-footer"/);
    assert.match(html, /href="\/privacy">Privacy/);
    assert.equal(
      (visibleDocument(html).match(/<main\b/g) ?? []).length,
      1,
      `${path} should expose one main landmark`,
    );
    assert.doesNotMatch(html, /id="masthead"/);
  }

  const home = await htmlFor("/");
  assert.match(home, /id="masthead"/);
  assert.match(home, /class="wordmark"/);
  assert.match(home, /<main\b/);
  assert.doesNotMatch(home, /class="profile-header"|class="profile-footer"/);
  assert.equal((visibleDocument(home).match(/<main\b/g) ?? []).length, 1);
});

test("representative records show evidence and remove prototype placeholders", async () => {
  const [blueprintHtml, waysHtml, demoHtml, guardrailHtml, provenanceHtml] =
    await Promise.all([
      htmlFor("/work/blueprint"),
      htmlFor("/work/ways-of-working"),
      htmlFor("/demos/browse-tool"),
      htmlFor("/demos/applied/guardrails"),
      htmlFor("/demos/applied/provenance"),
    ]);

  assert.match(blueprintHtml, /Project mark/);
  assert.match(blueprintHtml, /\/work\/blueprint\.png/);
  assert.match(
    blueprintHtml,
    /href="https:\/\/blueprint\.ninochavez\.co" target="_blank" rel="noopener noreferrer"/,
  );
  assert.doesNotMatch(
    blueprintHtml,
    /Why this exists|What is available|What this record does not claim|Created and maintained by Nino Chavez/,
  );
  assert.doesNotMatch(blueprintHtml, /This neutral page proves/);
  assert.match(waysHtml, /href="\/demos"/);
  assert.doesNotMatch(waysHtml, /href="\/demos"[^>]*target="_blank"/);

  assert.match(demoHtml, /Session S02 · 10 chapters/);
  assert.match(demoHtml, /<dt>Record<\/dt><dd>S02<\/dd>/);
  assert.match(demoHtml, /class="native-demo-story"/);
  assert.match(demoHtml, /data-analytics-demo-path="\/demos\/browse-tool"/);
  assert.deepEqual(
    [...demoHtml.matchAll(/data-analytics-demo-section="(\d+)"/g)].map((match) => Number(match[1])),
    Array.from({ length: 10 }, (_, index) => index + 1),
  );
  assert.match(demoHtml, /The browser is[\s\S]*a shell command/);
  assert.match(demoHtml, /Every conversation pays for the manual up front/);
  assert.match(demoHtml, /Audit the tax, then build the verbs/);
  assert.match(demoHtml, /href="\/demos\/twelve-messages"/);
  assert.doesNotMatch(
    demoHtml,
    /<img[^>]*src="https:\/\/demos\.ninochavez\.co/i,
  );
  assert.match(demoHtml, /Who this is for/);
  assert.match(demoHtml, /What the session shows/);
  assert.match(demoHtml, /What to reuse/);
  assert.doesNotMatch(demoHtml, /<iframe\b/i);
  assert.doesNotMatch(demoHtml, /class="demo-source-frame"/);
  assert.doesNotMatch(demoHtml, /Existing deck content lives here/);

  assert.match(guardrailHtml, /class="native-demo-story"/);
  assert.match(guardrailHtml, /Use the lowest enforcement rung that holds/);
  assert.match(guardrailHtml, /Ship every guardrail with an escape hatch/);
  assert.match(guardrailHtml, /href="\/demos\/enforced-forever"/);
  assert.doesNotMatch(guardrailHtml, /<iframe\b/i);
  assert.match(
    provenanceHtml,
    /Distinguish a source you read from a search result about it/,
  );
  assert.match(provenanceHtml, /Prefer an honest downgrade/);
  assert.match(provenanceHtml, /href="\/demos\/four-questions"/);

  const signalHtml = await htmlFor("/work/signal-dispatch");
  assert.match(
    signalHtml,
    /\/work\/signal-dispatch\.webp\?v=372a9501/,
  );
});

test("grounds Work pages in public proof or an explicit private record", async () => {
  const [flickdayHtml, volleyHtml, filmRoomHtml, specchainHtml, commerceHtml] =
    await Promise.all([
      htmlFor("/work/flickday"),
      htmlFor("/work/volleyrx"),
      htmlFor("/work/film-room"),
      htmlFor("/work/specchain"),
      htmlFor("/work/commerce-architecture"),
    ]);

  assert.match(flickdayHtml, /Flickday Media/);
  assert.match(flickdayHtml, /Tournament coverage/);
  assert.ok(flickdayHtml.includes("/work/flickday.jpg"));
  assert.match(
    flickdayHtml,
    new RegExp('href="https://www\\.flickdaymedia\\.com/" target="_blank" rel="noopener noreferrer"'),
  );
  assert.match(
    flickdayHtml,
    /href="https:\/\/github\.com\/nino-chavez\/flickdaymedia"[^>]*target="_blank"/,
  );

  assert.match(volleyHtml, /Professionally organized volleyball tournaments/);
  assert.match(volleyHtml, /Upcoming tournaments/);
  assert.ok(volleyHtml.includes("/work/volleyrx.webp"));
  assert.match(
    volleyHtml,
    new RegExp('href="https://www\\.volleyrx\\.com/" target="_blank" rel="noopener noreferrer"'),
  );

  assert.match(filmRoomHtml, /Private product, public summary/);
  assert.match(filmRoomHtml, /public summary/);
  assert.match(filmRoomHtml, /Review board/);
  assert.match(filmRoomHtml, /Ask about this work/);
  assert.match(specchainHtml, /Public README and source/);
  assert.match(specchainHtml, /Recovery and remediation/);
  assert.match(
    specchainHtml,
    new RegExp('href="https://github\\.com/nino-chavez/specchain" target="_blank" rel="noopener noreferrer"'),
  );
  assert.match(commerceHtml, /25\+ years designing and delivering/);
  assert.match(commerceHtml, /Professional experience/);
  assert.match(commerceHtml, /What this experience covers/);
  assert.match(commerceHtml, /public summary/);
  assert.match(commerceHtml, /\$25M multi-brand transformation/);
  assert.match(commerceHtml, /100\+ person global delivery/);
  assert.match(commerceHtml, /20\+ commerce implementations/);
  assert.match(commerceHtml, /Discuss a commerce problem/);
  assert.doesNotMatch(commerceHtml, /Commerce practice/);
  assert.doesNotMatch(commerceHtml, /publication-safe/);
  assert.doesNotMatch(commerceHtml, /private record/);

  const legacyCommerce = await render("/work/commerce-practice");
  assert.ok([301, 307, 308].includes(legacyCommerce.status));
  assert.equal(
    redirectTarget(legacyCommerce).pathname,
    "/work/commerce-architecture",
  );

  const whitepapers = await render("/work/whitepapers");
  assert.ok([301, 307, 308].includes(whitepapers.status));
  const whitepapersLocation = redirectTarget(whitepapers);
  assert.equal(
    whitepapersLocation.pathname + whitepapersLocation.search,
    "/blog?type=Whitepaper",
  );

  const presentations = await render("/work/presentations");
  assert.ok([301, 307, 308].includes(presentations.status));
  const presentationsLocation = redirectTarget(presentations);
  assert.equal(
    presentationsLocation.pathname + presentationsLocation.search,
    "/blog?type=Presentation",
  );

  const unsupported = await render("/work/cortex");
  assert.equal(unsupported.status, 404);
});

test("links work records to the writing that covers them", async () => {
  const [rallyHtml, pepperHtml, blueprintHtml, specchainHtml, unlinkedHtml] =
    await Promise.all([
      htmlFor("/work/rally-hq"),
      htmlFor("/work/lets-pepper"),
      htmlFor("/work/blueprint"),
      htmlFor("/work/specchain"),
      // Verified against the blog corpus 2026-08-17: no post names this
      // product. Stands in for "a record with no writing relations must not
      // render an empty section" — pick a fresh one if this ever gets tethered.
      htmlFor("/work/volleyrx"),
    ]);

  const rally = visibleDocument(rallyHtml);
  assert.match(rally, /Written about this/);
  assert.match(
    rally,
    /href="https:\/\/ninochavez\.co\/blog\/[^"]+"[^>]*target="_blank"/,
  );
  for (const slug of [
    "what-223-sessions-taught-me-about-working-with-ai",
    "setting-up-an-ai-native-dev-environment",
    "i-dont-want-to-be-a-10-person-team-of-one",
    "the-next-chapter-scaling-intent-driven-engineering",
    "the-backport-i-didnt-make",
  ]) {
    assert.match(
      rally,
      new RegExp(`href="https://ninochavez\\.co/blog/${slug}"`),
      `rally-hq should link ${slug}`,
    );
  }

  assert.match(pepperHtml, /Written about this/);

  const blueprint = visibleDocument(blueprintHtml);
  assert.match(blueprint, /Written about this/);
  assert.match(blueprint, /href="https:\/\/ninochavez\.co\/blog\/open-kitchen"/);

  const specchain = visibleDocument(specchainHtml);
  for (const slug of [
    "spec-driven-development-with-multi-agent-orchestration",
    "from-aegis-to-specchain-when-governance-meets-reality",
    "the-backport-i-didnt-make",
  ]) {
    assert.match(
      specchain,
      new RegExp(`href="https://ninochavez\\.co/blog/${slug}"`),
      `specchain should link ${slug}`,
    );
  }

  // A record with no writing relations must not render an empty section.
  assert.doesNotMatch(
    visibleDocument(unlinkedHtml),
    /Written about this/,
  );
});

test("opens independent-site links in new tabs while keeping profile destinations local", async () => {
  const sitemap = await render("/sitemap.xml");
  const sitemapXml = await sitemap.text();
  const paths = [...sitemapXml.matchAll(/<loc>https:\/\/ninochavez\.co([^<]*)<\/loc>/g)]
    .map((match) => match[1] || "/")
    .filter((path) => !/^\/blog(?:\/|$)/.test(path) &&
      (!/^\/photography(?:\/|$)/.test(path) || path === "/photography/coverage"));
  paths.push("/work?view=all", "/search?q=photography", "/search?q=whitepaper", "/search?q=AI");

  for (const path of paths) {
    const html = await htmlFor(path);
    const anchors = html.match(/<a\b[^>]*href="[^"]+"[^>]*>/g) ?? [];
    for (const anchor of anchors) {
      const href = anchor.match(/href="([^"]+)"/)?.[1];
      assert.ok(href, `${path}: an anchor has an href`);
      const destination = new URL(href, "https://ninochavez.co");
      if (!/^https?:$/.test(destination.protocol)) continue;
      const specialist = destination.hostname === "ninochavez.co" &&
        (/^\/blog(?:\/|$)/.test(destination.pathname) ||
          (/^\/photography(?:\/|$)/.test(destination.pathname) &&
            !/^\/photography\/coverage\/?$/.test(destination.pathname)));
      if (destination.hostname !== "ninochavez.co" || specialist) {
        assert.match(anchor, /target="_blank"/, `${path}: ${anchor}`);
        assert.match(anchor, /rel="noopener noreferrer"/, `${path}: ${anchor}`);
      } else if (/^\/photography\/coverage\/?$/.test(destination.pathname)) {
        assert.doesNotMatch(anchor, /target="_blank"/, `${path}: coverage inquiries stay in this tab: ${anchor}`);
      }
    }
  }
});

test("keeps retired AI routes connected to their canonical destinations", async () => {
  for (const [from, to] of [
    ["/ai", "/"],
    ["/ai/work", "/work"],
    ["/ai/learn", "/learn"],
    ["/ai/learn/builder", "/learn/builder"],
  ]) {
    const response = await render(from);
    assert.ok(
      [301, 307, 308].includes(response.status),
      `${from} should redirect permanently in production`,
    );
    assert.equal(redirectTarget(response).pathname, to);
  }
});

test("redirects the renamed work domain facet without losing sibling filters", async () => {
  // Writing -> Publishing, 2026-08-17. Links carrying the old value were
  // published on /work and the home page for months.
  for (const [from, to] of [
    ["/work?domain=Writing", "/work?domain=Publishing"],
    ["/work?domain=writing", "/work?domain=Publishing"],
    [
      "/work?domain=Writing&state=live",
      "/work?domain=Publishing&state=live",
    ],
    [
      "/work?q=pepper&domain=Writing&form=app",
      "/work?q=pepper&domain=Publishing&form=app",
    ],
  ]) {
    const response = await render(from);
    assert.ok(
      [301, 307, 308].includes(response.status),
      `${from} should redirect permanently`,
    );
    const location = redirectTarget(response);
    assert.equal(`${location.pathname}${location.search}`, to);
  }

  // Only the retired value redirects, and only on /work — a live domain or an
  // unfiltered library must still render.
  for (const path of [
    "/work?domain=Publishing",
    "/work?domain=Commerce",
    "/work",
  ]) {
    assert.equal((await render(path)).status, 200, `${path} should render`);
  }

  const landed = await htmlFor("/work?domain=Publishing");
  const document = visibleDocument(landed);
  assert.match(document, /Signal Dispatch/);
  assert.doesNotMatch(document, /No work matches these filters/);
});

test("keeps same-slug demo types distinct in global search", async () => {
  const html = await htmlFor("/search?q=config");
  assert.match(html, /href="\/demos\/config-probe"/);
  assert.match(html, /href="\/demos\/applied\/config-probe"/);
  assert.match(html, /The Sycophancy Was in the Config/);
  assert.match(html, /Bare-Arm Test Your Agent Config/);
});

test("keeps private review and public launch modes explicit", async () => {
  const [layout, css, readme, direction, data, demos, packageJson] =
    await Promise.all([
      readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
      readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
      readFile(new URL("../README.md", import.meta.url), "utf8"),
      readFile(
        new URL("../docs/OPEN-PRACTICE-ART-DIRECTION.md", import.meta.url),
        "utf8",
      ),
      readFile(new URL("../app/data.ts", import.meta.url), "utf8"),
      readFile(new URL("../app/demos.ts", import.meta.url), "utf8"),
      readFile(new URL("../package.json", import.meta.url), "utf8"),
    ]);

  await assert.rejects(
    access(new URL("../app/_sites-preview/SkeletonPreview.tsx", import.meta.url)),
  );
  await assert.rejects(
    access(new URL("../app/_sites-preview/preview.css", import.meta.url)),
  );

  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.doesNotMatch(layout, /Starter Project|codex-preview|Geist/);
  assert.match(layout, /Private art-direction review/);
  assert.match(layout, /production remains unchanged/);
  assert.match(layout, /SITE_VISIBILITY === "public"/);
  assert.match(layout, /index:\s*isPublicLaunch/);
  assert.match(layout, /!isPublicLaunch/);
  assert.match(layout, /summary_large_image/);
  assert.match(layout, /\/og\.png/);
  assert.match(css, /dialog\[open\]/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(
    css,
    /Open Practice functional prototype — personal display voice, normalized/,
  );
  assert.match(css, /Open Practice Hero/);
  assert.match(css, /anton-400\.woff2/);
  assert.match(css, /--hero-tracking:\s*0\.02em/);
  assert.match(css, /--hero-leading-lockup:\s*0\.94/);
  assert.match(css, /--hero-leading-stack:\s*1/);
  // claude-design-system budget: Anton appears only inside photographs, so
  // its rule count stays small and no rule tightens it into display tracking.
  const antonRules =
    css.match(/[^{}]+\{[^{}]*font-family:\s*var\(--hero\);[^{}]*\}/g) ?? [];
  assert.ok(antonRules.length >= 1);
  assert.ok(antonRules.length <= 12);
  for (const rule of antonRules) {
    assert.doesNotMatch(rule, /letter-spacing:\s*-/);
  }
  assert.match(css, /space-mono-latin-400-normal\.woff2/);
  assert.match(css, /space-mono-latin-700-normal\.woff2/);
  assert.match(readme, /Open Practice/);
  assert.match(direction, /working practice, not a brochure/);
  assert.match(direction, /complete, honestly labeled record/);
  assert.match(
    direction,
    /Current typography:\*\* Work in view uses Schibsted Grotesk for headings and\s+Inter for reading and controls/,
  );
  assert.match(direction, /ADR 0006/);
  assert.match(direction, /hero remains responsive HTML and CSS/);
  assert.match(direction, /Action-object contract/);
  assert.match(direction, /one perceived object maps to one behavioral object/);
  assert.doesNotMatch(
    css,
    /\.record-open\s*\{[^}]*display:\s*none/,
  );
  assert.match(data, /export const domains/);
  assert.match(demos, /export const demoSessions/);
  assert.match(demos, /revalidate:\s*300/);
  assert.match(data, /export const learnTracks/);
  assert.match(packageJson, /"prebuild":\s*"npm run sync:content"/);

  await access(new URL("public/work/nino-illustrated-v1.png", templateRoot));
  await access(new URL("public/work/photography.webp", templateRoot));
  await access(
    new URL("public/media/photography/fd-12.webp", templateRoot),
  );
  await access(
    new URL("public/media/photography/fd-12-mobile.webp", templateRoot),
  );
  await Promise.all(
    [
      "p-01.webp",
      "p-02.webp",
      "p-03.webp",
      "p-04.webp",
      "p-05.webp",
      "p-06.webp",
      "p-07.webp",
      "p-08.webp",
      "p-09.webp",
      "p-10.webp",
      "p-11.webp",
      "p-13.webp",
    ].map((filename) =>
      access(new URL(`public/media/photography/${filename}`, templateRoot)),
    ),
  );
  await access(new URL("public/work/signal-dispatch.webp", templateRoot));
  await Promise.all(
    [
      "demo-twelve-messages.jpg",
      "demo-browser.jpg",
      "demo-enforced-forever.jpg",
      "demo-session-corpus.jpg",
      "demo-feedback-loop.jpg",
      "demo-landmine-registry.jpg",
      "demo-said-it-checked.jpg",
      "demo-gates.jpg",
      "demo-beautifier.jpg",
      "demo-four-questions.jpg",
      "demo-config-probe.jpg",
    ].map((filename) =>
      access(new URL(`public/work/${filename}`, templateRoot)),
    ),
  );
  await access(new URL("public/favicon.png", templateRoot));
  await access(new URL("public/og.png", templateRoot));
  await access(new URL("public/fonts/anton-400.woff2", templateRoot));
  await access(new URL("public/fonts/inter-latin.woff2", templateRoot));
  await access(new URL("public/fonts/schibsted-grotesk-latin.woff2", templateRoot));
  await access(
    new URL("public/fonts/space-mono-latin-400-normal.woff2", templateRoot),
  );
  await access(
    new URL("public/fonts/space-mono-latin-700-normal.woff2", templateRoot),
  );
});

test("every sitemap page serves its title and share metadata in the document head", async () => {
  // Link-preview bots and some crawlers read only <head>. vinext 1.0 streams
  // metadata that awaits data into the body unless next.config opts out
  // (htmlLimitedBots), which left 63 of 72 pages with no title in <head>.
  const sitemap = await (await render("/sitemap.xml")).text();
  const paths = [...sitemap.matchAll(/<loc>https:\/\/ninochavez\.co([^<]*)<\/loc>/g)].map(
    (match) => match[1] || "/",
  );
  assert.ok(paths.length > 50, `sitemap lists ${paths.length} pages`);
  const missing = [];
  for (const path of paths) {
    const head = (await htmlFor(path)).split("</head>")[0];
    const titles = head.match(/<title>/g) ?? [];
    if (titles.length !== 1 || !/property="og:title"/.test(head)) missing.push(path);
  }
  assert.deepEqual(missing, [], "pages without one <title> and an og:title in <head>");
});
