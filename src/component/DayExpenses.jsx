import { useRef, useState } from "react";
import { holdPlace } from "./holdPlace";
import { countryCurrency } from "./LodgingPrice";
import { payersOf } from "./expenseKeys";
import boyAvatar from "../assets/route-avatar-boy.webp";
import girlAvatar from "../assets/route-avatar-girl.webp";
import "../assets/pages/_expenses.scss";

// 記帳: money is written down on the stop where it was spent, with who paid.
// It is saved with the day (not the stop), so every A／B version counts the
// same spending and removing a stop never loses it. A foreign amount keeps the
// rate of the moment it was entered, so past totals do not move.
const toHalfWidth = (value) =>
  value.replace(/[０-９．]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0));

const cleanAmount = (value) => {
  const [whole, ...rest] = toHalfWidth(value).replace(/[^\d.]/g, "").split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
};

// The people who travel together; 誰付的 picks one of them.
const PEOPLE = ["弘哥", "小津"];
// 各自付: each paid their own half of the amount entered.
const SPLIT = "各自付";
const PAYERS = [...PEOPLE, SPLIT];
const DEFAULT_PAYER = "小津";
// The two heads that walk the route map.
const FACES = { 弘哥: boyAvatar, 小津: girlAvatar };

const hasFace = (name) => name === SPLIT || Boolean(FACES[name]);

// A name from before the list existed has no head, so it stays as text.
// The head(s) of whoever paid for a list of entries, or nothing when no
// entry names one of the two.
export function PaidFaces({ expenses = [] }) {
  const paid = new Set(expenses.flatMap((entry) => (entry.payer === SPLIT ? PEOPLE : entry.payer)));
  const people = PEOPLE.filter((person) => paid.has(person));
  if (!people.length) return null;
  return <Face name={people.length > 1 ? SPLIT : people[0]} />;
}

function Face({ name }) {
  if (name === SPLIT) {
    return (
      <span className="planner-expense-pair" role="img" aria-label={SPLIT} title={SPLIT}>
        {PEOPLE.map((person) => <Face key={person} name={person} />)}
      </span>
    );
  }
  if (!FACES[name]) return null;
  return (
    <span className={`planner-expense-face ${name === "小津" ? "is-girl" : ""}`}>
      <img src={FACES[name]} alt={name} title={name} />
    </span>
  );
}

const formatAmount = (value) => value.toLocaleString("zh-TW", { maximumFractionDigits: 2 });
const formatTwd = (value) => `NT$${Math.round(value).toLocaleString("zh-TW")}`;

const makeExpenseId = () =>
  globalThis.crypto?.randomUUID?.() ?? `expense-${Date.now()}-${Math.random()}`;

const symbolOf = (code, local) => (code === "TWD" ? "NT$" : `${(local.prefix ?? local.suffix).trim()} `);
const rateOf = (entry, liveRate) => (entry.currency === "TWD" ? 1 : entry.rate || liveRate);

// NT$ total of a list; `missing` counts foreign entries no rate is known for.
function sumTwd(expenses, liveRate) {
  let total = 0;
  let missing = 0;
  for (const entry of expenses) {
    const rate = rateOf(entry, liveRate);
    if (rate > 0) total += entry.amount * rate;
    else missing += 1;
  }
  return { total, missing };
}

// The chip on a stop: what was spent there, in the currency it was paid in
// when they all match, otherwise as one NT$ total.
export function StopExpenseButton({ country, liveRate, expenses, open, onClick, emptyLabel = "＋ 記帳" }) {
  const local = countryCurrency(country);
  const currency = expenses[0]?.currency;
  const sameCurrency = expenses.every((entry) => entry.currency === currency);
  const label = !expenses.length
    ? emptyLabel
    : sameCurrency
      ? `${symbolOf(currency, local)}${formatAmount(expenses.reduce((total, entry) => total + entry.amount, 0))}`
      : formatTwd(sumTwd(expenses, liveRate).total);
  return (
    <button
      type="button"
      className={`planner-expense-chip ${expenses.length ? "has-money" : ""}`}
      aria-expanded={open}
      aria-label={expenses.length ? undefined : "記帳"}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

// The list and entry form for one stop (or, with `askName`, for spending that
// belongs to no stop). `onSave(entry)` adds or replaces; `onRemove(id)`.
export function ExpensePanel({ country, liveRate, expenses, askName = false, defaultCurrency, onSave, onDone, onRemove }) {
  const local = countryCurrency(country);
  const [editingId, setEditingId] = useState(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(defaultCurrency ?? local.code);
  const [payer, setPayer] = useState(DEFAULT_PAYER);

  const editing = expenses.find((entry) => entry.id === editingId);
  const value = Number(amount);

  const clearForm = () => {
    setName("");
    setAmount("");
    setPayer(DEFAULT_PAYER);
    setEditingId(null);
  };

  const submit = (event) => {
    event.preventDefault();
    if (!(value > 0)) return;
    const keptRate = editing?.currency === currency ? editing.rate : undefined;
    const rate = currency === "TWD" ? undefined : keptRate || liveRate;
    const entry = {
      ...editing,
      id: editing?.id ?? makeExpenseId(),
      amount: value,
      currency,
      payer,
    };
    if (askName) entry.name = name.trim() || "其他支出";
    if (rate) entry.rate = rate;
    else delete entry.rate;
    onSave(entry);
    clearForm();
    onDone?.();
  };

  const startEdit = (entry) => {
    setEditingId(entry.id);
    setName(entry.name ?? "");
    setAmount(String(entry.amount));
    setCurrency(entry.currency);
    setPayer(entry.payer || DEFAULT_PAYER);
  };

  return (
    <div className="planner-expense-panel">
      {expenses.length > 0 && (
        <ul>
          {expenses.map((entry) => {
            const rate = rateOf(entry, liveRate);
            const title = entry.name ?? entry.stopName;
            return (
              <li key={entry.id} className={entry.id === editingId ? "is-editing" : ""}>
                <button type="button" className="planner-expense-row" onClick={() => startEdit(entry)} aria-label="修改這筆支出">
                  <span>
                    {askName && title && <span>{title}</span>}
                    <small className="planner-expense-who">
                      {hasFace(entry.payer) ? (
                        <Face name={entry.payer} />
                      ) : entry.payer || "未填付款人"}
                    </small>
                  </span>
                  <span className="planner-expense-money">
                    <b>{symbolOf(entry.currency, local)}{formatAmount(entry.amount)}</b>
                    {entry.currency !== "TWD" && rate > 0 && <small>≈ {formatTwd(entry.amount * rate)}</small>}
                  </span>
                </button>
                <button
                  type="button"
                  className="planner-expense-remove"
                  aria-label="刪除這筆支出"
                  onClick={() => {
                    onRemove(entry.id);
                    if (entry.id === editingId) clearForm();
                  }}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={submit}>
        {askName && (
          <input
            className="planner-expense-name"
            value={name}
            placeholder="項目"
            aria-label="支出項目"
            onChange={(event) => setName(event.target.value)}
          />
        )}
        <span className="planner-expense-amount">
          {local.code !== "TWD" ? (
            <select value={currency} onChange={(event) => setCurrency(event.target.value)} aria-label="幣別">
              <option value={local.code}>{symbolOf(local.code, local)}{local.name}</option>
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
        <span className="planner-expense-payer" role="group" aria-label="誰付的">
          <span>誰付的</span>
          {(PAYERS.includes(payer) ? PAYERS : [...PAYERS, payer]).map((name) => (
            <button
              type="button"
              key={name}
              className={`planner-expense-person ${payer === name ? "is-active" : ""}`}
              aria-pressed={payer === name}
              onClick={() => setPayer(name)}
            >
              {hasFace(name) ? <Face name={name} /> : name}
            </button>
          ))}
        </span>
        <button type="submit" className="planner-expense-submit" disabled={!(value > 0)}>
          {editing ? "更新" : "記下"}
        </button>
        {editing && (
          <button type="button" className="planner-expense-cancel" onClick={() => { clearForm(); onDone?.(); }}>
            取消
          </button>
        )}
      </form>
    </div>
  );
}

function PayerTotals({ expenses: entered, liveRate }) {
  // A 各自付 entry counts half for each.
  const expenses = entered.flatMap((entry) =>
    entry.payer === SPLIT
      ? PEOPLE.map((payer) => ({ ...entry, payer, amount: entry.amount / PEOPLE.length }))
      : entry,
  );
  const payers = payersOf(expenses);
  if (!payers.length) return null;
  const unnamed = expenses.filter((entry) => !entry.payer);
  const rows = payers.map((payer) => [payer, expenses.filter((entry) => entry.payer === payer)]);
  if (unnamed.length) rows.push(["未填", unnamed]);
  return (
    <p className="planner-expense-payers">
      {rows.map(([payer, list]) => (
        <span key={payer}>
          {hasFace(payer) ? <Face name={payer} /> : payer} <b>{formatTwd(sumTwd(list, liveRate).total)}</b>
        </span>
      ))}
    </p>
  );
}

// What a whole list adds up to, and how much each person paid.
export function ExpenseTotals({ liveRate, expenses, label }) {
  if (!expenses.length) return null;
  return (
    <div className="planner-expense-trip">
      <p>{label} <b>{formatTwd(sumTwd(expenses, liveRate).total)}</b>（{expenses.length} 筆）</p>
      <PayerTotals expenses={expenses} liveRate={liveRate} />
    </div>
  );
}

// Under the day's stops: today's and the whole trip's totals by payer, and the
// spending that is on no stop of the version being shown.
function DayExpenses({ country, liveRate, expenses, stopKeys, tripExpenses, onSave, onRemove }) {
  const [open, setOpen] = useState(false);
  const returnRef = useRef(null);
  const loose = expenses.filter((entry) => !stopKeys.has(entry.stopKey));
  const day = sumTwd(expenses, liveRate);

  return (
    <section className="planner-expenses" aria-label="記帳合計">
      <header>
        <h3>今日合計</h3>
        <strong>
          {formatTwd(day.total)}
          {day.missing > 0 && <small>（{day.missing} 筆等匯率）</small>}
        </strong>
      </header>
      <PayerTotals expenses={expenses} liveRate={liveRate} />
      <button type="button" className="planner-expense-other" aria-expanded={open} onClick={() => {
          returnRef.current = holdPlace(".planner-expense-other");
          setOpen(!open);
        }}>
        其他支出{loose.length ? `（${loose.length} 筆）` : " ＋"}
      </button>
      {(open || loose.length > 0) && (
        <ExpensePanel
          country={country}
          liveRate={liveRate}
          expenses={loose}
          askName
          onSave={onSave}
          onDone={() => returnRef.current?.()}
          onRemove={onRemove}
        />
      )}
      <ExpenseTotals liveRate={liveRate} expenses={tripExpenses} label="全程合計" />
    </section>
  );
}

export default DayExpenses;
