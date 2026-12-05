"use client";

/* eslint-disable @next/next/no-img-element -- Small local WebP files that the page measures and animates. */
import Link from "next/link";
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { LAYOUTS, PRODUCTS, SHOPPER_TEXT, type ProductId } from "../aisles/catalogue";
import { decidedBy, guess, knownSource, newVisit, SHOPPERS, type Arrival, type Shopper, type Visit } from "../aisles/guess";

const dollars = (amount: number) => `$${amount.toLocaleString("en-US")}`;

function Price({ id }: { id: ProductId }) {
  const product: { price: number; was?: number } = PRODUCTS[id];
  return (
    <p className="price">
      {dollars(product.price)}
      {product.was ? <s><span className="assistive-text">was </span>{dollars(product.was)}</s> : null}
    </p>
  );
}

function Specs({ id }: { id: ProductId }) {
  return (
    <dl>
      {PRODUCTS[id].specs.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

function Photo({ id, sticker }: { id: ProductId; sticker?: string }) {
  return (
    <span className="photo" data-sticker={id === "lamp" ? sticker : undefined}>
      <img src={`/images/aisles/${id}.webp`} alt="" width={840} height={700} />
    </span>
  );
}

/** One of the four fixed pages. Without `onOpen` it is a still picture of the page. */
function Shelf({ shopper, onOpen, onAdd, added }: {
  shopper: Shopper;
  onOpen?: (id: ProductId) => void;
  onAdd?: (id: ProductId) => void;
  added?: ProductId | null;
}) {
  const { heading, intro, sort, hero, groups, show } = LAYOUTS[shopper];
  const sticker = onOpen ? SHOPPER_TEXT[shopper].lamp : undefined;
  const name = (id: ProductId) =>
    onOpen ? <button type="button" className="open" onClick={() => onOpen(id)}>{PRODUCTS[id].name}</button> : PRODUCTS[id].name;
  const Title = onOpen ? "h3" : "p";
  const Heading = onOpen ? "h2" : "p";

  return (
    <div className={`shelf shelf--${shopper}`}>
      <div className="shelf-head">
        <div><Heading className="shelf-title">{heading}</Heading><p>{intro}</p></div>
        {sort ? <span className="sort">{sort}</span> : null}
      </div>
      {hero ? (
        <div className="tile hero" data-product={hero.id}>
          <Photo id={hero.id} sticker={sticker} />
          <div>
            <p className="label">{hero.label}</p>
            <Title className="name">{name(hero.id)}</Title>
            <p className="description">{PRODUCTS[hero.id].description}</p>
            <Price id={hero.id} />
          </div>
        </div>
      ) : null}
      {groups.map((group) => (
        <div key={group.title ?? "all"}>
          {group.title ? <p className="tier">{group.title}</p> : null}
          <div className="tiles">
            {group.ids.map((id) => (
              <div className="tile" data-product={id} key={id}>
                <Photo id={id} sticker={sticker} />
                <Title className="name">{name(id)}</Title>
                {show.description ? <p className="description">{PRODUCTS[id].description}</p> : null}
                {show.line ? <p className="description">{PRODUCTS[id].specs[0][1]}</p> : null}
                {show.specs ? <Specs id={id} /> : null}
                <Price id={id} />
                {show.add ? (
                  onAdd ? (
                    <button type="button" className="add" aria-label={`Add ${PRODUCTS[id].name} to cart`} onClick={() => onAdd(id)}>
                      {added === id ? "Added" : "Add to cart"}
                    </button>
                  ) : <span className="add">Add to cart</span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

type Note = { did: string; made: string };
type Shop = {
  visit: Visit;
  notes: Note[];
  shelf: Shopper;
  /** Why the shelf changed, on the first page that shows the change. */
  moved: string | null;
  open: ProductId | null;
  /** Goes up on every page the shopper reaches. */
  page: number;
};

/** Record an action, and name the rules it newly set off. */
function act(shop: Shop, did: string, change: Partial<Visit>): Shop {
  const before = new Set(guess(shop.visit).hits.map((hit) => hit.id));
  const visit = { ...shop.visit, ...change };
  const made = guess(visit).hits.filter((hit) => !before.has(hit.id)).map((hit) => hit.says).join(" ");
  return { ...shop, visit, notes: [{ did, made: made || "Noted." }, ...shop.notes] };
}

/** Reach the shelf. As in the prototype, this is the only moment the layout can change. */
function reachShelf(shop: Shop): Shop {
  const current = guess(shop.visit);
  const moved = current.top === shop.shelf ? null : `${decidedBy(current)}. So the shop is now ${SHOPPER_TEXT[current.top].page}.`;
  return { ...shop, shelf: current.top, moved, open: null, page: shop.page + 1 };
}

function enter(arrival: Arrival): Shop {
  const visit = newVisit(arrival);
  const first = guess(visit);
  const note = first.hits[0]
    ? { did: `${first.hits[0].says}.`, made: "A small nudge, before you did anything." }
    : { did: "Nothing to go on yet.", made: "So it plays safe and lets you browse." };
  return { visit, notes: [note], shelf: first.top, moved: null, open: null, page: 1 };
}

let arrived: { arrival: Arrival; when: string } | undefined;
/** What the browser gives away on arrival. Read once, and only in the browser. */
function readArrival() {
  if (arrived) return arrived;
  const now = new Date();
  const hour = now.getHours();
  const part = hour < 5 ? "at night" : hour < 12 ? "in the morning" : hour < 17 ? "in the afternoon" : hour < 21 ? "in the evening" : "at night";
  const day = now.toLocaleDateString("en-US", { weekday: "long" });
  const clock = `${hour % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
  arrived = {
    arrival: { phone: matchMedia("(max-width: 760px)").matches, hour, day: now.getDay(), referrer: document.referrer },
    when: `${day}, ${clock} ${part}`,
  };
  return arrived;
}
const never = () => () => {};
const stillMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function AislesShop() {
  const known = useSyncExternalStore(never, readArrival, () => undefined);
  const [shop, setShop] = useState<Shop | null>(null);
  const [showWhy, setShowWhy] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [added, setAdded] = useState<ProductId | null>(null);

  const visitRef = useRef<HTMLElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLElement>(null);
  const places = useRef(new Map<string, DOMRect>());
  const openedAt = useRef(0);
  const page = shop?.page ?? 0;
  const open = shop?.open ?? null;

  const rememberPlaces = () => {
    places.current = new Map(
      [...(sheetRef.current?.querySelectorAll<HTMLElement>("[data-product]") ?? [])].map((tile) => [tile.dataset.product!, tile.getBoundingClientRect()]),
    );
  };

  /** Time on the open product. The prototype only kept looks longer than three seconds. */
  const closeProduct = (current: Shop) => {
    const spent = Date.now() - openedAt.current;
    const dwell = current.open && spent > 3000 ? [...current.visit.dwell, spent] : current.visit.dwell;
    return { spent, dwell };
  };

  const goIn = () => {
    if (!known) return;
    places.current.clear();
    setShowWhy(false);
    setShop((current) => ({ ...enter(known.arrival), page: (current?.page ?? 0) + 1 }));
  };

  const look = (id: ProductId) => {
    if (!shop) return;
    openedAt.current = Date.now();
    const next = act(shop, `You opened the ${PRODUCTS[id].name}.`, { views: shop.visit.views + 1 });
    setShop({ ...next, open: id, moved: null, page: shop.page + 1 });
  };

  const goBack = () => {
    if (!shop) return;
    rememberPlaces();
    const { spent, dwell } = closeProduct(shop);
    const seconds = Math.round(spent / 1000);
    const length = seconds < 1 ? "a moment" : seconds === 1 ? "1 second" : `${seconds} seconds`;
    setShop(reachShelf(act(shop, `You went back after ${length}.`, {
      backs: shop.visit.backs + 1,
      arrivals: shop.visit.arrivals + 1,
      dwell,
    })));
  };

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const words = String(new FormData(event.currentTarget).get("words") ?? "").trim();
    if (!shop || !words) return;
    rememberPlaces();
    const { dwell } = closeProduct(shop);
    setShop(reachShelf(act(shop, `You searched “${words}”.`, { search: words, searches: shop.visit.searches + 1, dwell })));
  };

  const add = (id: ProductId) => {
    if (!shop) return;
    setShop(act(shop, `You put the ${PRODUCTS[id].name} in the cart.`, { adds: shop.visit.adds + 1 }));
    setAdded(id);
  };

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), 1200);
    return () => clearTimeout(timer);
  }, [added, shop?.visit.adds]);

  // Every page the shopper reaches starts at its top, with focus on its first control.
  useLayoutEffect(() => {
    if (!page) return;
    visitRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    const sheet = sheetRef.current;
    sheet?.querySelector<HTMLElement>(open ? ".back" : ".open")?.focus({ preventScroll: true });
    if (!sheet || open || stillMotion() || !sheet.querySelector(".moved")) return;
    sheet.querySelectorAll<HTMLElement>("[data-product]").forEach((tile, index) => {
      const to = tile.getBoundingClientRect();
      const from = places.current.get(tile.dataset.product!) ?? { left: to.left + (index % 2 ? 240 : -240), top: to.top + 200, width: to.width * 0.6 };
      tile.animate(
        [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }],
        { duration: 620, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    });
  }, [page, open]);

  // The prototype counted a shelf as read once three quarters of it had been on screen.
  const reading = Boolean(shop && !shop.open && !shop.visit.sawAll);
  useEffect(() => {
    if (!reading) return;
    const start = window.scrollY;
    const onScroll = () => {
      const box = sheetRef.current?.getBoundingClientRect();
      if (!box || window.scrollY < start + 40 || (window.innerHeight - box.top) / box.height < 0.75) return;
      setShop((current) => current && !current.open && !current.visit.sawAll ? act(current, "You looked down most of the page.", { sawAll: true }) : current);
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, [reading, page]);

  // On a phone the guess is a bar over the page. It steps aside for the ending.
  useEffect(() => {
    const end = endRef.current;
    if (!end) return;
    const observer = new IntersectionObserver(([entry]) => setAtEnd(entry.isIntersecting || entry.boundingClientRect.top < 0), { rootMargin: "0px 0px -35% 0px" });
    observer.observe(end);
    return () => observer.disconnect();
  }, []);

  const current = shop ? guess(shop.visit) : null;
  const source = known && knownSource(known.arrival.referrer);

  return (
    <div className="aisles" data-shelf={shop?.shelf}>
      {shop && current ? (
        <section className="visit" ref={visitRef} aria-labelledby="aisles-title">
          <h1 className="assistive-text" id="aisles-title">This shop won’t ask</h1>
          <aside className="guess" data-open={showWhy || undefined} data-hidden={atEnd || undefined} aria-label="What the shop thinks">
            <p className="guess-lead" aria-hidden="true">It thinks you’re</p>
            <p className="guess-name" aria-live="polite"><span className="assistive-text">It thinks you’re: </span>{SHOPPER_TEXT[current.top].name}</p>
            <button type="button" className="why" aria-expanded={showWhy} aria-controls="aisles-why" onClick={() => setShowWhy(!showWhy)}>{showWhy ? "Close" : "Why?"}</button>
            <div className="guess-detail" id="aisles-why">
              <ul className="odds">
                {SHOPPERS.map((shopper) => (
                  <li key={shopper} data-top={shopper === current.top || undefined}>
                    <span>{SHOPPER_TEXT[shopper].name}</span>
                    <i style={{ width: `${current.odds[shopper] * 100}%` }} />
                    <b>{Math.round(current.odds[shopper] * 100)}%</b>
                  </li>
                ))}
              </ul>
              <ol className="notes" reversed>
                {shop.notes.map((note, index) => (
                  <li key={shop.notes.length - index}><b>{note.did}</b> <span>{note.made}</span></li>
                ))}
              </ol>
              <button type="button" className="again" onClick={goIn}>Leave, and come back as a stranger</button>
            </div>
          </aside>

          <div className="sheet" ref={sheetRef}>
            {shop.moved ? <p className="moved" role="status">{shop.moved}</p> : null}
            <div className="shop-bar">
              <strong>Haven</strong>
              <form role="search" aria-label="Haven" onSubmit={search}>
                <input name="words" aria-label="Search Haven" placeholder="wedding present" autoComplete="off" enterKeyHint="search" />
                <button type="submit">Search</button>
              </form>
              <span>Cart {shop.visit.adds}</span>
            </div>
            {shop.open ? (
              <div className="product" data-product={shop.open}>
                <button type="button" className="back" onClick={goBack}>Back to living room</button>
                <Photo id={shop.open} />
                <div>
                  <h2 className="name">{PRODUCTS[shop.open].name}</h2>
                  <p className="description">{PRODUCTS[shop.open].description}</p>
                  <Price id={shop.open} />
                  <button type="button" className="add" onClick={() => add(shop.open!)}>{added === shop.open ? "Added" : "Add to cart"}</button>
                  <Specs id={shop.open} />
                </div>
              </div>
            ) : <Shelf shopper={shop.shelf} onOpen={look} onAdd={add} added={added} />}
          </div>
        </section>
      ) : (
        <>
          <section className="about" aria-label="About this demo">
            <p><b>What this is</b>Aisles is an online store prototype I built in 2026 and have stopped work on. This is a recreation you can use, set in a fictional furniture shop.</p>
            <p><b>The idea</b>Someone buying a gift and someone in a hurry usually get the same store page. Aisles watches what you do, works out why you came, and lays out the page to suit. It never asks.</p>
            <p><b>What to do</b>Go in and shop. Search, open a few things, add to the cart. When its guess changes, the page does too, and it tells you why. What you do stays on this page.</p>
          </section>
          <section className="room" aria-labelledby="aisles-title">
            <div className="room-text">
              <h1 id="aisles-title">This shop won’t ask</h1>
            </div>
            <div className="knows">
              <p>
                <b>Before you touch anything, it knows</b>
                {known
                  ? `You’re on a ${known.arrival.phone ? "phone" : "computer"}. It’s ${known.when}. ${source ? `You came from ${source}.` : "You didn’t come from a site it recognizes."}`
                  : "What you’re using, what time it is, and which site you came from."}
              </p>
              <button type="button" onClick={goIn}>Go in and look around</button>
            </div>
          </section>
        </>
      )}

      <section className="ending" ref={endRef} aria-labelledby="aisles-ending">
        <h2 id="aisles-ending">Same seven things. Nobody was asked.</h2>
        <p>Each of these shoppers got a different page because of what they did. The lamp is the same lamp.</p>
        <ul className="four">
          {SHOPPERS.map((shopper) => {
            const you = shopper === shop?.shelf;
            return (
              <li key={shopper} data-you={you || undefined}>
                <div className="still" aria-hidden="true"><div><Shelf shopper={shopper} /></div></div>
                <h3>{SHOPPER_TEXT[shopper].name}{you ? <em> (you)</em> : null}</h3>
                <p>{SHOPPER_TEXT[shopper].how}</p>
              </li>
            );
          })}
        </ul>
        <div className="facts">
          <div><h3>The guess could be thin</h3><p>In one recorded test of the prototype, a single search tipped it to “in a hurry” by four points, 41 to 37. It laid out the next page on that.</p></div>
          <div><h3>It worked from approved parts</h3><p>The software chose the parts and their order. It could not invent a new one, and a fixed page stood ready if it failed.</p></div>
          <div><h3>I have stopped work on it</h3><p>The hosted prototype is offline. <Link href="/demos/four-layouts/record">Read how Aisles worked</Link>: the whole build in nine chapters, including the bug that got through.</p></div>
        </div>
        <p className="small-print">The guessing here uses the prototype’s own hand-set rules and weights for how you arrive, search, browse and add to cart. It leaves out return visits, promotions and loyalty. The pages follow its four fixed layouts and its sample catalogue. Haven is a fictional shop, and the furniture was modeled for this page.</p>
      </section>
    </div>
  );
}
