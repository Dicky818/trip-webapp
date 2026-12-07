/*
 * Design system: "Tabitime-inspired Trip Portal" — a compact Trip Pass
 * gives one next action before calm, editorial reference sections.
 */
import { useEffect, useMemo, useState } from 'react';
import { Plane, Hotel, Ticket, MapPin, Users, Pencil, Check, X, Copy, Plus, Share2 } from 'lucide-react';
import { api, Trip, Expense, TripMember, ItineraryItem } from '../../api/supabaseApi';
import { EmptyState, Spinner, Badge, Button } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import TripHealthCard from '../../components/TripHealthCard';
import DeparturePackageCard from '../../components/DeparturePackageCard';
import { dateOnly as formatDateOnly, formatTimeHHMM as formatTime } from '../../lib/date';

// Flight category keywords
const FLIGHT_KEYWORDS = ['機票', '航班', '飛機', 'flight'];
const ACCOMMODATION_KEYWORDS = ['住宿', '酒店', '旅館', '民宿', '飯店', 'hotel', 'accommodation', 'airbnb'];

function isFlightExpense(exp: Expense): boolean {
  const cat = (exp.Main_Category + ' ' + exp.Sub_Category).toLowerCase();
  return FLIGHT_KEYWORDS.some(k => cat.includes(k.toLowerCase()));
}

function isAccommodationExpense(exp: Expense): boolean {
  const cat = (exp.Main_Category + ' ' + exp.Sub_Category).toLowerCase();
  return ACCOMMODATION_KEYWORDS.some(k => cat.includes(k.toLowerCase()));
}


interface Props {
  trip: Trip;
  defaultExpandDeparture?: boolean;
  onNavigate: (
    target: 'info' | 'itinerary' | 'expenses' | 'packing',
    focusToday?: boolean,
    openLens?: boolean,
    focusItemIds?: string[],
    quickAdd?: 'flight' | 'accommodation' | 'booking',
  ) => void;
  onExportPdf: () => Promise<boolean>;
  onTripUpdated?: () => Promise<void>;
}

export default function InfoTab({ trip, defaultExpandDeparture = false, onNavigate, onExportPdf, onTripUpdated }: Props) {
  const { showToast } = useApp();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [itinerary, setItinerary] = useState<ItineraryItem[]>([]);
  const [tripMembers, setTripMembers] = useState<TripMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [travelerNames, setTravelerNames] = useState<string[]>([]);
  const [newTravelerName, setNewTravelerName] = useState('');
  const [editingTraveler, setEditingTraveler] = useState<string | null>(null);
  const [editingTravelerName, setEditingTravelerName] = useState('');
  const [savingTravelers, setSavingTravelers] = useState(false);
  const [shareCreds, setShareCreds] = useState<{ shareCode: string; sharePassword: string } | null>(null);
  const [generatingShare, setGeneratingShare] = useState(false);
  const isOwner = trip.Is_Owner !== false;
  const savedTravelerKey = (trip.Traveler_Names || []).join('|');
  const uniqueTravelerNames = (names: string[]) => {
    const seen = new Set<string>();
    return names.map(name => name.trim()).filter(Boolean).filter(name => {
      const key = name.toLocaleLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [exp, members, iti] = await Promise.all([
        api.getExpenses(trip.Trip_ID),
        api.getTripMembers(trip.Trip_ID),
        api.getItinerary(trip.Trip_ID),
      ]);
      setExpenses((exp as any).data || []);
      setTripMembers((members as any).data || []);
      setItinerary((iti as any).data || []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const handleGenerateShare = async () => {
    setGeneratingShare(true);
    try {
      const res = await api.generateShareCode(trip.Trip_ID);
      if (res.success && res.data) {
        setShareCreds(res.data);
        showToast('已產生新的分享碼與密碼');
      } else {
        showToast((!res.success && res.error) || '產生分享碼失敗', 'error');
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '產生分享碼失敗', 'error');
    } finally {
      setGeneratingShare(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`已複製${label}`);
    } catch {
      showToast('複製失敗，請手動選取', 'error');
    }
  };

  useEffect(() => { fetchAll(); }, [trip.Trip_ID]);

  useEffect(() => {
    const saved = (trip.Traveler_Names || []).map(name => name.trim()).filter(Boolean);
    const creator = trip.Owner_Display_Name?.trim() || saved[0] || '創建者';
    const names = uniqueTravelerNames([creator, ...saved]);
    setTravelerNames(names);
  }, [trip.Trip_ID, trip.Owner_Display_Name, savedTravelerKey]);

  const creatorName = trip.Owner_Display_Name?.trim() || travelerNames[0] || '創建者';
  const normalizedTravelerNames = useMemo(
    () => uniqueTravelerNames([creatorName, ...travelerNames]),
    [creatorName, travelerNames],
  );
  const persistTravelerNames = async (nextNames: string[], oldName?: string, replacementName?: string) => {
    const names = uniqueTravelerNames(nextNames);
    setSavingTravelers(true);
    try {
      const result = await api.updateTrip(trip.Trip_ID, { Traveler_Names: names });
      if (!result.success) throw new Error(result.error);
      if (oldName && replacementName && oldName !== replacementName) {
        const referenced = expenses.filter(expense => {
          const oldKey = oldName.toLocaleLowerCase();
          const memberIds = tripMembers.filter(member => member.Member_Name.trim().toLocaleLowerCase() === oldKey).map(member => member.Member_ID);
          const payerMatches = expense.Payer.trim().toLocaleLowerCase() === oldKey;
          const splitterMatches = (expense.Splitters || '').split(',').map(item => item.trim()).some(item => item.toLocaleLowerCase() === oldKey);
          return payerMatches || splitterMatches || memberIds.includes(expense.Payer_ID || '') || (expense.Splitter_IDs || []).some(id => memberIds.includes(id));
        });
        for (const expense of referenced) {
          const oldKey = oldName.toLocaleLowerCase();
          const memberIds = tripMembers.filter(member => member.Member_Name.trim().toLocaleLowerCase() === oldKey).map(member => member.Member_ID);
          const payerNameMatches = expense.Payer.trim().toLocaleLowerCase() === oldKey;
          const payerIdMatches = memberIds.includes(expense.Payer_ID || '');
          const splitterNameMatches = (expense.Splitters || '').split(',').map(item => item.trim()).some(item => item.toLocaleLowerCase() === oldKey);
          const splitterIdMatches = (expense.Splitter_IDs || []).some(id => memberIds.includes(id));
          const nextSplitters = (expense.Splitters || '').split(',').map(item => item.trim()).filter(Boolean).map(item => item.toLocaleLowerCase() === oldKey ? replacementName : item);
          if (splitterIdMatches && !nextSplitters.some(item => item.toLocaleLowerCase() === replacementName.toLocaleLowerCase())) nextSplitters.push(replacementName);
          const expenseResult = await api.updateExpense(expense.Expense_ID, {
            Payer: payerNameMatches || payerIdMatches ? replacementName : expense.Payer,
            Payer_ID: payerNameMatches || payerIdMatches ? null : expense.Payer_ID,
            Splitters: nextSplitters.join(', '),
            Splitter_IDs: splitterNameMatches || splitterIdMatches ? [] : expense.Splitter_IDs,
          });
          if (!expenseResult.success) throw new Error(expenseResult.error);
        }
      }
      setTravelerNames(names);
      await fetchAll();
      await onTripUpdated?.();
      showToast('同行者清單已更新');
      return true;
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '同行者清單更新失敗', 'error');
      return false;
    } finally {
      setSavingTravelers(false);
    }
  };

  const addTraveler = async () => {
    const name = newTravelerName.trim();
    if (!name) {
      showToast('請輸入同行者姓名或名稱', 'error');
      return;
    }
    if (normalizedTravelerNames.some(existing => existing.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      showToast('不能新增同名同行者', 'error');
      return;
    }
    const saved = await persistTravelerNames([...normalizedTravelerNames, name]);
    if (saved) setNewTravelerName('');
  };

  const beginRenameTraveler = (name: string) => {
    setEditingTraveler(name);
    setEditingTravelerName(name);
  };

  const commitRenameTraveler = async () => {
    if (!editingTraveler) return;
    const nextName = editingTravelerName.trim();
    if (!nextName) {
      showToast('同行者姓名不能留空', 'error');
      return;
    }
    if (normalizedTravelerNames.some(existing => existing !== editingTraveler && existing.toLocaleLowerCase() === nextName.toLocaleLowerCase())) {
      showToast('不能修改為已存在的同名同行者', 'error');
      return;
    }
    const nextNames = normalizedTravelerNames.map(name => name === editingTraveler ? nextName : name);
    const saved = await persistTravelerNames(nextNames, editingTraveler, nextName);
    if (saved) {
      setEditingTraveler(null);
      setEditingTravelerName('');
    }
  };

  const removeTraveler = async (name: string) => {
    if (name === creatorName) {
      showToast('創建者必須保留在同行者清單中', 'info');
      return;
    }
    const key = name.toLocaleLowerCase();
    const memberIds = tripMembers.filter(member => member.Member_Name.trim().toLocaleLowerCase() === key).map(member => member.Member_ID);
    const referenced = expenses.some(expense =>
      expense.Payer.trim().toLocaleLowerCase() === key ||
      (expense.Splitters || '').split(',').map(item => item.trim().toLocaleLowerCase()).includes(key) ||
      memberIds.includes(expense.Payer_ID || '') ||
      (expense.Splitter_IDs || []).some(id => memberIds.includes(id)),
    );
    if (referenced) {
      showToast('此同行者仍被支出使用，請先修改相關付款人或分帳成員後再刪除', 'error');
      return;
    }
    await persistTravelerNames(normalizedTravelerNames.filter(item => item !== name));
  };

  // Filter expenses by category
  const flightExpenses = expenses.filter(isFlightExpense);
  const accommodationExpenses = expenses.filter(isAccommodationExpense);
  const bookingExpenses = expenses.filter(exp => exp.Is_Booking === true);

  if (loading) return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;

  // Trip overview stats
  const totalExpenses = expenses.reduce((sum, e) => sum + (Number(e.Base_Amount) || 0), 0);
  return (
    <div className="p-4 sm:p-6 space-y-6">
      <TripHealthCard trip={trip} itinerary={itinerary} expenses={expenses} onNavigate={onNavigate} />
      <DeparturePackageCard trip={trip} defaultExpanded={defaultExpandDeparture} onNavigate={onNavigate} onExportPdf={onExportPdf} />

      <section className="grid grid-cols-3 divide-x divide-[#ece7da] overflow-hidden rounded-2xl border border-[#e3ddcf] bg-white shadow-[0_12px_28px_rgba(17,17,17,0.06)]">
        <div className="px-4 py-3"><p className="text-lg font-bold text-slate-950">{normalizedTravelerNames.length}</p><p className="text-xs text-slate-500">👥 旅伴</p></div>
        <div className="px-4 py-3"><p className="text-lg font-bold text-slate-950">{bookingExpenses.length}</p><p className="text-xs text-slate-500">🎟️ 預訂</p></div>
        <button type="button" onClick={() => onNavigate('expenses')} className="px-4 py-3 text-left transition-colors hover:bg-[#fff8df] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#111111]"><p className="text-lg font-bold text-slate-950">{trip.Base_Currency} {totalExpenses.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p><p className="text-xs text-[#9a7100]">💳 總支出</p></button>
      </section>

      {/* ── 行程成員（第一個區塊） ── */}
      <section>
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Users size={18} className="text-[#9a7100]" />
            <h3 className="font-bold text-slate-950">一起出發的人</h3>
            <span className="text-xs text-slate-400">({normalizedTravelerNames.length})</span>
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={() => void handleGenerateShare()}
              disabled={generatingShare}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e3ddcf] bg-[#faf8f2] px-3 py-1.5 text-xs font-bold text-[#111111] transition-colors hover:bg-[#f5f2e8] disabled:opacity-50"
            >
              <Share2 size={13} className="text-[#9a7100]" />
              {generatingShare ? '產生中…' : '邀請協作者（產生分享碼）'}
            </button>
          )}
        </div>
        {shareCreds && (
          <div className="mb-3 rounded-xl border border-[#f3cf59] bg-[#fff8df] p-3.5 text-xs text-[#4d3900]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-bold text-[#111111]">行程協作分享憑證（密碼僅顯示一次）</p>
                <p>分享碼：<span className="font-mono font-bold text-[#111111]">{shareCreds.shareCode}</span> · 密碼：<span className="font-mono font-bold text-[#111111]">{shareCreds.sharePassword}</span></p>
              </div>
              <button
                type="button"
                onClick={() => void copyText(`行程「${trip.Trip_Name}」協作加入資訊\n分享碼：${shareCreds.shareCode}\n密碼：${shareCreds.sharePassword}`, '分享碼與密碼')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#111111] px-2.5 py-1.5 font-bold text-[#ffc91a] hover:bg-[#252525]"
              >
                <Copy size={12} /> 複製給旅伴
              </button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {normalizedTravelerNames.map((name, index) => (
            <div key={`${name}-${index}`} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
              <div className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${index === 0 ? 'bg-[#111111]' : 'bg-[#9a7100]'}`}>
                {name.charAt(0).toUpperCase()}
              </div>
              {editingTraveler === name ? (
                <div className="flex items-center gap-1">
                  <input value={editingTravelerName} onChange={event => setEditingTravelerName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void commitRenameTraveler(); } if (event.key === 'Escape') setEditingTraveler(null); }} className="h-8 w-32 rounded-lg border border-slate-200 px-2 text-sm" aria-label={`修改${name}`} autoFocus />
                  <button type="button" onClick={() => void commitRenameTraveler()} disabled={savingTravelers} className="rounded-md p-1 text-emerald-600 hover:bg-emerald-50" aria-label="確認修改"><Check size={15} /></button>
                  <button type="button" onClick={() => setEditingTraveler(null)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100" aria-label="取消修改"><X size={15} /></button>
                </div>
              ) : (
                <span className="text-sm font-medium text-slate-700">{name}</span>
              )}
              {index === 0 && <span className="rounded-full bg-[#fff3c4] px-1.5 py-0.5 text-xs text-[#8a6500]">創建者</span>}
              {isOwner && index > 0 && editingTraveler !== name && (
                <>
                  <button type="button" onClick={() => beginRenameTraveler(name)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label={`修改${name}`}><Pencil size={14} /></button>
                  <button type="button" onClick={() => void removeTraveler(name)} disabled={savingTravelers} className="rounded-md px-1 text-slate-400 hover:bg-red-50 hover:text-red-500 disabled:opacity-50" aria-label={`移除${name}`}>×</button>
                </>
              )}
            </div>
          ))}
        </div>
        {isOwner ? (
          <div className="mt-3 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={newTravelerName}
                onChange={event => setNewTravelerName(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void addTraveler(); } }}
                placeholder="輸入同行者姓名／名稱"
                className="min-h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-[#111111] focus:ring-2 focus:ring-[#ffc91a]"
                aria-label="同行者姓名或名稱"
                disabled={savingTravelers}
              />
              <button type="button" onClick={() => void addTraveler()} disabled={savingTravelers} className="min-h-10 rounded-xl border border-[#111111] bg-[#111111] px-4 text-sm font-bold text-[#ffc91a] hover:bg-[#252525] disabled:cursor-not-allowed disabled:opacity-50">加入</button>
            </div>
            <p className="text-xs text-slate-400">新增後會立即同步至付款人、分帳成員及分賬結算。</p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-400">同行者清單由行程創建者管理；協作者只能查看。</p>
        )}
      </section>

      {/* ── 航班資訊（從支出讀取） ── */}
      <section id="departure-package-flights">
        <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Plane size={18} className="text-[#9a7100]" />
            <h3 className="font-semibold text-slate-900">航班資訊</h3>
            <span className="text-xs text-slate-400">({flightExpenses.length})</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('expenses', false, false, undefined, 'flight')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#8a6500] hover:text-[#111111]"
          >
            <Plus size={13} /> 新增機票
          </button>
        </div>
        {flightExpenses.length === 0 ? (
          <EmptyState
            icon={<Plane size={32} />}
            title="尚無航班記錄"
            description="在「支出」新增「機票」分類並填寫航段，航班資訊會自動同步顯示於此"
            action={
              <Button size="sm" onClick={() => onNavigate('expenses', false, false, undefined, 'flight')}>
                <Plus size={14} /> 前往新增機票
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {flightExpenses.map(exp => {
              const statusColor = exp.Flight_Status === 'cancelled' ? 'red'
                : exp.Flight_Status === 'pending' ? 'yellow' : 'slate';
              const statusLabel = exp.Flight_Status === 'confirmed' ? '已確認'
                : exp.Flight_Status === 'pending' ? '待確認'
                : exp.Flight_Status === 'cancelled' ? '已取消' : '';
              return (
                <div key={exp.Expense_ID} className="rounded-xl border border-[#ece7da] bg-[#f5f2e8] p-4 transition-colors hover:border-[#ffc91a]">
                  {/* Header row: Airline + Flight No + Status */}
                  <div className="flex items-center gap-2 flex-wrap mb-3">
                    {exp.Airline && (
                      <span className="text-sm font-semibold text-slate-700">{exp.Airline}</span>
                    )}
                    <span className="text-base font-bold tracking-wide text-[#8a6500]">
                      {exp.Flight_No || '—'}
                    </span>
                    {statusLabel && <Badge color={statusColor}>{statusLabel}</Badge>}
                    {exp.Note && <span className="text-xs text-slate-400 italic ml-auto">— {exp.Note}</span>}
                  </div>

                  {/* Mobile card layout for flight segments (avoids horizontal scroll) */}
                  <div className="space-y-2 sm:hidden">
                    {(exp.Flight_Segments || []).map((segment, segmentIndex) => (
                      <div key={`${exp.Expense_ID}-mseg-${segmentIndex}`} className="rounded-lg border border-[#e5dfd1] bg-white p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#111111]">{segment.direction || (segmentIndex === 0 ? '去程' : '轉機')} · {segment.route || '—'}</span>
                          <span className="font-mono font-bold text-[#8a6500]">{segment.flightNo || '—'}</span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-slate-600">
                          <span>{segment.date ? formatDateOnly(segment.date) : '—'}{segment.arrivalDate && segment.arrivalDate !== segment.date ? ` → ${formatDateOnly(segment.arrivalDate)}` : ''}</span>
                          <span className="font-mono">{segment.departureTime ? formatTime(segment.departureTime) : '—'} → {segment.arrivalTime ? formatTime(segment.arrivalTime) : '—'}</span>
                        </div>
                        {segment.duration && <p className="mt-1 text-[11px] text-slate-400">飛行時間：{segment.duration}</p>}
                      </div>
                    ))}
                  </div>

                  {/* Desktop flight segments table */}
                  <div className="hidden sm:block overflow-x-auto rounded-lg border border-[#e5dfd1] bg-white/70">
                    <table className="min-w-[640px] w-full text-left text-sm">
                      <thead className="border-b border-[#e5dfd1] bg-[#fbfaf5] text-xs uppercase tracking-wide text-slate-400">
                        <tr><th className="px-3 py-2">方向</th><th className="px-3 py-2">航線</th><th className="px-3 py-2">日期</th><th className="px-3 py-2">時間</th><th className="px-3 py-2">飛行小時</th><th className="px-3 py-2">航班編號</th></tr>
                      </thead>
                      <tbody className="divide-y divide-[#eee9de]">
                        {(exp.Flight_Segments || []).map((segment, segmentIndex) => (
                          <tr key={`${exp.Expense_ID}-segment-${segmentIndex}`} className="text-slate-800">
                            <td className="px-3 py-2 font-semibold">{segment.direction || (segmentIndex === 0 ? '去程' : '轉機')}</td>
                            <td className="px-3 py-2 font-semibold">{segment.route || '—'}</td>
                            <td className="px-3 py-2 text-xs text-slate-600">{segment.date ? formatDateOnly(segment.date) : '—'}{segment.arrivalDate && segment.arrivalDate !== segment.date ? ` → ${formatDateOnly(segment.arrivalDate)}` : ''}</td>
                            <td className="px-3 py-2 font-mono text-xs">{segment.departureTime ? formatTime(segment.departureTime) : '—'} <span className="text-slate-400">→</span> {segment.arrivalTime ? formatTime(segment.arrivalTime) : '—'}</td>
                            <td className="px-3 py-2 font-semibold">{segment.duration || '—'}</td>
                            <td className="px-3 py-2 font-bold tracking-wide text-[#8a6500]">{segment.flightNo || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Footer: Amount + payer */}
                  <div className="flex items-center gap-2 text-xs text-slate-500 pt-2 mt-2 border-t border-[#e5dfd1]/70 flex-wrap">
                    <span className="font-semibold text-slate-700">
                      {exp.Currency} {Number(exp.Original_Amount).toLocaleString()}
                    </span>
                    {exp.Currency !== trip.Base_Currency && (
                      <span>= {trip.Base_Currency} {Number(exp.Base_Amount).toLocaleString()}</span>
                    )}
                    <span className="text-slate-300">·</span>
                    <span>付款：{exp.Payer}</span>
                    {exp.Splitters && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span>分帳：{exp.Splitters}</span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── 住宿資訊（從支出讀取） ── */}
      <section id="departure-package-accommodations">
        <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Hotel size={18} className="text-[#9a7100]" />
            <h3 className="font-semibold text-slate-900">住宿資訊</h3>
            <span className="text-xs text-slate-400">({accommodationExpenses.length})</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('expenses', false, false, undefined, 'accommodation')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#8a6500] hover:text-[#111111]"
          >
            <Plus size={13} /> 新增住宿
          </button>
        </div>
        {accommodationExpenses.length === 0 ? (
          <EmptyState
            icon={<Hotel size={32} />}
            title="尚無住宿記錄"
            description="在「支出」新增「住宿」分類並填寫飯店與入住日期，會自動彙整於此"
            action={
              <Button size="sm" onClick={() => onNavigate('expenses', false, false, undefined, 'accommodation')}>
                <Plus size={14} /> 前往新增住宿
              </Button>
            }
          />
        ) : (
          <div className="space-y-2">
            {accommodationExpenses.map(exp => (
              <div key={exp.Expense_ID} className="rounded-xl border border-[#ece7da] bg-[#f5f2e8] p-4 transition-colors hover:border-[#ffc91a]">
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-slate-900 mb-1">
                    {exp.Accommodation_Name || exp.Sub_Category || exp.Note || '（未填住宿名稱）'}
                    {exp.Note && (exp.Accommodation_Name || exp.Sub_Category) && (
                      <span className="font-normal text-slate-500 ml-1">— {exp.Note}</span>
                    )}
                  </p>
                  {exp.Accommodation_Address && (
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                      <p className="text-sm text-slate-500 flex items-center gap-1">
                        <MapPin size={12} className="flex-shrink-0" />{exp.Accommodation_Address}
                      </p>
                      <button
                        type="button"
                        onClick={() => void copyText(exp.Accommodation_Address!, '住宿地址')}
                        className="inline-flex items-center gap-1 rounded-md border border-[#d8ceb9] bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:border-[#111111] hover:text-[#111111]"
                      >
                        <Copy size={11} /> 複製地址
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    {exp.Check_In_Date && <span>入住：{formatDateOnly(exp.Check_In_Date)}</span>}
                    {exp.Check_Out_Date && <span>退房：{formatDateOnly(exp.Check_Out_Date)}</span>}
                    <span className="font-medium text-slate-700">
                      {exp.Currency} {Number(exp.Original_Amount).toLocaleString()}
                    </span>
                    {exp.Currency !== trip.Base_Currency && (
                      <span>= {trip.Base_Currency} {Number(exp.Base_Amount).toLocaleString()}</span>
                    )}
                    <span>· 付款：{exp.Payer}</span>
                    {exp.Splitters && (
                      <span>· 分帳：{exp.Splitters}</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── 預訂資訊（從支出中標記為「預訂」的項目） ── */}
      <section>
        <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Ticket size={18} className="text-[#9a7100]" />
            <h3 className="font-semibold text-slate-900">預訂資訊</h3>
            <span className="text-xs text-slate-400">({bookingExpenses.length})</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('expenses', false, false, undefined, 'booking')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#8a6500] hover:text-[#111111]"
          >
            <Plus size={13} /> 新增預訂
          </button>
        </div>
        {bookingExpenses.length === 0 ? (
          <EmptyState
            icon={<Ticket size={32} />}
            title="尚無預訂"
            description="在新增支出時開啟「顯示於預訂資訊」開關，門票、租車或餐廳訂位即可集中顯示"
            action={
              <Button size="sm" variant="outline" onClick={() => onNavigate('expenses', false, false, undefined, 'booking')}>
                <Plus size={14} /> 前往新增預訂
              </Button>
            }
          />
        ) : (
          <div className="space-y-2">
            {bookingExpenses.map(exp => (
              <div key={exp.Expense_ID} className="rounded-xl border border-[#ece7da] bg-[#f5f2e8] p-4 transition-colors hover:border-[#ffc91a]">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-semibold text-slate-900">
                      {exp.Note || exp.Sub_Category || exp.Note || exp.Main_Category}
                    </span>
                    <Badge color="blue">{exp.Main_Category}{exp.Sub_Category ? ` / ${exp.Sub_Category}` : ''}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    {exp.Date && <span>{formatDateOnly(exp.Date)}</span>}
                    <span className="font-medium text-slate-700">
                      {exp.Currency} {Number(exp.Original_Amount).toLocaleString()}
                    </span>
                    {exp.Currency !== trip.Base_Currency && (
                      <span>= {trip.Base_Currency} {Number(exp.Base_Amount).toLocaleString()}</span>
                    )}
                    <span>· 付款：{exp.Payer}</span>
                    {exp.Splitters && <span>· 分帳：{exp.Splitters}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
