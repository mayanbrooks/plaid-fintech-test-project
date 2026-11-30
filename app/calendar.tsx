"use client";

import Link from "next/link";
import { useState } from "react";
import { money, offsetMonth, visible, type Transaction } from "../lib/calendar";

export function Calendar({ month, transactions, demo, historyReady, currentDate }: {
  month: string; transactions: Transaction[]; demo: boolean; historyReady: boolean; currentDate: string;
}) {
  const first = new Date(month + "-01T00:00:00Z");
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const dateFor = (day: number) => month + "-" + String(day).padStart(2, "0");
  const [selected, select] = useState(demo ? 11 : currentDate.startsWith(month) ? Number(currentDate.slice(-2)) : 1);
  const eligible = transactions.filter(visible);
  const spending = eligible.filter((entry) => entry.cents > 0);
  const total = spending.reduce((sum, entry) => sum + entry.cents, 0);
  const dayEntries = eligible.filter((entry) => entry.date === dateFor(selected));
  const selectedLabel = new Date(dateFor(selected) + "T00:00:00Z").toLocaleDateString("en-US", {
    month: "long", day: "numeric", weekday: "long", timeZone: "UTC",
  });
  const monthLabel = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const href = (value: string) => "/?view=" + (demo ? "demo" : "app") + "&month=" + value;

  function status(day: number) {
    if (demo) return "No spending";
    const date = dateFor(day);
    if (date > currentDate) return "Upcoming";
    if (!historyReady) return "Importing";
    return "No recorded spending";
  }

  return <section className="calendar-layout">
    <div className="calendar card">
      <div className="calendar-title">
        <div><h2>{monthLabel}</h2><p>{money(total)} recorded spending</p></div>
        <nav className="month-controls" aria-label="Calendar months">
          <Link href={href(offsetMonth(month, -1))} aria-label="Previous month">‹</Link>
          <Link href={href(offsetMonth(month, 1))} aria-label="Next month">›</Link>
        </nav>
      </div>
      <div className="grid">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => <span className="weekday" key={day}>{day}</span>)}
        {Array.from({ length: first.getUTCDay() }, (_, index) => <span className="spacer" key={index} />)}
        {Array.from({ length: days }, (_, index) => {
          const day = index + 1;
          const cents = spending.filter((entry) => entry.date === dateFor(day)).reduce((sum, entry) => sum + entry.cents, 0);
          return <button type="button" key={day} className={cents ? "day has-spending" : "day"} aria-pressed={day === selected}
            aria-label={dateFor(day) + ", " + (cents ? money(cents) : status(day))} onClick={() => select(day)}>
            <span>{day}</span>{cents > 0 && <strong>{money(cents, true)}</strong>}
          </button>;
        })}
      </div>
    </div>
    <aside className="card detail" aria-live="polite">
      <p className="label">Selected day</p>
      <h2>{selectedLabel}</h2>
      <p className="day-total">{money(dayEntries.filter((entry) => entry.cents > 0).reduce((sum, entry) => sum + entry.cents, 0))}</p>
      {dayEntries.length ? <ul className="entries">{dayEntries.map((entry) => <li key={entry.id}>
        <div><strong>{entry.name}</strong><small>{entry.cents < 0 ? "Credit / refund" : entry.category.toLowerCase().replaceAll("_", " ")}</small></div>
        <span>{entry.cents < 0 ? "+" : ""}{money(Math.abs(entry.cents))}</span>
      </li>)}</ul> : <p className="muted">{status(selected)}.</p>}
    </aside>
  </section>;
}
