// A copy of a stop (in another version of the day) keeps the original's key.
export const expenseKeyOf = (item) => item.expenseKey ?? item.id;

export const payersOf = (expenses) => [...new Set(expenses.map((entry) => entry.payer).filter(Boolean))];
