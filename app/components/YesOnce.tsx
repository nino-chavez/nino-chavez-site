"use client";

/* eslint-disable @next/next/no-img-element -- Small local WebP files that the page measures and animates. */
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { aName, approvedDuring, DAY, decide, type Email, filled, join, nameOf, PAIRINGS, PRODUCTS, type ProductId, runDay, theName } from "../yes-once/shop";

const PLAIN_LINE = "You might also like";
const DRAFTS = ["For when the cake comes out", "Give that cake somewhere to stand"];
const stillMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const Photo = ({ id }: { id: ProductId }) => <img src={`/images/yes-once/${id}.webp`} alt="" width={720} height={585} />;

function OrderEmail({ items, suggestion, line = PLAIN_LINE, empty = "" }: {
  items: ProductId[];
  suggestion: ProductId | null;
  line?: string;
  /** What the empty space says. */
  empty?: string;
}) {
  return (
    <div className="mail">
      <p className="logo">Plumbatter</p>
      <p className="thanks">Thanks for your order</p>
      {items.map((id) => (
        <div className="row" key={id}><Photo id={id} /><span>{PRODUCTS[id].name}</span><i>${PRODUCTS[id].price}</i></div>
      ))}
      {suggestion ? (
        <div className="slot full" key={suggestion}>
          <Photo id={suggestion} />
          <div><small>{line}</small><b>{PRODUCTS[suggestion].name}</b>${PRODUCTS[suggestion].price}</div>
          <span className="ok" role="img" aria-label="OK’d by you">OK</span>
        </div>
      ) : <div className="slot"><span className="none">{empty}</span></div>}
    </div>
  );
}

const describe = ({ order, suggestion }: Email) =>
  `${order.time}, bought ${join(order.items.map(nameOf), "and")}. ${suggestion ? `Suggested ${nameOf(suggestion)}` : "Space left empty"}`;

/** The day's twelve emails, tiny. With `onOpen` each one opens to show its reason. */
function Strip({ emails, onOpen, open }: { emails: Email[]; onOpen?: (index: number) => void; open?: number | null }) {
  return (
    <ul className="strip">
      {DAY.map((order, index) => {
        const email = emails[index];
        if (!email) return <li key={order.time} />;
        const className = email.suggestion ? "mini filled" : "mini";
        const picture = (
          <>
            <span className="mini-bought">{order.items.map((id) => <Photo id={id} key={id} />)}</span>
            <span className="mini-slot">{email.suggestion ? <Photo id={email.suggestion} /> : null}</span>
          </>
        );
        return (
          <li key={order.time}>
            {onOpen ? (
              <button type="button" className={className} aria-label={`${describe(email)}. Show why`} aria-pressed={open === index} onClick={() => onOpen(index)}>{picture}</button>
            ) : <span className={className} role="img" aria-label={describe(email)}>{picture}</span>}
          </li>
        );
      })}
    </ul>
  );
}

function OneEmail({ email, choosing }: { email: Email; choosing?: boolean }) {
  return (
    <div className="now">
      <div className="said">
        <p className="when">{email.order.time}, someone buys {join(email.order.items.map(aName), "and")}</p>
        <p className="big">{choosing ? " " : email.suggestion ? `It adds ${theName(email.suggestion)}` : "It adds nothing"}</p>
        <p className="reason">{choosing ? "" : email.why}</p>
      </div>
      <OrderEmail items={email.order.items} suggestion={choosing ? null : email.suggestion} empty={choosing ? "Choosing" : "Left empty"} />
    </div>
  );
}

/** `setting`: nothing has gone out. `live`: orders are coming in. `paused`: some have gone out. `closed`: all twelve have. */
type Phase = "setting" | "live" | "paused" | "closed";
type Shop = {
  phase: Phase;
  yes: number[];
  sent: Email[];
  /** While live, the next order is in and its email is not yet written. */
  choosing: boolean;
  /** A sent email the visitor has opened. */
  open: number | null;
  /** The three pairings whose emails are in the preview. */
  preview: number[];
  /** The last full day, kept for the comparison below the shop. */
  finished: Email[] | null;
};
const OPENING: Shop = { phase: "setting", yes: [], sent: [], choosing: false, open: null, preview: [0, 1, 2], finished: null };

const close = (shop: Shop): Shop => ({ ...shop, phase: "closed", choosing: false, open: null, finished: shop.sent });
const writeNext = (shop: Shop): Shop => ({ ...shop, choosing: false, sent: [...shop.sent, decide(DAY[shop.sent.length], shop.yes)] });

function Totals({ sent }: { sent: Email[] }) {
  const yes = approvedDuring(sent);
  const full = filled(sent);
  const reasons = ([["no-pairing", "No pairing of yours fitted"], ["already-bought", "They’d already bought both"]] as const)
    .map(([kind, says]) => ({ says, emails: sent.filter((email) => email.kind === kind) }))
    .filter(({ emails }) => emails.length);
  return (
    <>
      <div className="totals">
        <div><p className="big">{yes.length}</p><p>{yes.length === 1 ? "pairing" : "pairings"} you said yes to</p></div>
        <div><p className="big">{full}</p><p>{full === 1 ? "email" : "emails"} it filled by itself</p></div>
        <div><p className="big">{sent.filter((email) => email.suggestion && !email.approved).length}</p><p>filled with something you never approved</p></div>
      </div>
      {reasons.length ? (
        <div className="empties">
          <p><b>{DAY.length - full} went out with the space empty</b></p>
          <ul>{reasons.map(({ says, emails }) => <li key={says}>{says} ({emails.length === 1 ? emails[0].order.time : `${emails.length} orders`}).</li>)}</ul>
        </div>
      ) : null}
    </>
  );
}

function Days({ mine }: { mine: Shop["finished"] }) {
  const days = [
    { title: "Nothing approved", yes: [] as number[] },
    { title: "One pairing approved", yes: [0] },
    { title: "Three approved", yes: [0, 1, 2] },
  ].map((day) => ({ ...day, emails: runDay(day.yes), you: false }));
  if (mine) days.push({ title: "Your day", yes: approvedDuring(mine), emails: mine, you: true });
  return (
    <div className="days">
      {days.map(({ title, yes, emails, you }) => {
        const only = yes.length === 1 ? PAIRINGS[yes[0]] : null;
        const covers = only ? `${PRODUCTS[only.buys].name}, then ${nameOf(only.add)}. `
          : yes.length ? `For ${join(yes.map((id) => aName(PAIRINGS[id].buys)), "and")}. ` : "";
        return (
          <div key={title} data-you={you || undefined}>
            <div>
              <h3>{title}</h3>
              <p>{covers}{filled(emails)} of {DAY.length} filled.</p>
            </div>
            <Strip emails={emails} />
          </div>
        );
      })}
    </div>
  );
}

function Drafts() {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="drafting">
      <div className="drafts">
        {DRAFTS.map((words, index) => (
          <button type="button" className="draft" aria-pressed={picked === index} key={words} onClick={() => setPicked(picked === index ? null : index)}>
            <b>{words}</b>
            {picked === index ? "You OK’d this one. Tap to take it back." : "Draft. It can’t go out until you OK it."}
            <span className="ok" aria-hidden="true">OK</span>
          </button>
        ))}
        <div className="draft stopped"><b>20% off, this week only</b>Stopped before it reached you. The shop has no such offer, and software can’t invent one.</div>
      </div>
      <div className="drafted">
        <OrderEmail items={["tin"]} suggestion="stand" line={picked === null ? PLAIN_LINE : DRAFTS[picked]} />
        <p>{picked === null ? "The email still uses the plain words you approved before." : "Now the email uses the words you OK’d."} These drafts were written in advance for this page.</p>
      </div>
    </div>
  );
}

export function YesOnce({ credit }: { credit: ReactNode }) {
  const [shop, setShop] = useState<Shop>(OPENING);
  const rootRef = useRef<HTMLDivElement>(null);
  const deskRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  const { phase, yes, sent, choosing, open, preview } = shop;
  const running = phase === "live" && open === null;
  const last = sent.at(-1);

  // One order after another: a beat to choose, then long enough to read the first few.
  useEffect(() => {
    if (!running) return;
    const count = sent.length;
    const wait = choosing ? (count < 2 ? 750 : 380) : count <= 2 ? 2600 : count === 4 ? 2300 : 1150;
    const timer = setTimeout(() => {
      setShop((current) => {
        if (current.choosing) return writeNext(current);
        return current.sent.length === DAY.length ? close(current) : { ...current, choosing: true };
      });
    }, wait);
    return () => clearTimeout(timer);
  }, [running, choosing, sent.length]);

  // The suggestion travels from the pairing that allowed it to the email it fills.
  const flying = running && !choosing && last?.suggestion ? sent.length : 0;
  useLayoutEffect(() => {
    const root = rootRef.current;
    const target = stageRef.current?.querySelector<HTMLElement>(".now .slot img");
    const source = root?.querySelector<HTMLElement>(`[data-pairing="${last?.pairingId}"] img:last-of-type`);
    if (!flying || !root || !target || !source || stillMotion()) return;
    const from = source.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const copy = target.cloneNode() as HTMLElement;
    copy.className = "flying";
    Object.assign(copy.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px` });
    root.appendChild(copy);
    target.style.opacity = "0";
    const land = () => { copy.remove(); target.style.opacity = ""; };
    copy.animate(
      [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }],
      { duration: 430, easing: "cubic-bezier(.3,.7,.2,1)" },
    ).onfinish = land;
    return land;
  }, [flying, last?.pairingId]);

  useEffect(() => {
    if (phase === "closed" && document.activeElement === document.body) mainButton.current?.focus({ preventScroll: true });
  }, [phase]);

  /** Bring the shop into view when the preamble, or on small screens anything else, has pushed it away. */
  const toTop = () => {
    const below = (deskRef.current?.getBoundingClientRect().top ?? 0) > 0;
    if (below || matchMedia("(max-width: 1000px)").matches) deskRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  };

  /** A first yes should be seen landing, so leave the preamble behind if it pushes the emails or the main button out of view. */
  const showPreviews = () => {
    const emails = stageRef.current?.querySelector(".previews")?.getBoundingClientRect();
    const actions = stageRef.current?.querySelector(".actions")?.getBoundingClientRect();
    const desk = deskRef.current?.getBoundingClientRect();
    if (!emails || !actions || !desk || desk.top <= 0) return;
    if (emails.bottom > actions.top || actions.bottom > innerHeight) deskRef.current?.scrollIntoView({ block: "start", behavior: stillMotion() ? "instant" : "smooth" });
  };

  const stamp = (id: number) => {
    const root = rootRef.current;
    const mark = root?.querySelector(`[data-pairing="${id}"] .ok`)?.getBoundingClientRect();
    if (!root || !mark || stillMotion()) return;
    const width = matchMedia("(max-width: 760px)").matches ? 84 : 120;
    const image = new Image();
    image.src = "/images/yes-once/stamp.webp";
    image.alt = "";
    image.className = "stamp";
    Object.assign(image.style, { left: `${mark.left + mark.width / 2 - width / 2}px`, top: `${mark.top + mark.height / 2 - width * 0.72}px`, width: `${width}px` });
    image.onanimationend = () => image.remove();
    root.appendChild(image);
  };

  /** Changing a pairing pauses the day. Emails already sent stay as they were. */
  const toggle = (id: number) => {
    const adding = !yes.includes(id);
    const nextYes = adding ? [...yes, id] : yes.filter((other) => other !== id);
    const keep = sent.length === DAY.length ? [] : sent;
    let nextPreview = nextYes.length ? preview : OPENING.preview;
    if (adding && !preview.includes(id)) {
      const spare = preview.findIndex((other) => !yes.includes(other));
      nextPreview = preview.with(Math.max(spare, 0), id);
    }
    setShop({ ...shop, phase: keep.length ? "paused" : "setting", yes: nextYes, sent: keep, choosing: false, open: null, preview: nextPreview });
    if (adding) { stamp(id); showPreviews(); }
  };

  /** Change the scene first, then scroll: the title hides on small screens while the day runs. */
  const changeScene = (change: (current: Shop) => Shop) => {
    flushSync(() => setShop(change));
    toTop();
  };
  const goLive = () => changeScene((current) => ({ ...current, phase: "live", choosing: true, open: null }));
  const pause = () => setShop((current) => {
    const next = current.choosing ? writeNext(current) : current;
    return next.sent.length === DAY.length ? close(next) : { ...next, phase: "paused" };
  });
  const skip = () => {
    changeScene((current) => {
      let next = current;
      while (next.sent.length < DAY.length) next = writeNext(next);
      return close(next);
    });
    mainButton.current?.focus({ preventScroll: true });
  };
  const startOver = () => changeScene((current) => ({ ...current, phase: "setting", sent: [], choosing: false, open: null }));
  const changePairings = () => {
    startOver();
    rootRef.current?.querySelector<HTMLElement>("[data-pairing]")?.focus({ preventScroll: true });
  };

  const covered = filled(runDay(yes));
  const setting = phase === "setting" || phase === "paused";
  const view = open !== null ? "open" : phase;

  const [mainLabel, mainAction] =
    open !== null ? [phase === "live" ? "Carry on with the day" : phase === "closed" ? "Back to the totals" : "Back", () => setShop({ ...shop, open: null })]
    : phase === "live" ? ["Pause", pause]
    : phase === "closed" ? ["Change your pairings", changePairings]
    : phase === "paused" ? ["Go live again", goLive]
    : [yes.length ? "Go live for a pretend day" : "Go live and add nothing", goLive];

  return (
    <div className="yes-once" ref={rootRef} data-view={view}>
      <section className="about" aria-label="About this demo">
        <p><b>What this is</b>A concept I worked on in July 2026 for smarter order emails, set in a made-up baking shop. It isn’t a live product, and the first version uses no AI.</p>
        <p><b>The idea</b>A shop decides once what goes with what. Software adds it to every order email that fits, and leaves the space empty when nothing does. Nobody checks emails one by one.</p>
        <p><b>What to do</b>Tap a pairing and watch an email fill. Then go live for a pretend day. See which of the 12 orders your yes reaches, and why the others stay empty.</p>
      </section>
      <div className="desk" ref={deskRef}>
        <section className="choices" aria-label="Pairings to approve">
          <h1>You say yes once</h1>
          <p className="prompt">
            {phase === "closed" ? "Change your pairings and run the day again."
              : phase === "paused" ? "Change your pairings if you like."
              : yes.length ? "Add more, or take one back." : "Tap a pairing you’d put your name to."}
          </p>
          <div className="pairings">
            {PAIRINGS.map(({ id, buys, add }) => (
              <button
                type="button"
                className="pairing"
                data-pairing={id}
                aria-pressed={yes.includes(id)}
                aria-label={`When someone buys ${aName(buys)}, suggest ${aName(add)}`}
                key={id}
                onClick={() => toggle(id)}
              >
                <span className="pair">
                  <Photo id={buys} />
                  <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 20h29M23 8l12 12-12 12" /></svg>
                  <Photo id={add} />
                </span>
                <span className="tag"><span>Buys {aName(buys)}?</span><b>Suggest {aName(add)}</b><span className="ok" aria-hidden="true">OK</span></span>
              </button>
            ))}
          </div>
        </section>

        <section className="stage" ref={stageRef} aria-label="Your order emails">
          {view === "open" ? (
            <div className="scene">
              <OneEmail email={sent[open!]} />
              <p className="note">Already sent, so it won’t change now, whatever you do to your pairings.</p>
            </div>
          ) : view === "live" ? (
            <div className="scene"><OneEmail email={choosing ? decide(DAY[sent.length], yes) : last!} choosing={choosing} /></div>
          ) : view === "closed" ? (
            <div className="scene"><h2>Closing time</h2><Totals sent={sent} /></div>
          ) : (
            <div className="scene">
              <h2>{phase === "paused" ? "Paused" : yes.length ? `${yes.length} ${yes.length === 1 ? "yes fills" : "yeses fill"} ${covered} of ${DAY.length} orders` : `Three of today’s ${DAY.length} orders`}</h2>
              <p className="note">
                {phase === "paused" ? `Nothing new goes out until you go live again. The ${sent.length} already sent ${sent.length === 1 ? "stays as it was" : "stay as they were"}.`
                  : yes.length ? `This is a preview, and nothing has been sent. The red OK is your mark; shoppers wouldn’t see it.`
                  : `Go live now and all ${DAY.length} emails still go out, with nothing added.`}
              </p>
              <div className="previews">
                {preview.map((id, place) => {
                  const email = decide({ time: "", items: [PAIRINGS[id].buys] }, yes);
                  return <OrderEmail items={email.order.items} suggestion={email.suggestion} empty="Empty" key={place} />;
                })}
              </div>
            </div>
          )}
          {sent.length ? (
            <div className="sent">
              <p>{sent.length} of {DAY.length} sent. Tap one to see why.</p>
              <Strip emails={sent} open={open} onOpen={(index) => setShop((current) => ({ ...current, open: index }))} />
            </div>
          ) : null}
          <div className="actions">
            <button type="button" className="go" ref={mainButton} onClick={mainAction}>{mainLabel}</button>
            {view === "live" ? <button type="button" className="quiet" onClick={skip}>Skip to closing time</button> : null}
            {view === "paused" ? <button type="button" className="quiet" onClick={startOver}>Start the day over</button> : null}
          </div>
        </section>
      </div>
      <p className="assistive-text" role="status">
        {view === "closed" ? `Closing time. ${filled(sent)} of ${DAY.length} emails had a suggestion.`
          : view === "open" || (view === "live" && !choosing) ? `${describe(sent[open ?? sent.length - 1])}. ${sent[open ?? sent.length - 1].why}`
          : setting && yes.length ? `${yes.length} ${yes.length === 1 ? "pairing" : "pairings"} approved, covering ${covered} of ${DAY.length} orders.` : ""}
      </p>

      <section className="band same">
        <h2>Same twelve orders. Only the yes changes.</h2>
        <p>You never approve an email. You approve a pairing, and the software uses it every time it fits. Where no pairing fits, the email still goes out, with the space empty.</p>
        <Days mine={shop.finished} />
      </section>

      <section className="band later">
        <h2>Later, AI could write. It still couldn’t send.</h2>
        <p>The first version uses no AI. A later one could draft the words above a suggestion, and each draft would wait for the same yes. Try it.</p>
        <Drafts />
      </section>

      <section className="band facts">
        <div className="columns">
          <div><h3>What’s real here</h3><p>The matching really runs, on the pairings you approved. The rule and the six pairings were written for this page. A shop would write its own pairings. The orders, emails and AI drafts are made up, and no real store has run this.</p></div>
          <div><h3>What would come first</h3><p>Something close to what you just used. A store’s order email can already see what was bought, so the first version would match on product code or brand. Picking one suggestion when several fit still has to be proven there. It couldn’t check whether the suggestion is in stock, or whether a payment went through.</p></div>
          <div><h3>Turning it off</h3><p>The store’s original email would go back exactly as it was. If someone had edited it since, the software would refuse to overwrite their work. That part was tested on a sample email.</p></div>
        </div>
        <details>
          <summary>For engineers: the whole rule</summary>
          <p>There is no model and no scoring. Each order runs through this once, against the pairings approved at that moment, and the result is stored with the email so later changes can’t reach it.</p>
          <pre tabIndex={0} aria-label="The matching rule in pseudocode">{`for each approved pairing, in the shop's order:
  skip it unless the order has the first product
  skip it if the order already has the second
  otherwise suggest the second, and stop

nothing fits: leave the space empty`}</pre>
          <p>It was compared with the concept’s earlier tested code on 20,000 random orders. They agreed wherever that code had a match. Where it had none, that code fell back to an unrelated approved product, and this leaves the space empty on purpose. Four deliberately wrong versions of the rule were all caught by the same comparison.</p>
        </details>
        {credit}
      </section>
    </div>
  );
}
