import { loadData } from "@/lib/data";
import { copenhagenDay, kpis, listingsPerDay, topForDay, weeklyMedianByArea, areaOf } from "@/lib/stats";
import { PerDay, PriceTrend } from "./charts";

export const dynamic = "force-dynamic";

const kr = (n: number | null | undefined) => (n == null ? "–" : `${Math.round(n).toLocaleString("da-DK")} kr`);
const VERDICT: Record<string, string> = { great_deal: "Great deal", good_deal: "Good deal", fair: "Fair", suspicious: "Suspicious" };

export default async function Page({ searchParams }: PageProps<"/">) {
  const today = copenhagenDay();
  const raw = (await searchParams).day;
  const day = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : today;

  const { listings, notified } = await loadData();
  const k = kpis(listings, notified, today);
  const { seen, matched, top } = topForDay(listings, day);
  const trend = weeklyMedianByArea(listings, today);

  return (
    <main>
      <header>
        <h1>🏠 Boligvagt</h1>
        <p className="muted">Copenhagen rentals from your alert emails · updated live</p>
      </header>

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
                  <th className="num">m²</th><th className="num">kr/m²</th><th className="num">vs. median</th><th>Verdict</th>
                </tr>
              </thead>
              <tbody>
                {top.map((l) => (
                  <tr key={l.id}>
                    <td className="num">{l.score ?? "–"}</td>
                    <td>{l.url ? <a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a> : l.title}{l.source && <span className="muted"> · {l.source}</span>}</td>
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
    </main>
  );
}
