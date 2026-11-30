export type Transaction = {
  id: string;
  date: string;
  name: string;
  cents: number;
  category: string;
  currency: string | null;
  pending: boolean;
};

const excluded = new Set(["INCOME", "TRANSFER_IN", "TRANSFER_OUT", "LOAN_PAYMENTS"]);

export function visible(transaction: Transaction) {
  return !transaction.pending && transaction.currency === "USD" &&
    !excluded.has(transaction.category);
}

export function money(cents: number, compact = false) {
  const amount = cents / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD",
    minimumFractionDigits: compact && Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

export function offsetMonth(month: string, offset: number) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
}

export function today() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

export function samples(month: string): Transaction[] {
  const entries = [
    [2, "Oat & Oak Coffee", 650, "FOOD_AND_DRINK"],
    [3, "Whole Foods Market", 6240, "FOOD_AND_DRINK"],
    [5, "City Metro", 275, "TRANSPORTATION"],
    [5, "Supper Club", 3300, "FOOD_AND_DRINK"],
    [7, "Corner Books", 2400, "GENERAL_MERCHANDISE"],
    [8, "Spotify", 1199, "ENTERTAINMENT"],
    [11, "Little Fern Café", 850, "FOOD_AND_DRINK"],
    [11, "Trader Joe’s", 4875, "FOOD_AND_DRINK"],
    [11, "City Metro", 275, "TRANSPORTATION"],
    [13, "Neighborhood Market", 3200, "FOOD_AND_DRINK"],
    [15, "Sunday Cinema", 1700, "ENTERTAINMENT"],
    [17, "Trader Joe’s", 7136, "FOOD_AND_DRINK"],
    [19, "Corner Books", -1200, "GENERAL_MERCHANDISE"],
    [21, "City Metro", 550, "TRANSPORTATION"],
    [23, "Olive & Thyme", 4560, "FOOD_AND_DRINK"],
  ] as const;

  return entries.map(([day, name, cents, category], index) => ({
    id: String(index), date: month + "-" + String(day).padStart(2, "0"),
    name, cents, category, currency: "USD", pending: false,
  }));
}
