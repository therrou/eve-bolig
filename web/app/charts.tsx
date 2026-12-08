"use client";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Validated reference categorical palette (dataviz skill), slots 1-5, fixed order.
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"];
const AXIS = { stroke: "#666666", fontSize: 12, tickLine: false };
const GRID = <CartesianGrid stroke="#e6e6e6" vertical={false} />;
const shortDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export function PriceTrend({ areas, rows }: { areas: string[]; rows: Record<string, string | number | null>[] }) {
  if (areas.length === 0) return <p className="empty">No priced listings yet.</p>;
  const first = rows.findIndex((r) => areas.some((a) => r[a] != null));
  rows = rows.slice(first); // skip weeks before the first data point
  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        {GRID}
        <XAxis dataKey="week" tickFormatter={shortDate} {...AXIS} />
        <YAxis unit=" DKK" width={64} domain={["dataMin - 20", "dataMax + 20"]} allowDecimals={false} {...AXIS} />
        <Tooltip labelFormatter={(w) => `Week of ${shortDate(String(w))}`} formatter={(v) => [`${v} DKK/m²`]} />
        <Legend formatter={(name) => <span style={{ color: "#191919" }}>{name}</span>} />
        {areas.map((a, i) => (
          <Line key={a} dataKey={a} stroke={SERIES[i]} strokeWidth={2} dot={{ r: 4 }} connectNulls />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function PerDay({ data }: { data: { day: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
        {GRID}
        <XAxis dataKey="day" tickFormatter={shortDate} minTickGap={24} {...AXIS} />
        <YAxis allowDecimals={false} width={40} {...AXIS} />
        <Tooltip labelFormatter={(d) => shortDate(String(d))} formatter={(v) => [`${v} listings`]} cursor={{ fill: "#f0f0f0" }} />
        <Bar dataKey="count" fill={SERIES[0]} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
