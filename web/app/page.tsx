import { loadData } from "@/lib/data";
import { copenhagenDay, kpis, listingsPerDay, storyStats, topForDay, weeklyMedianByArea, areaOf } from "@/lib/stats";
import { PerDay, PriceTrend } from "./charts";

export const dynamic = "force-dynamic";

const kr = (n: number | null | undefined) => (n == null ? "–" : `${Math.round(n).toLocaleString("en-US")} DKK`);
// Short, practical meanings; the legal points (3-month caps) follow Danish rental law as the agent's scam checks do.
const GLOSSARY: [string, string][] = [
  ["Lejebolig / lejlighed", "Rental home / apartment"],
  ["Vær. (værelser)", "Rooms, counted without kitchen and bathroom: \"2 vær.\" is one bedroom and a living room"],
  ["Husleje", "Monthly rent, usually without utilities"],
  ["Aconto (forbrug)", "Utilities (heating, water) paid on account each month and settled once a year"],
  ["Depositum", "Deposit, returned when you move out minus repairs. Legally at most 3 months' rent"],
  ["Forudbetalt leje", "Prepaid rent, used for your last months. Legally at most 3 months' rent"],
  ["Tidsbegrænset", "Time-limited lease that ends on a fixed date"],
  ["Ubegrænset", "Open-ended lease, the norm and much more secure for tenants"],
  ["Møbleret", "Furnished"],
  ["Fremleje", "Sublet: you rent from the tenant, not the owner. Ask for the owner's written consent"],
  ["Indflytning / overtagelse", "Move-in date"],
  ["Almen bolig", "Non-profit housing, allocated mostly through waiting lists"],
];

const VERDICT: Record<string, string> = { great_deal: "Great deal", good_deal: "Good deal", fair: "Fair", suspicious: "Suspicious" };

export default async function Page({ searchParams }: PageProps<"/">) {
  const today = copenhagenDay();
  const raw = (await searchParams).day;
  const day = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today;

  const { listings, notified } = await loadData();
  const k = kpis(listings, notified, today);
  const { seen, matched, top } = topForDay(listings, day);
  const trend = weeklyMedianByArea(listings, today);
  const story = storyStats(listings, notified, today);

  return (
    <main>
      <header>
        <h1>🏠 Boligvagt</h1>
        <p className="muted">Copenhagen rentals from your alert emails · updated live</p>
      </header>

      <section className="story">
        <h2>Why this exists</h2>
        <p className="muted">Finding a rental in Copenhagen is hard. Finding one as a newcomer, without Danish, is harder. Boligvagt watches the portals for you. Figures below are from the last 30 days.</p>
        <div className="cards">
          <div className="card">
            <h3>🇩🇰 Listings are in Danish</h3>
            <p>&ldquo;3 vær., depositum 3 mdr., aconto 900 kr&rdquo; means little if you just arrived. Every listing is translated and the terms explained.</p>
            <strong>{story.translated} <span>of {story.seen} listings translated</span></strong>
          </div>
          <div className="card">
            <h3>⏱️ Good flats go in hours</h3>
            <p>Landlords get dozens of messages within the first hour. Boligvagt alerts you on Telegram seconds after a portal emails it.</p>
            <strong>{story.alerted} <span>deals alerted instantly</span></strong>
          </div>
          <div className="card">
            <h3>🚩 Scams target newcomers</h3>
            <p>&ldquo;I&rsquo;m abroad, I&rsquo;ll post you the keys after the deposit.&rdquo; Every listing is checked for known scam patterns and Danish rental law.</p>
            <strong>{story.flagged} <span>listings flagged</span></strong>
            {story.topFlags.length > 0 && <ul>{story.topFlags.map(([f, n]) => <li key={f}>{f} ({n})</li>)}</ul>}
          </div>
          <div className="card">
            <h3>💸 Is this rent fair?</h3>
            <p>Without local knowledge, you can&rsquo;t tell a fair price from an expensive one. Each listing is compared with the median rent per m² in its area.</p>
            <strong>{story.abovePct ?? "–"}% <span>of listings priced above their area median</span></strong>
          </div>
        </div>
      </section>

      <section className="kpis">
        <div className="tile"><span className="muted">Listings this week</span><strong>{k.listingsThisWeek}</strong></div>
        <div className="tile"><span className="muted">Median rent / m² (30 days)</span><strong>{kr(k.medianRentPerM2)}</strong></div>
        <div className="tile"><span className="muted">Deals alerted this week</span><strong>{k.dealsThisWeek}</strong></div>
      </section>

      <section>
        <div className="row">
          <h2>Top 10 · {day === today ? "today" : day}</h2>
          <form>
            <label htmlFor="day">Day</label>
            <input id="day" type="date" name="day" defaultValue={day} max={today} />
            <button type="submit">Show</button>
          </form>
        </div>
        <p className="muted">{seen} new listings, {matched} matched your search. Scam-flagged listings are hidden.</p>
        {top.length === 0 ? (
          <p className="empty">Nothing matched on this day.</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th className="num">Score</th><th>Listing</th><th>Area</th><th className="num">Rent</th>
                  <th className="num">m²</th><th className="num">DKK/m²</th><th className="num">vs. median</th><th>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {top.map((l) => (
                  <tr key={l.id}>
                    <td className="num">{l.score ?? "–"}</td>
                    <td>
                      {l.url ? <a href={l.url} target="_blank" rel="noopener noreferrer">{l.titleEn || l.title}</a> : l.titleEn || l.title}
                      {l.source && <span className="muted"> · {l.source}</span>}
                      {l.titleEn && l.titleEn !== l.title && <div className="original" lang="da">{l.title}</div>}
                    </td>
                    <td>{areaOf(l)}</td>
                    <td className="num">{kr(l.rentDkk)}</td>
                    <td className="num">{l.sizeM2 ?? "–"}</td>
                    <td className="num">{l.rentPerM2 ? Math.round(l.rentPerM2) : "–"}</td>
                    <td className="num">{l.discountPct == null ? "–" : `${l.discountPct > 0 ? "−" : "+"}${Math.abs(Math.round(l.discountPct))}%`}</td>
                    <td>{l.assessment ? <span className={`badge ${l.assessment.verdict}`}>{VERDICT[l.assessment.verdict]}</span> : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2>Median rent per m², by week</h2>
        <p className="muted">The five areas with the most listings in the last 26 weeks.</p>
        <PriceTrend areas={trend.areas} rows={trend.rows} />
      </section>

      <section>
        <h2>New listings per day</h2>
        <p className="muted">Last 60 days.</p>
        <PerDay data={listingsPerDay(listings, today)} />
      </section>

      <section>
        <h2>Danish rental terms, explained</h2>
        <dl className="glossary">
          {GLOSSARY.map(([da, en]) => (
            <div key={da}><dt lang="da">{da}</dt><dd>{en}</dd></div>
          ))}
        </dl>
      </section>
    </main>
  );
}
