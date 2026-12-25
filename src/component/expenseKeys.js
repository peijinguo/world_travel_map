// A copy of a stop (in another version of the day) keeps the original's key.
export const expenseKeyOf = (item) => item.expenseKey ?? item.id;

export const payersOf = (expenses) => [...new Set(expenses.map((entry) => entry.payer).filter(Boolean))];

// Whether any entry names one of the two travellers (or both, 各自付).
export const hasPaidFaces = (expenses = []) =>
  expenses.some((entry) => ["弘哥", "小津", "各自付"].includes(entry.payer));
