import React, { useMemo, useState, useEffect } from 'react';
import { Trip, Expense, TripMember, Category } from '../../api/supabaseApi';
import { Spinner, EmptyState } from '../../components/ui';
import { DollarSign, RefreshCw } from 'lucide-react';
import { api } from '../../api/supabaseApi';
import { formatCurrencyAmount, isFiniteRate, normalizeCurrency, SUPPORTED_CURRENCIES, resolveDisplayAmount } from '../../lib/currency';
import { inclusiveDateRange, allocateInclusiveAmount } from '../../lib/expenseAllocation';

interface Props {
  trip: Trip;
  expenses: Expense[];
  tripMembers: TripMember[];
  categories: Category[];
  loading: boolean;
}

// 解析本地日期字串（避免 UTC 偏移）
function parseLocalDate(d: string): Date {
  const s = d.includes('T') ? d.slice(0, 10) : d;
  const [y, m, day] = s.split('-').map(Number);
  return new Date(y, m - 1, day);
}

// 產生行程每一天的日期列表
function getTripDates(start: string, end: string): string[] {
  const dates: string[] = [];
  const s = parseLocalDate(start);
  const e = parseLocalDate(end);
  let cur = new Date(s);
  while (cur <= e) {
    const y = cur.getFullYear();
    const m = String(cur.getMonth() + 1).padStart(2, '0');
    const d = String(cur.getDate()).padStart(2, '0');
    dates.push(`${y}-${m}-${d}`);
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

// 格式化日期為 M/D
function formatShortDate(d: string): string {
  const s = d.includes('T') ? d.slice(0, 10) : d;
  const parts = s.split('-');
  return `${parseInt(parts[1] || '0')}/${parseInt(parts[2] || '0')}`;
}

// localStorage key for display currency preference
const DISPLAY_CURRENCY_KEY = 'trip_display_currency';

export default function ExpenseBreakdownTab({ trip, expenses, tripMembers, categories, loading }: Props) {
  // 分攤成員篩選
  const [selectedSplitter, setSelectedSplitter] = useState<string>('ALL');

  // 顯示貨幣（個人偏好，儲存於 localStorage）
  const [displayCurrency, setDisplayCurrency] = useState<string>(() => {
    let savedCurrency = '';
    try {
      savedCurrency = localStorage.getItem(DISPLAY_CURRENCY_KEY) || '';
    } catch {
      // Private browsing or storage policy should not prevent the analysis table from rendering.
    }
    return normalizeCurrency(savedCurrency, normalizeCurrency(trip.Base_Currency, 'HKD'));
  });
  const [resolvedAmounts, setResolvedAmounts] = useState<Map<string, number>>(new Map());
  const [missingRateExpenses, setMissingRateExpenses] = useState<Array<{ expenseId: string; date: string; from: string; to: string }>>([]);
  const [rateLoading, setRateLoading] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);

  // 更新 localStorage 並取得匯率
  const handleCurrencyChange = (newCurrency: string) => {
    const safeCurrency = normalizeCurrency(newCurrency, normalizeCurrency(trip.Base_Currency, 'HKD'));
    setDisplayCurrency(safeCurrency);
    setResolvedAmounts(new Map());
    setMissingRateExpenses([]);
    setRateError(null);
    try {
      localStorage.setItem(DISPLAY_CURRENCY_KEY, safeCurrency);
    } catch {
      // A storage failure should not block the current view.
    }
  };

  // 逐筆以支出日期取得歷史匯率；已有目標外幣原始金額時直接使用。
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const baseCurrency = normalizeCurrency(trip.Base_Currency, 'HKD');
    const targetCurrency = normalizeCurrency(displayCurrency, baseCurrency);
    setRateLoading(targetCurrency !== baseCurrency && expenses.length > 0);
    setRateError(null);

    const direct = new Map<string, number>();
    const pending = expenses.filter(expense => {
      const amount = resolveDisplayAmount({
        originalAmount: expense.Original_Amount,
        originalCurrency: expense.Currency,
        baseAmount: expense.Base_Amount,
        baseCurrency,
        displayCurrency: targetCurrency,
      });
      if (amount !== null) {
        direct.set(expense.Expense_ID, amount);
        return false;
      }
      return true;
    });
    setResolvedAmounts(direct);
    setMissingRateExpenses([]);

    if (pending.length === 0) {
      setRateLoading(false);
      return () => { active = false; controller.abort(); };
    }

    Promise.all(pending.map(async expense => {
      const from = normalizeCurrency(expense.Currency, baseCurrency);
      const result = await api.getHistoricalExchangeRate(from, targetCurrency, expense.Date, controller.signal);
      return { expense, from, result };
    })).then(results => {
      if (!active) return;
      const next = new Map(direct);
      const missing: Array<{ expenseId: string; date: string; from: string; to: string }> = [];
      results.forEach(({ expense, from, result }) => {
        if (result.success && isFiniteRate(result.data.rate)) {
          next.set(expense.Expense_ID, Number(expense.Original_Amount) * result.data.rate);
        } else {
          missing.push({ expenseId: expense.Expense_ID, date: expense.Date || '', from, to: targetCurrency });
        }
      });
      setResolvedAmounts(next);
      setMissingRateExpenses(missing);
      setRateError(missing.length > 0 ? `${missing.length} 筆支出缺少當日匯率，已顯示 —，未把 HKD 數值誤標成 ${targetCurrency}。` : null);
    }).catch(() => {
      if (active) setRateError('部分支出暫時無法取得當日匯率，已顯示 —。');
    }).finally(() => {
      if (active) setRateLoading(false);
    });

    return () => { active = false; controller.abort(); };
  }, [displayCurrency, trip.Base_Currency, expenses]);

  const effectiveDisplayCurrency = normalizeCurrency(displayCurrency, normalizeCurrency(trip.Base_Currency, 'HKD'));

  // 行程成員包含登入協作者與創建者輸入的姓名同行者；姓名型同行者使用穩定的本地 key。
  const tripMemberObjects = useMemo(() => {
    const names = Array.from(new Set([
      ...tripMembers.map(member => member.Member_Name || ''),
      ...(trip.Traveler_Names || []),
    ].map(name => name.trim()).filter(Boolean)));
    return names.map(name => tripMembers.find(member => member.Member_Name === name) || {
      Trip_Member_ID: `traveler-${name}`,
      Trip_ID: trip.Trip_ID,
      Member_ID: `traveler-${name}`,
      Member_Name: name,
      Is_Owner: false,
      Created_At: '',
    });
  }, [tripMembers, trip.Traveler_Names, trip.Trip_ID]);

  // 行程日期列表
  const tripDates = useMemo(() => getTripDates(trip.Start_Date, trip.End_Date), [trip.Start_Date, trip.End_Date]);

  // 篩選後的支出
  // Fix: 當 Splitters 為空時，代表全體成員平分，應包含在每個人的視圖中
  const filteredExpenses = useMemo(() => {
    if (selectedSplitter === 'ALL') return expenses;
    // Find the member ID for the selected splitter name
    const selectedMemberId = tripMemberObjects.find(m => m.Member_Name === selectedSplitter)?.Member_ID;
    return expenses.filter(e => {
      // Prefer UUID-based matching when Splitter_IDs are available
      if (e.Splitter_IDs && e.Splitter_IDs.length > 0 && selectedMemberId) {
        return e.Splitter_IDs.includes(selectedMemberId);
      }
      const splitters = (e.Splitters || '').split(',').map(s => s.trim()).filter(Boolean);
      // Empty splitters means ALL members share this expense
      if (splitters.length === 0) return true;
      return splitters.includes(selectedSplitter);
    });
  }, [expenses, selectedSplitter, tripMemberObjects, trip.Traveler_Names]);

  // 建立分類結構
  const activeCategories = categories.filter(c => String(c.Is_Active).toUpperCase() === 'TRUE');
  const categoryStructure = useMemo(() => {
    const map: Array<{ main: string; subs: string[] }> = [];
    const seen = new Map<string, Set<string>>();
    activeCategories.forEach(c => {
      if (!seen.has(c.Main_Category)) {
        seen.set(c.Main_Category, new Set());
        map.push({ main: c.Main_Category, subs: [] });
      }
      const entry = map.find(e => e.main === c.Main_Category);
      if (entry && !seen.get(c.Main_Category)!.has(c.Sub_Category)) {
        seen.get(c.Main_Category)!.add(c.Sub_Category);
        entry.subs.push(c.Sub_Category);
      }
    });
    return map;
  }, [activeCategories]);

  // 計算每筆支出的分攤金額（base currency）
  // Fix: 當 Splitters 為空時，代表全體成員平分，應除以全部成員數
  const getEffectiveAmount = (e: Expense): number => {
    const total = resolvedAmounts.get(e.Expense_ID) ?? 0;
    if (selectedSplitter === 'ALL') return total;
    // Prefer UUID-based count for accuracy
    if (e.Splitter_IDs && e.Splitter_IDs.length > 0) {
      return total / e.Splitter_IDs.length;
    }
    const splitters = (e.Splitters || '').split(',').map(s => s.trim()).filter(Boolean);
    if (splitters.length > 0) return total / splitters.length;
    // Empty splitters = all members share equally
    const memberCount = tripMemberObjects.length || 1;
    return total / memberCount;
  };

  // 判斷某分類是否需要日期分攤
  // 鐵路套票：主分類「交通」子分類含「鐵路」「套票」「Pass」「Rail」
  // 酒店/民宿：主分類「住宿」或子分類含「酒店」「民宿」「Airbnb」
  // 機票：主分類「機票」或子分類「機票」
  const getDateSpread = (e: Expense): string[] => {
    const main = (e.Main_Category || '').toLowerCase();
    const sub = (e.Sub_Category || '').toLowerCase();
    const isRailPass = (main === '交通' || main === '鐵路') &&
      (sub.includes('鐵路') || sub.includes('套票') || sub.includes('pass') || sub.includes('rail') || main.includes('鐵路'));
    const isRentalCar = main === '交通' && (sub.includes('租賃汽車') || sub.includes('租車') || sub.includes('rental'));
    const isInsurance = main.includes('保險') || sub.includes('保險') || main.includes('insurance') || sub.includes('insurance');
    const isAccommodation = main === '住宿' || sub.includes('酒店') || sub.includes('民宿') || sub.includes('airbnb') || sub.includes('bnb');
    const isFlight = main === '機票' || sub === '機票';

    const toDateStr = (d: string) => d?.includes('T') ? d.slice(0, 10) : (d || '');

    // 產生從 start 到 end（含頭尾）的每一天
    const spreadDates = (start: string, end: string): string[] => inclusiveDateRange(start, end);

    if (isRentalCar || isInsurance) {
      // Analysis allocation follows the trip period, inclusive of both the
      // first and last day. Item-specific pickup/return or policy dates stay
      // available as metadata, but must not shorten the daily analysis view.
      return tripDates.length > 0
        ? tripDates
        : spreadDates(toDateStr(e.Date || ''), toDateStr(e.Date || ''));
    }
    if (isRailPass) {
      // 鐵路套票：用 Check_In_Date / Check_Out_Date 或 Flight_Date / Arrival_Date 或 Date
      const start = toDateStr(e.Check_In_Date || e.Flight_Date || e.Date || '');
      const end = toDateStr(e.Check_Out_Date || e.Arrival_Date || e.Date || '');
      return spreadDates(start, end);
    }
    if (isAccommodation) {
      // 酒店/民宿：Check_In_Date 到 Check_Out_Date（不含退房日）
      // Fix: 住宿費用只攝提到實際過夜的日期，不含 checkout 當天
      const start = toDateStr(e.Check_In_Date || e.Date || '');
      const end = toDateStr(e.Check_Out_Date || e.Date || '');
      if (!start || !end || start === end) return start ? [start] : [];
      // Exclude checkout day: generate dates from start to day before end
      const dates: string[] = [];
      const s = parseLocalDate(start);
      const e2 = parseLocalDate(end);
      let cur = new Date(s);
      while (cur < e2) {
        const y = cur.getFullYear();
        const m = String(cur.getMonth() + 1).padStart(2, '0');
        const d2 = String(cur.getDate()).padStart(2, '0');
        dates.push(`${y}-${m}-${d2}`);
        cur.setDate(cur.getDate() + 1);
      }
      return dates.length > 0 ? dates : [start];
    }
    if (isFlight) {
      // 機票：出發日 + 回程日（Arrival_Date 作為回程日）
      const dep = toDateStr(e.Flight_Date || e.Date || '');
      const ret = toDateStr(e.Arrival_Date || '');
      if (ret && ret !== dep) return [dep, ret].filter(Boolean);
      return dep ? [dep] : [];
    }
    // 其他：使用支出日期
    return [toDateStr(e.Date || '')];
  };

  // 建立查找表：main → sub → date → amount (in base currency)
  // 對需要分攤的分類，金額平均分配到每一天
  const amountMap = useMemo(() => {
    const map: Record<string, Record<string, Record<string, number>>> = {};
    filteredExpenses.forEach(e => {
      const main = e.Main_Category || '（未分類）';
      const sub = e.Sub_Category || '（未分類）';
      const amt = getEffectiveAmount(e);
      const dates = getDateSpread(e);
      if (!map[main]) map[main] = {};
      if (!map[main][sub]) map[main][sub] = {};
      if (dates.length === 0) {
        // 無日期，放到空字串 key
        map[main][sub][''] = (map[main][sub][''] || 0) + amt;
      } else {
        // 以分為單位分配，最後一天吸收四捨五入餘數，確保每日總和等於原支出。
        allocateInclusiveAmount(amt, dates).forEach((dayAmount, index) => {
          const date = dates[index];
          map[main][sub][date] = (map[main][sub][date] || 0) + dayAmount;
        });
      }
    });
    return map;
  }, [filteredExpenses, selectedSplitter, resolvedAmounts]);

  // 總支出
  const grandTotal = useMemo(() =>
    filteredExpenses.reduce((sum, e) => sum + getEffectiveAmount(e), 0),
    [filteredExpenses, selectedSplitter, resolvedAmounts]
  );

  const getEffectiveBaseAmount = (e: Expense): number => {
    const total = Number(e.Base_Amount || 0);
    if (selectedSplitter === 'ALL') return total;
    if (e.Splitter_IDs && e.Splitter_IDs.length > 0) return total / e.Splitter_IDs.length;
    const splitters = (e.Splitters || '').split(',').map(s => s.trim()).filter(Boolean);
    return splitters.length > 0 ? total / splitters.length : total / (tripMemberObjects.length || 1);
  };

  const grandTotalBase = useMemo(() =>
    filteredExpenses.reduce((sum, e) => sum + getEffectiveBaseAmount(e), 0),
    [filteredExpenses, selectedSplitter, tripMemberObjects]
  );

  // 每個主分類的小計（按日期）
  const mainCategoryDateTotal = useMemo(() => {
    const result: Record<string, Record<string, number>> = {};
    Object.entries(amountMap).forEach(([main, subMap]) => {
      result[main] = {};
      Object.values(subMap).forEach(dateMap => {
        Object.entries(dateMap).forEach(([date, amt]) => {
          result[main][date] = (result[main][date] || 0) + amt;
        });
      });
    });
    return result;
  }, [amountMap]);

  // 每個主分類的總計
  const mainCategoryTotal = useMemo(() => {
    const result: Record<string, number> = {};
    Object.entries(mainCategoryDateTotal).forEach(([main, dateMap]) => {
      result[main] = Object.values(dateMap).reduce((s, v) => s + v, 0);
    });
    return result;
  }, [mainCategoryDateTotal]);

  // 每個子分類的總計
  const subCategoryTotal = useMemo(() => {
    const result: Record<string, Record<string, number>> = {};
    Object.entries(amountMap).forEach(([main, subMap]) => {
      result[main] = {};
      Object.entries(subMap).forEach(([sub, dateMap]) => {
        result[main][sub] = Object.values(dateMap).reduce((s, v) => s + v, 0);
      });
    });
    return result;
  }, [amountMap]);

    // 每天的總計（使用 amountMap 確保分攤後的金額）

  const dateTotals = useMemo(() => {
    const result: Record<string, number> = {};
    Object.values(amountMap).forEach(subMap => {
      Object.values(subMap).forEach(dateMap => {
        Object.entries(dateMap).forEach(([date, amt]) => {
          if (date) result[date] = (result[date] || 0) + amt;
        });
      });
    });
    return result;
  }, [amountMap]);

  // 格式化顯示金額
  const fmtAmt = (displayAmt: number, showCurrency = false): string => {
    if (displayAmt === 0) return '';
    const formatted = formatCurrencyAmount(displayAmt, effectiveDisplayCurrency);
    return showCurrency ? formatted : formatted.replace(`${effectiveDisplayCurrency} `, '');
  };

  if (loading) return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  if (expenses.length === 0) return (
    <EmptyState icon={<DollarSign size={32} />} title="尚無支出記錄" description="請先在「支出列表」新增支出" />
  );

  const grandTotalDisplay = grandTotal;
  const noResolvedAmounts = missingRateExpenses.length > 0 && resolvedAmounts.size === 0;
  const grandTotalLabel = noResolvedAmounts ? '—' : formatCurrencyAmount(grandTotalDisplay, effectiveDisplayCurrency);
  const hasInclusiveDateExpenses = filteredExpenses.some(exp =>
    (exp.Rental_Pickup_Date && exp.Rental_Return_Date) ||
    (exp.Insurance_Start_Date && exp.Insurance_End_Date)
  );

  return (
    <div className="p-4">
      {/* 篩選列 */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <span className="text-sm font-medium text-slate-600 whitespace-nowrap">分攤成員：</span>
        <select
          value={selectedSplitter}
          onChange={e => setSelectedSplitter(e.target.value)}
          className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="ALL">全部</option>
          {tripMemberObjects.map(m => (
            <option key={m.Member_ID} value={m.Member_Name}>{m.Member_Name}</option>
          ))}
        </select>

        {/* 貨幣切換器 */}
        <div className="flex items-center gap-2 ml-auto">
          <span className="text-xs text-slate-500 whitespace-nowrap">顯示貨幣：</span>
          <select
            value={displayCurrency}
            onChange={e => handleCurrencyChange(e.target.value)}
            className="text-sm border border-[#d8ceb9] rounded-lg px-2 py-1.5 bg-[#faf8f2] text-[#111111] font-semibold focus:outline-none focus:ring-2 focus:ring-[#111111]"
          >
            {SUPPORTED_CURRENCIES.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          {rateLoading && <RefreshCw size={13} className="animate-spin text-[#9a7100]" />}
          {displayCurrency !== trip.Base_Currency && !rateLoading && missingRateExpenses.length === 0 && (
            <span className="text-xs text-slate-400">按每筆支出日期匯率</span>
          )}
        </div>
      </div>

      {rateError && (
        <p role="status" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
          {rateError} 你仍可切換貨幣；取得匯率後會自動更新。
        </p>
      )}

      {/* 總計 */}
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm text-slate-500">
          總計：              <span className="font-semibold text-slate-900">
            {grandTotalLabel}
          </span>
        </span>
        {displayCurrency !== trip.Base_Currency && (
          <span className="text-xs text-slate-400">
            ({formatCurrencyAmount(grandTotalBase, normalizeCurrency(trip.Base_Currency, 'HKD'))})
          </span>
        )}
      </div>

      {/* 類別佔比視覺化長條圖 */}
      {grandTotal > 0 && !noResolvedAmounts && (
        <div className="mb-4 rounded-xl border border-[#e3ddcf] bg-[#faf8f2] p-3.5 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#9b907c]">各分類花費佔比</p>
          <div className="space-y-1.5">
            {categoryStructure
              .map(({ main }) => ({ main, total: mainCategoryTotal[main] || 0 }))
              .filter(c => c.total > 0)
              .sort((a, b) => b.total - a.total)
              .map(({ main, total }) => {
                const pct = Math.round((total / grandTotal) * 100);
                return (
                  <div key={main} className="flex items-center gap-2.5 text-xs">
                    <span className="w-16 shrink-0 truncate font-semibold text-[#111111]">{main}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e3ddcf]">
                      <div className="h-full rounded-full bg-[#111111] transition-all duration-500" style={{ width: `${Math.max(pct, 2)}%` }} />
                    </div>
                    <span className="w-9 shrink-0 text-right font-mono font-bold text-[#8a6500]">{pct}%</span>
                    <span className="hidden sm:inline w-24 shrink-0 text-right font-mono text-slate-600">{fmtAmt(total, true)}</span>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {hasInclusiveDateExpenses && (
        <p className="mb-4 rounded-lg bg-[#fff8df] px-3 py-2 text-xs leading-5 text-[#8a6500]">
          租賃汽車及保險按開始至結束日期首尾兩日計算；每日分析金額以分為單位分配，四捨五入餘數放在最後一天。此分配只影響分析，不改變分帳結算總額。
        </p>
      )}

      {/* Mobile: card view for small screens */}
      <div className="sm:hidden space-y-3">
        {categoryStructure.map(({ main, subs }) => {
          const mainTotal = mainCategoryTotal[main] || 0;
          const mainPct = grandTotal > 0 ? (mainTotal / grandTotal * 100) : 0;
          if (mainTotal === 0) return null;
          return (
            <div key={main} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-blue-50 px-4 py-2.5 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-800">{main}</span>
                <div className="text-right">
                  <span className="text-sm font-bold text-slate-900">{fmtAmt(mainTotal, true)}</span>
                  <span className="text-xs text-slate-500 ml-2">{mainPct.toFixed(1)}%</span>
                </div>
              </div>
              <div className="divide-y divide-slate-100">
                {subs.map(sub => {
                  const subTotal = subCategoryTotal[main]?.[sub] || 0;
                  if (subTotal === 0) return null;
                  const subPct = grandTotal > 0 ? (subTotal / grandTotal * 100) : 0;
                  return (
                    <div key={sub} className="px-4 py-2 flex items-center justify-between">
                      <span className="text-xs text-slate-600">{sub}</span>
                      <div className="text-right">
                        <span className="text-xs font-medium text-slate-800">{fmtAmt(subTotal, true)}</span>
                        <span className="text-xs text-slate-400 ml-1.5">{subPct.toFixed(1)}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop: table view (hidden on mobile) */}
      <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200">
        <table className="text-xs border-collapse min-w-full">
          <thead>
            <tr className="bg-blue-600 text-white">
              <th className="sticky left-0 z-10 bg-blue-600 text-left px-3 py-2 font-semibold whitespace-nowrap min-w-[120px] border-r border-blue-500">
                分類
              </th>
              {tripDates.map(date => (
                <th key={date} className="px-2 py-2 text-center font-medium whitespace-nowrap min-w-[80px] border-r border-blue-500">
                  {formatShortDate(date)}
                </th>
              ))}
              <th className="px-3 py-2 text-right font-semibold whitespace-nowrap min-w-[100px] border-r border-blue-500">總計</th>
              <th className="px-3 py-2 text-right font-semibold whitespace-nowrap min-w-[60px]">佔比</th>
            </tr>
          </thead>
          <tbody>
            {categoryStructure.map(({ main, subs }, catIdx) => {
              const mainTotal = mainCategoryTotal[main] || 0;
              const mainPct = grandTotal > 0 ? (mainTotal / grandTotal * 100) : 0;
              const hasData = mainTotal > 0;

              return (
                <React.Fragment key={main}>
                  {/* 主分類標題行 */}
                  <tr className={`${catIdx % 2 === 0 ? 'bg-blue-50' : 'bg-slate-50'} font-semibold`}>
                    <td className={`sticky left-0 z-10 ${catIdx % 2 === 0 ? 'bg-blue-50' : 'bg-slate-50'} px-3 py-2 text-slate-800 border-r border-slate-200 whitespace-nowrap`}>
                      {main}
                    </td>
                    {tripDates.map(date => {
                      const amt = mainCategoryDateTotal[main]?.[date] || 0;
                      return (
                        <td key={date} className="px-2 py-2 text-right text-slate-700 border-r border-slate-200 whitespace-nowrap">
                          {fmtAmt(amt)}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right text-slate-900 font-bold border-r border-slate-200 whitespace-nowrap">
                      {hasData ? fmtAmt(mainTotal, true) : ''}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-600 whitespace-nowrap">
                      {hasData ? `${mainPct.toFixed(2)}%` : '0.00%'}
                    </td>
                  </tr>

                  {/* 子分類行 */}
                  {subs.map(sub => {
                    const subTotal = subCategoryTotal[main]?.[sub] || 0;
                    const subPct = grandTotal > 0 ? (subTotal / grandTotal * 100) : 0;
                    return (
                      <tr key={`${main}-${sub}`} className="bg-white hover:bg-slate-50 transition-colors border-b border-slate-100">
                        <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-slate-600 border-r border-slate-200 whitespace-nowrap pl-6">
                          {sub}
                        </td>
                        {tripDates.map(date => {
                          const amt = amountMap[main]?.[sub]?.[date] || 0;
                          return (
                            <td key={date} className="px-2 py-1.5 text-right text-slate-700 border-r border-slate-100 whitespace-nowrap">
                              {fmtAmt(amt)}
                            </td>
                          );
                        })}
                        <td className="px-3 py-1.5 text-right text-slate-800 font-medium border-r border-slate-100 whitespace-nowrap">
                          {subTotal > 0 ? fmtAmt(subTotal, true) : ''}
                        </td>
                        <td className="px-3 py-1.5 text-right text-slate-500 whitespace-nowrap">
                          {subTotal > 0 ? `${subPct.toFixed(2)}%` : '0.00%'}
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}

            {/* 每日總計行 */}
            <tr className="bg-blue-600 text-white font-bold border-t-2 border-blue-500">
              <td className="sticky left-0 z-10 bg-blue-600 px-3 py-2 border-r border-blue-500 whitespace-nowrap">
                每日總計
              </td>
              {tripDates.map(date => {
                const amt = dateTotals[date] || 0;
                return (
                  <td key={date} className="px-2 py-2 text-right border-r border-blue-500 whitespace-nowrap">
                    {fmtAmt(amt)}
                  </td>
                );
              })}
              <td className="px-3 py-2 text-right border-r border-blue-500 whitespace-nowrap">
                {grandTotalLabel}
              </td>
              <td className="px-3 py-2 text-right whitespace-nowrap">100%</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
