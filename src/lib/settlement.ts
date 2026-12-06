import type { Expense, Settlement } from '../types/trip';

/**
 * Client-side trip expense settlement calculation with greedy minimum-transfer optimization.
 */
export function calcSettlement(
  expenses: Expense[],
  members: string[],
  memberIdToName?: Record<string, string>,
  amountOverrides?: Map<string, number>,
  displayCurrency?: string,
  missingRateExpenses: Settlement['missingRateExpenses'] = [],
): Settlement {
  const amountFor = (expense: Expense) => amountOverrides?.get(expense.Expense_ID) ?? Number(expense.Base_Amount || 0);
  const totalBase = expenses.reduce((s, e) => s + amountFor(e), 0);
  const categoryStats: Record<string, number> = {};
  const memberPaid: Record<string, number> = {};
  const memberOwed: Record<string, number> = {};

  members.forEach(m => { memberPaid[m] = 0; memberOwed[m] = 0; });

  // rawDebts[debtor][creditor] = amount debtor owes creditor
  const rawDebts: Record<string, Record<string, number>> = {};
  const initRaw = (a: string, b: string) => {
    if (!rawDebts[a]) rawDebts[a] = {};
    if (!rawDebts[a][b]) rawDebts[a][b] = 0;
  };

  const resolveName = (id: string): string => {
    if (memberIdToName && memberIdToName[id]) return memberIdToName[id];
    return id;
  };

  expenses.forEach(e => {
    const cat = e.Main_Category || '其他';
    categoryStats[cat] = (categoryStats[cat] || 0) + amountFor(e);

    const payer = e.Payer_ID ? resolveName(e.Payer_ID) : e.Payer;
    const amt = amountFor(e);
    if (payer) memberPaid[payer] = (memberPaid[payer] || 0) + amt;

    let splitterList: string[];
    if (e.Splitter_IDs && e.Splitter_IDs.length > 0) {
      splitterList = e.Splitter_IDs.map(id => resolveName(id));
    } else if (e.Splitters) {
      splitterList = e.Splitters.split(',').map(s => s.trim()).filter(Boolean);
    } else {
      splitterList = members;
    }
    const share = splitterList.length > 0 ? amt / splitterList.length : 0;
    splitterList.forEach(m => {
      memberOwed[m] = (memberOwed[m] || 0) + share;
      if (payer && m !== payer) {
        initRaw(m, payer);
        rawDebts[m][payer] += share;
      }
    });
  });

  const memberBalances: Record<string, number> = {};
  const allMembers = new Set([...Object.keys(memberPaid), ...Object.keys(memberOwed)]);
  allMembers.forEach(m => {
    memberBalances[m] = (memberPaid[m] || 0) - (memberOwed[m] || 0);
  });

  const settlements: Array<{ from: string; to: string; amount: number }> = [];
  const bal = { ...memberBalances };
  const debtors = Object.entries(bal).filter(([, v]) => v < -0.01).sort((a, b) => a[1] - b[1]);
  const creditors = Object.entries(bal).filter(([, v]) => v > 0.01).sort((a, b) => b[1] - a[1]);

  let di = 0, ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const [debtor, dAmt] = debtors[di];
    const [creditor, cAmt] = creditors[ci];
    const transfer = Math.min(-dAmt, cAmt);
    if (transfer > 0.01) {
      settlements.push({ from: debtor, to: creditor, amount: Math.round(transfer * 100) / 100 });
    }
    debtors[di][1] += transfer;
    creditors[ci][1] -= transfer;
    if (Math.abs(debtors[di][1]) < 0.01) di++;
    if (Math.abs(creditors[ci][1]) < 0.01) ci++;
  }

  return { displayCurrency, missingRateExpenses, totalBase, categoryStats, memberBalances, memberPaid, memberOwed, settlements, rawDebts };
}
