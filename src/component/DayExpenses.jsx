import { useState } from "react";
import { countryCurrency, useTwdRate } from "./LodgingPrice";

// 每日記帳: each day of the plan keeps its own list of what was spent, saved
// with the day so it syncs and backs up with the itinerary. A foreign amount
// remembers the rate of the moment it was entered, so past totals do not move.
const toHalfWidth = (value) =>
  value.replace(/[０-９．]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0));

const cleanAmount = (value) => {
  const [whole, ...rest] = toHalfWidth(value).replace(/[^\d.]/g, "").split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
};

const formatAmount = (value) => value.toLocaleString("zh-TW", { maximumFractionDigits: 2 });
const formatTwd = (value) => `NT$${Math.round(value).toLocaleString("zh-TW")}`;

const makeExpenseId = () =>
  globalThis.crypto?.randomUUID?.() ?? `expense-${Date.now()}-${Math.random()}`;

// NT$ total of a list; `missing` counts foreign entries no rate is known for.
function sumTwd(expenses, liveRate) {
  let total = 0;
  let missing = 0;
  for (const entry of expenses) {
    const rate = entry.currency === "TWD" ? 1 : entry.rate || liveRate;
    if (rate > 0) total += entry.amount * rate;
    else missing += 1;
  }
  return { total, missing };
}

function DayExpenses({ country, expenses = [], tripExpenses = [], onChange }) {
  const local = countryCurrency(country);
  const isForeign = local.code !== "TWD";
  const live = useTwdRate(local.code);
  const liveRate = live?.rate;
  const symbolOf = (code) => (code === "TWD" ? "NT$" : (local.prefix ?? local.suffix).trim());

  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(local.code);
  const [editingId, setEditingId] = useState(null);

  const clearForm = () => {
    setName("");
    setAmount("");
    setEditingId(null);
  };
  const editing = expenses.find((entry) => entry.id === editingId);
  const value = Number(amount);

  const submit = (event) => {
    event.preventDefault();
    if (!(value > 0)) return;
    const keptRate = editing?.currency === currency ? editing.rate : undefined;
    const rate = currency === "TWD" ? undefined : keptRate || liveRate;
    const entry = {
      id: editing?.id ?? makeExpenseId(),
      name: name.trim() || "未命名",
      amount: value,
      currency,
      ...(rate ? { rate } : {}),
    };
    onChange(
      editing
        ? expenses.map((old) => (old.id === editing.id ? entry : old))
        : [...expenses, entry],
    );
    clearForm();
  };

  const startEdit = (entry) => {
    setEditingId(entry.id);
    setName(entry.name);
    setAmount(String(entry.amount));
    setCurrency(entry.currency);
  };

  const day = sumTwd(expenses, liveRate);
  const trip = sumTwd(tripExpenses, liveRate);

  return (
    <section className="planner-expenses" aria-label="當日記帳">
      <header>
        <h3>記帳</h3>
        <strong>
          {formatTwd(day.total)}
          {day.missing > 0 && <small>（{day.missing} 筆等匯率）</small>}
        </strong>
      </header>
      {expenses.length > 0 && (
        <ul>
          {expenses.map((entry) => (
            <li key={entry.id} className={entry.id === editingId ? "is-editing" : ""}>
              <button type="button" className="planner-expense-row" onClick={() => startEdit(entry)} aria-label={`修改 ${entry.name}`}>
                <span>{entry.name}</span>
                <span className="planner-expense-money">
                  <b>{symbolOf(entry.currency)}{entry.currency === "TWD" ? "" : " "}{formatAmount(entry.amount)}</b>
                  {entry.currency !== "TWD" && (entry.rate || liveRate) > 0 && (
                    <small>≈ {formatTwd(entry.amount * (entry.rate || liveRate))}</small>
                  )}
                </span>
              </button>
              <button
                type="button"
                className="planner-expense-remove"
                aria-label={`刪除 ${entry.name}`}
                onClick={() => {
                  onChange(expenses.filter((old) => old.id !== entry.id));
                  if (entry.id === editingId) clearForm();
                }}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit}>
        <input
          className="planner-expense-name"
          value={name}
          placeholder="項目（午餐、車票…）"
          aria-label="支出項目"
          onChange={(event) => setName(event.target.value)}
        />
        <span className="planner-expense-amount">
          {isForeign ? (
            <select value={currency} onChange={(event) => setCurrency(event.target.value)} aria-label="幣別">
              <option value={local.code}>{symbolOf(local.code)} {local.name}</option>
              <option value="TWD">NT$ 臺幣</option>
            </select>
          ) : (
            <i aria-hidden="true">NT$</i>
          )}
          <input
            value={amount}
            inputMode="decimal"
            placeholder="金額"
            aria-label="金額"
            onChange={(event) =>
              setAmount(event.nativeEvent.isComposing ? event.target.value : cleanAmount(event.target.value))
            }
            onCompositionEnd={(event) => setAmount(cleanAmount(event.currentTarget.value))}
          />
        </span>
        <button type="submit" disabled={!(value > 0)}>
          {editing ? "更新" : "記一筆"}
        </button>
        {editing && (
          <button type="button" className="planner-expense-cancel" onClick={clearForm}>
            取消
          </button>
        )}
      </form>
      {tripExpenses.length > 0 && (
        <p className="planner-expense-trip">
          全程合計 <b>{formatTwd(trip.total)}</b>（{tripExpenses.length} 筆）
        </p>
      )}
    </section>
  );
}

export default DayExpenses;
