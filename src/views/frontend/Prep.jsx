import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../../context/AuthContext";
import { savePrepCloud, subscribePrepCloud } from "../../services/firebase";
import "../../assets/pages/_prep.scss";
import CountryScene from "../../component/CountryScene";
import { ExpensePanel, ExpenseTotals, PaidFaces, StopExpenseButton } from "../../component/DayExpenses";
import { holdPlace } from "../../component/holdPlace";
import { hasPaidFaces } from "../../component/expenseKeys";
import { countryCurrency, useTwdRate } from "../../component/LodgingPrice";
import { prepStarterFor } from "../../data/prepStarters";
import { storageKeyFor } from "../../services/syncCode";
import PrepSnowCap from "../../component/PrepSnowCap";

// How long a finger rests on a row before the row is picked up to move.
const LONG_PRESS_MS = 380;

// 行前準備: a hand-drawn notebook checklist. Tapping an item ticks its box and
// strikes it through; items can be added and removed. It syncs with the
// chosen trip, or stays on this device when no trip is chosen.
const LOCAL_KEY = "yuki-tabi-prep-items";

const makeId = () => `prep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
// A new trip starts from its country's own list (src/data/prepStarters.js).
const starterList = (country) =>
  prepStarterFor(country).map((text, index) => ({ id: `starter-${index + 1}`, text, done: false }));

// Items reworded in a starter list after trips were made from it: saved lists
// get the new wording too.
const RENAMED = { "護照（效期 6 個月以上）": "護照" };
const withRenames = (list) =>
  Array.isArray(list) ? list.map((item) => (RENAMED[item?.text] ? { ...item, text: RENAMED[item.text] } : item)) : list;
const hasRenames = (list) => Array.isArray(list) && list.some((item) => RENAMED[item?.text]);

// Each country keeps its own copy on this device (Japan the original one).
const loadLocal = (country) => {
  try {
    const saved = withRenames(JSON.parse(localStorage.getItem(storageKeyFor(LOCAL_KEY, country))));
    return Array.isArray(saved) && !isUntouchedJapanList(saved, country) ? saved : starterList(country);
  } catch {
    return starterList(country);
  }
};

// Before each country had its own list, every trip started from Japan's. A
// list still exactly that, untouched, in another country gets that country's.
const isUntouchedJapanList = (list, country) => {
  if (country === "japan" || !Array.isArray(list) || !list.length) return false;
  const japan = prepStarterFor("japan");
  return list.length === japan.length &&
    list.every((item, index) => item.id === `starter-${index + 1}` && item.text === japan[index] && !item.done && !item.expenses?.length);
};

// An amount may be written down before its item is ticked. Until then it is
// worth today's rate; ticking fixes the rate of that moment, and unticking
// lets it float again.
const withoutRate = (entry) => {
  const copy = { ...entry };
  delete copy.rate;
  return copy;
};
const expensesOf = (item) =>
  (item.done ? item.expenses : item.expenses?.map(withoutRate)) ?? [];

// A slightly wobbly square, drawn like a pen box; a tick appears when done.
function HandBox({ done }) {
  return (
    <svg className="prep-box" viewBox="0 0 28 28" aria-hidden="true">
      <path className="prep-box-frame" d="M4.6 5.2c6.2-.9 12.7-.6 18.6-.3.6 6 .4 12.3.1 18.4-6.3.6-12.4.4-18.5.1-.5-6-.6-12.1-.2-18.2z" />
      {done && <path className="prep-box-tick" d="M7.5 14.6c2 1.6 3.4 3.4 4.6 5.4 3-6.2 7-11.2 12.6-15.6" />}
    </svg>
  );
}

function Prep() {
  const { user, syncSpaceId, country } = useAuth();
  const cloudKey = user && syncSpaceId ? syncSpaceId : null;
  const [items, setItems] = useState(() => loadLocal(country));
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const cloudReadyRef = useRef(false);

  // Follow the trip's list; a trip with no list yet starts from this device's.
  useEffect(() => {
    cloudReadyRef.current = false;
    if (!cloudKey) return undefined;
    return subscribePrepCloud(
      cloudKey,
      (savedItems) => {
        const cloudItems = withRenames(savedItems);
        if (hasRenames(savedItems)) {
          savePrepCloud(cloudKey, cloudItems).catch((error) => console.error("無法同步行前準備清單", error));
        }
        if (Array.isArray(cloudItems) && !isUntouchedJapanList(cloudItems, country)) {
          setItems(cloudItems);
        } else if (!cloudReadyRef.current) {
          const starter = Array.isArray(cloudItems) ? starterList(country) : loadLocal(country);
          setItems(starter);
          savePrepCloud(cloudKey, starter).catch((error) =>
            console.error("無法建立行前準備清單", error),
          );
        }
        cloudReadyRef.current = true;
      },
      (error) => console.error("無法即時接收行前準備清單", error),
    );
  }, [cloudKey, country]);

  // Each change builds on the latest list, so quick taps never undo each other.
  const latestRef = useRef(items);
  latestRef.current = items;
  const commit = (change) => {
    const nextItems = change(latestRef.current);
    latestRef.current = nextItems;
    setItems(nextItems);
    try {
      localStorage.setItem(storageKeyFor(LOCAL_KEY, country), JSON.stringify(nextItems));
    } catch {
      // Storage full or blocked: the list still syncs to the trip.
    }
    if (cloudKey) {
      savePrepCloud(cloudKey, nextItems)
        .then(() => setStatus(""))
        .catch((error) => {
          console.error("無法同步行前準備清單", error);
          setStatus("已存在此裝置，雲端同步失敗");
        });
    }
  };

  // 記帳: what each item cost and who paid, kept on the item itself. Ticking
  // an item asks for it in a sheet; `ticked` tells that apart from opening the
  // sheet on an amount already written down.
  const [sheet, setSheet] = useState(null);
  // Closing the sheet puts the item back where it was on screen.
  const returnRef = useRef(null);
  const openSheet = (id, ticked) => {
    returnRef.current = holdPlace(`.prep-list > li[data-id="${CSS.escape(id)}"]`);
    setSheet({ id, ticked });
  };
  const closeSheet = () => {
    setSheet(null);
    returnRef.current?.();
  };
  const liveRate = useTwdRate(countryCurrency(country).code)?.rate;
  const changeExpenses = (id, change) =>
    commit((list) =>
      list.map((item) => (item.id === id ? { ...item, expenses: change(item.expenses ?? []) } : item)),
    );
  const saveExpense = (id, entry) =>
    commit((list) =>
      list.map((item) => {
        if (item.id !== id) return item;
        const saved = item.done ? entry : withoutRate(entry);
        const old = item.expenses ?? [];
        return {
          ...item,
          expenses: old.some((other) => other.id === saved.id)
            ? old.map((other) => (other.id === saved.id ? saved : other))
            : [...old, saved],
        };
      }),
    );
  const removeExpense = (id, entryId) =>
    changeExpenses(id, (list) => list.filter((entry) => entry.id !== entryId));

  const toggle = (id) =>
    commit((list) =>
      list.map((item) => {
        if (item.id !== id) return item;
        const done = !item.done;
        if (!item.expenses) return { ...item, done };
        const expenses = item.expenses.map((entry) =>
          done && entry.currency !== "TWD" && liveRate
            ? { ...entry, rate: liveRate }
            : withoutRate(entry),
        );
        return { ...item, done, expenses };
      }),
    );
  // Removing shows an undo bar for a few seconds, so a stray tap on × is
  // never final.
  const [removed, setRemoved] = useState(null);
  const undoTimer = useRef(null);
  const remove = (id) => {
    const index = latestRef.current.findIndex((item) => item.id === id);
    if (index < 0) return;
    setRemoved({ item: latestRef.current[index], index });
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setRemoved(null), 6000);
    commit((list) => list.filter((item) => item.id !== id));
  };
  const undoRemove = () => {
    if (!removed) return;
    clearTimeout(undoTimer.current);
    const { item, index } = removed;
    setRemoved(null);
    commit((list) => {
      if (list.some((other) => other.id === item.id)) return list;
      const next = [...list];
      next.splice(Math.min(index, next.length), 0, item);
      return next;
    });
  };
  useEffect(() => () => clearTimeout(undoTimer.current), []);
  const add = (event) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    commit((list) => [...list, { id: makeId(), text, done: false }]);
    setDraft("");
  };

  // Reordering: drag a row's grip (mouse or finger) up or down; the rows move
  // as it passes them and the new order is saved on release. With the
  // keyboard, the grip's ↑ / ↓ keys move the item one place.
  const listRef = useRef(null);
  const [draggingId, setDraggingId] = useState(null);
  // Read by the pointer handlers, which can run before the next render.
  const draggingRef = useRef(null);
  const moveTo = (list, id, target) => {
    const from = list.findIndex((item) => item.id === id);
    if (from < 0 || target === from || target < 0 || target >= list.length) return list;
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(target, 0, moved);
    return next;
  };
  const beginDrag = (id) => {
    draggingRef.current = id;
    setDraggingId(id);
  };
  // The grip starts a drag at once (mouse or finger).
  const startDrag = (event, id) => {
    if (event.button > 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    beginDrag(id);
  };
  // On a touch screen, holding a finger still on a row for a moment also
  // picks it up; moving before then is a scroll and cancels it.
  const pressRef = useRef(null);
  // A click right after a long press or drag must not tick the item.
  const suppressClickRef = useRef(false);
  const cancelPress = () => {
    if (pressRef.current) clearTimeout(pressRef.current.timer);
    pressRef.current = null;
  };
  const rowPointerDown = (event, id) => {
    if (event.pointerType === "mouse" || draggingRef.current) return;
    if (event.target.closest(".prep-grip, .prep-remove, .prep-expense-toggle, .prep-edit")) return;
    cancelPress();
    const press = { x: event.clientX, y: event.clientY, pointerId: event.pointerId, target: event.target };
    press.timer = setTimeout(() => {
      pressRef.current = null;
      suppressClickRef.current = true;
      press.target.setPointerCapture?.(press.pointerId);
      navigator.vibrate?.(15);
      beginDrag(id);
    }, LONG_PRESS_MS);
    pressRef.current = press;
  };
  const rowPointerMove = (event) => {
    const press = pressRef.current;
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8) cancelPress();
    dragMove(event);
  };
  const rowPointerEnd = () => {
    cancelPress();
    endDrag();
  };
  const dragMove = (event) => {
    const id = draggingRef.current;
    if (!id) return;
    event.stopPropagation();
    const rows = [...(listRef.current?.children ?? [])];
    // The row the finger is over (by the rows' middles) is where it goes.
    let target = rows.findIndex((row) => {
      const { top, height } = row.getBoundingClientRect();
      return event.clientY < top + height / 2;
    });
    if (target < 0) target = rows.length;
    const from = latestRef.current.findIndex((item) => item.id === id);
    if (target > from) target -= 1;
    if (target === from) return;
    latestRef.current = moveTo(latestRef.current, id, target);
    setItems(latestRef.current);
  };
  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = null;
    setDraggingId(null);
    suppressClickRef.current = true;
    setTimeout(() => { suppressClickRef.current = false; }, 400);
    commit((list) => list);
  };
  // While an item is being dragged, the finger moves it instead of scrolling
  // the page (React's touch listeners are passive, so this one is native).
  useEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    const holdScroll = (event) => {
      if (draggingRef.current && event.cancelable) event.preventDefault();
    };
    list.addEventListener("touchmove", holdScroll, { passive: false });
    return () => list.removeEventListener("touchmove", holdScroll);
  }, []);
  useEffect(() => cancelPress, []);
  const tick = (id) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const item = latestRef.current.find((entry) => entry.id === id);
    toggle(id);
    if (item && !item.done && !item.expenses?.length) openSheet(id, true);
  };
  // Renaming: the box ticks, the words open for editing. Enter or leaving the
  // field saves, Esc (or an empty name) keeps the old one.
  const [editing, setEditing] = useState(null);
  const editingRef = useRef(null);
  const changeEdit = (next) => {
    editingRef.current = next;
    setEditing(next);
  };
  const startEdit = (item) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    changeEdit({ id: item.id, text: item.text });
  };
  const finishEdit = () => {
    const current = editingRef.current;
    if (!current) return;
    changeEdit(null);
    const text = current.text.trim();
    const old = latestRef.current.find((item) => item.id === current.id);
    if (!text || !old || old.text === text) return;
    commit((list) => list.map((item) => (item.id === current.id ? { ...item, text } : item)));
  };
  const sheetItem = sheet && items.find((item) => item.id === sheet.id);
  useEffect(() => {
    if (!sheet) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      setSheet(null);
      returnRef.current?.();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [sheet]);
  const stepMove = (event, id) => {
    const delta = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    commit((list) => moveTo(list, id, list.findIndex((item) => item.id === id) + delta));
  };

  const doneCount = items.filter((item) => item.done).length;

  return (
    <section className="prep-page">
      {/* Each country shows its own picture. */}
      <CountryScene country={country} page="prep" />
      <div className="prep-notebook">
        {country === "japan" && <PrepSnowCap />}
        <div className="prep-sheet">
        <header className="prep-heading">
          <h1><span className="brush-title">行前準備</span></h1>
          <p>
            {items.length ? (
              <span
                className="prep-progress"
                role="progressbar"
                aria-label="準備進度"
                aria-valuemin={0}
                aria-valuemax={items.length}
                aria-valuenow={doneCount}
              >
                <span>{doneCount} / {items.length}</span>
                <span className="prep-progress-bar">
                  <i style={{ width: `${(doneCount / items.length) * 100}%` }} />
                </span>
              </span>
            ) : (
              "清單是空的，在下面寫上要準備的東西"
            )}
            {status && <span className="prep-status"> · {status}</span>}
          </p>
        </header>
        <ul
          className="prep-list"
          ref={listRef}
          // The long-press menu stays available while renaming (to paste).
          onContextMenu={(event) => !event.target.closest("input") && event.preventDefault()}
        >
          {items.map((item) => (
            <li
              key={item.id}
              data-id={item.id}
              className={[item.done && "is-done", draggingId === item.id && "is-dragging"].filter(Boolean).join(" ") || undefined}
              onPointerDown={(event) => rowPointerDown(event, item.id)}
              onPointerMove={rowPointerMove}
              onPointerUp={rowPointerEnd}
              onPointerCancel={rowPointerEnd}
            >
              <button
                type="button"
                className="prep-grip"
                aria-label={`移動「${item.text}」（拖曳，或按上下鍵）`}
                title="拖曳調整順序"
                onPointerDown={(event) => startDrag(event, item.id)}
                onKeyDown={(event) => stepMove(event, item.id)}
              >
                <svg viewBox="0 0 12 20" aria-hidden="true">
                  <circle cx="3.5" cy="4" r="1.6" /><circle cx="8.5" cy="4" r="1.6" />
                  <circle cx="3.5" cy="10" r="1.6" /><circle cx="8.5" cy="10" r="1.6" />
                  <circle cx="3.5" cy="16" r="1.6" /><circle cx="8.5" cy="16" r="1.6" />
                </svg>
              </button>
              <button
                type="button"
                className="prep-check"
                aria-pressed={item.done}
                aria-label={`打勾「${item.text}」`}
                onClick={() => tick(item.id)}
              >
                {/* A paid-for item shows who paid where its ticked box was. */}
                {item.done && hasPaidFaces(item.expenses) ? (
                  <span className="prep-paid">
                    <PaidFaces expenses={item.expenses} />
                  </span>
                ) : (
                  <HandBox done={item.done} />
                )}
              </button>
              {editing?.id === item.id ? (
                <input
                  className="prep-edit"
                  value={editing.text}
                  aria-label="修改項目名稱"
                  maxLength={80}
                  autoFocus
                  onChange={(event) => changeEdit({ id: item.id, text: event.target.value })}
                  onBlur={finishEdit}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === "Enter") finishEdit();
                    if (event.key === "Escape") changeEdit(null);
                  }}
                />
              ) : (
                <button type="button" className="prep-name" title="修改名稱" onClick={() => startEdit(item)}>
                  <span className="prep-text">
                    <span>{item.text}</span>
                  </span>
                </button>
              )}
              {(!item.done || item.expenses?.length > 0) && (
                <span className="prep-expense-toggle">
                  <StopExpenseButton
                    country={country}
                    liveRate={liveRate}
                    expenses={expensesOf(item)}
                    // Short, so the item's words keep their room.
                    emptyLabel="＋$"
                    open={sheet?.id === item.id}
                    onClick={() => openSheet(item.id, false)}
                  />
                </span>
              )}
              <button
                type="button"
                className="prep-remove"
                aria-label={`刪除「${item.text}」`}
                onClick={() => !draggingId && remove(item.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        {removed && (
          <p className="prep-undo" role="status">
            <span>已刪除「{removed.item.text}」</span>
            <button type="button" onClick={undoRemove}>復原</button>
          </p>
        )}
        <form className="prep-add" onSubmit={add}>
          <HandBox done={false} />
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="再寫一項…"
            maxLength={80}
          />
          <button type="submit" aria-label="加入" data-tooltip="加入">
            {/* Three list lines with a plus: add to the list. */}
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3.5 6h12M3.5 11.5h12M3.5 17h6M17.5 13v8M13.5 17h8" />
            </svg>
          </button>
        </form>
        <ExpenseTotals liveRate={liveRate} expenses={items.flatMap(expensesOf)} label="行前合計" />
        </div>
      </div>
      {sheetItem && createPortal(
        <div className="prep-sheet-backdrop" onClick={closeSheet}>
          <div
            className="prep-money-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={`${sheetItem.text} 記帳`}
            onClick={(event) => event.stopPropagation()}
          >
            <h2>{sheetItem.text} 花多少？</h2>
            {/* Things for the trip are mostly bought at home, in NT$. */}
            <ExpensePanel
              key={sheetItem.id}
              country={country}
              liveRate={liveRate}
              expenses={expensesOf(sheetItem)}
              defaultCurrency="TWD"
              onSave={(entry) => {
                saveExpense(sheetItem.id, entry);
                closeSheet();
              }}
              onRemove={(entryId) => removeExpense(sheetItem.id, entryId)}
            />
            <button type="button" className="prep-money-skip" onClick={closeSheet}>
              {sheet.ticked ? "不用記，只打勾" : "關閉"}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}

// A fresh list for each country, so moving between countries never shows
// another country's list.
function PrepRoute() {
  const { country } = useAuth();
  return <Prep key={country} />;
}

export default PrepRoute;
