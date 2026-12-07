import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
/*
 * Design system: "Numbered trip desk" — the selected-trip landing screen is
 * card-only. A number opens its own detail URL and provides a clear return path.
 */
import { ArrowLeft, Plane, Map, DollarSign, Sparkles, Edit2, Check, X, Package, FileDown, MoreHorizontal } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api, Trip } from '../../api/supabaseApi';
import { Button, DropdownMenu, Spinner, Input, Select } from '../../components/ui';
import { TabContentSkeleton } from '../../components/Skeleton';
import { SUPPORTED_CURRENCIES as CURRENCIES } from '../../lib/currency';
import { formatDateZh as formatDate, parseLocalDate as parseD } from '../../lib/date';

// Lazy-loaded tab components for code splitting
const InfoTab = React.lazy(() => import('./InfoTab'));
const ItineraryTab = React.lazy(() => import('./ItineraryTab'));
const ExpensesTab = React.lazy(() => import('./ExpensesTab'));
const AITab = React.lazy(() => import('./AITab'));
const PackingListTab = React.lazy(() => import('./PackingListTab'));

const TABS = [
  { id: 'info', number: '01', label: '概覽', shortLabel: '概覽', emoji: '🧭', description: '掌握今天與下一站', icon: <Plane size={17} /> },
  { id: 'itinerary', number: '02', label: '規劃路線', shortLabel: '路線', emoji: '📍', description: '安排每天的時間與地點', icon: <Map size={17} /> },
  { id: 'expenses', number: '03', label: '記錄支出', shortLabel: '支出', emoji: '💳', description: '收據、分帳與總覽', icon: <DollarSign size={17} /> },
  { id: 'packing', number: '04', label: '打包清單', shortLabel: '打包', emoji: '🎒', description: '出發前的必需品', icon: <Package size={17} /> },
  { id: 'ai', number: '05', label: '旅程助手', shortLabel: '助手', emoji: '✨', description: '整理需要留意的事', icon: <Sparkles size={17} /> },
];

// Design system: "Trip workspace tool rail" — 5 focused core tools shared 1:1
// across desktop pills, card desk, and mobile bottom dock (zero duplicate views).
const WORKSPACE_TOOLS = [
  { number: '01', eyebrow: 'OVERVIEW', emoji: '🧭', title: '概覽與預訂', shortTitle: '概覽', description: '旅程狀態、出發準備、航班與旅伴', tab: 'info', query: '', tone: 'ink' },
  { number: '02', eyebrow: 'PLAN', emoji: '🗺️', title: '規劃路線', shortTitle: '路線', description: '今日模式、每日站點、地圖與時間表', tab: 'itinerary', query: '', tone: 'paper' },
  { number: '03', eyebrow: 'SPEND', emoji: '💳', title: '記錄支出', shortTitle: '支出', description: '快速記帳、收據掃描與多幣別分帳', tab: 'expenses', query: '', tone: 'paper' },
  { number: '04', eyebrow: 'PACK', emoji: '🎒', title: '打包清單', shortTitle: '打包', description: '情境範本與出發前必要物品準備', tab: 'packing', query: '', tone: 'paper' },
  { number: '05', eyebrow: 'GUIDE', emoji: '✨', title: '旅程助手', shortTitle: '助手', description: '依行程整理行前提醒、天氣與建議', tab: 'ai', query: '', tone: 'yellow' },
] as const;

// Backwards-compatible mapping for legacy /tool/06 (ai) and /tool/07 (departure) links
const LEGACY_TOOL_FALLBACK: Record<string, string> = {
  '06': '05',
  '07': '01',
};

const MOBILE_DOCK_TOOLS = [
  { number: '01', label: '概覽', tab: 'info', icon: Plane },
  { number: '02', label: '路線', tab: 'itinerary', icon: Map },
  { number: '03', label: '支出', tab: 'expenses', icon: DollarSign },
  { number: '04', label: '打包', tab: 'packing', icon: Package },
  { number: '05', label: '助手', tab: 'ai', icon: Sparkles },
] as const;

export default function TripDetailPage() {
  const { tripId, toolNumber } = useParams<{ tripId: string; toolNumber?: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { showToast } = useApp();

  const [trip, setTrip] = useState<Trip | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('info');

  const [exporting, setExporting] = useState(false);

  // 編輯行程名稱
  const [editingName, setEditingName] = useState(false);
  const [editName, setEditName] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editCurrency, setEditCurrency] = useState('HKD');
  const [savingName, setSavingName] = useState(false);

  const fetchTrip = async () => {
    if (!tripId) return;
    setLoading(true);
    try {
      const result = await api.getTripById(tripId);
      if (result.success) setTrip(result.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchTrip(); }, [tripId]);

  const requestedTab = searchParams.get('tab');
  const hasRequestedTab = Boolean(requestedTab && TABS.some(tab => tab.id === requestedTab));

  useEffect(() => {
    if (requestedTab && hasRequestedTab) setActiveTab(requestedTab);
  }, [requestedTab, hasRequestedTab]);

  const normalizedToolNumber = toolNumber ? (LEGACY_TOOL_FALLBACK[toolNumber] || toolNumber) : undefined;
  const selectedTool = WORKSPACE_TOOLS.find(tool => tool.number === normalizedToolNumber);
  const isToolDetail = Boolean(selectedTool || hasRequestedTab);
  const expandDeparturePanel = searchParams.get('panel') === 'departure' || toolNumber === '07';

  useEffect(() => {
    if (selectedTool) setActiveTab(selectedTool.tab);
  }, [selectedTool]);

  useEffect(() => {
    if (!expandDeparturePanel) return;
    setActiveTab('info');
    const timer = window.setTimeout(() => document.getElementById('departure-package')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 180);
    return () => window.clearTimeout(timer);
  }, [expandDeparturePanel]);

  const handleSaveName = async () => {
    if (!trip || !editName.trim()) return;
    setSavingName(true);
    try {
      await api.updateTrip(trip.Trip_ID, {
        Trip_Name: editName,
        Start_Date: editStartDate,
        End_Date: editEndDate,
        Base_Currency: editCurrency,
      });
      showToast('行程資訊已更新');
      setEditingName(false);
      await fetchTrip();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '更新失敗', 'error');
    } finally {
      setSavingName(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-20"><Spinner size="lg" /></div>;
  }

  if (!trip) {
    return (
      <div className="text-center py-20">
        <p className="text-slate-500 mb-4">找不到此行程</p>
        <Button onClick={() => navigate('/')}>返回首頁</Button>
      </div>
    );
  }

  const now = new Date(); now.setHours(0, 0, 0, 0);
  const startDate = parseD(trip.Start_Date);
  const endDate = parseD(trip.End_Date);
  const diffStart = Math.ceil((startDate.getTime() - now.getTime()) / 86400000);
  const diffEnd = Math.ceil((endDate.getTime() - now.getTime()) / 86400000);
  const totalDays = Math.round((endDate.getTime() - startDate.getTime()) / 86400000) + 1;
  const tripStatus = diffStart > 0
    ? { label: `還有 ${diffStart} 天出發`, className: 'border-white/15 bg-white/10 text-[#f5f2e8]' }
    : diffEnd >= 0
      ? { label: `旅行中 · 第 ${Math.abs(diffStart) + 1}/${totalDays} 天`, className: 'border-[#ffc91a] bg-[#ffc91a] text-[#111111]' }
      : { label: '行程已結束', className: 'border-white/15 bg-white/10 text-slate-300' };
  const activeSection = TABS.find(tab => tab.id === activeTab) || TABS[0];
  const openWorkspaceTool = (tool: typeof WORKSPACE_TOOLS[number]) => {
    setActiveTab(tool.tab);
    navigate(`/trip/${trip.Trip_ID}/tool/${tool.number}${tool.query ? `?${tool.query}` : ''}`);
  };
  const exportBooklet = async (): Promise<boolean> => {
    if (exporting) return false;
    setExporting(true);
    try {
      const [expRes, itiRes, fliRes, accRes, memRes] = await Promise.all([
        api.getExpenses(trip.Trip_ID), api.getItinerary(trip.Trip_ID), api.getFlights(trip.Trip_ID), api.getAccommodations(trip.Trip_ID), api.getTripMembers(trip.Trip_ID),
      ]);
      const settlement = await api.getSettlement(trip.Trip_ID);
      const { generateTravelBooklet } = await import('../../lib/pdfExport');
      await generateTravelBooklet({ trip, expenses: expRes.success ? expRes.data : [], itinerary: itiRes.success ? itiRes.data : [], flights: fliRes.success ? fliRes.data : [], accommodations: accRes.success ? accRes.data : [], members: memRes.success ? memRes.data : [], settlement: settlement.success ? settlement.data : null });
      showToast('PDF 旅行小冊子已下載');
      return true;
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '匯出失敗', 'error');
      return false;
    } finally { setExporting(false); }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <section className="portal-pass relative overflow-visible rounded-[1.75rem] px-5 py-6 text-white sm:px-8 sm:py-7 route-enter">
        <div className="absolute inset-0 route-grid opacity-40" />
        <div className="absolute -right-16 -bottom-20 h-56 w-56 rounded-full bg-[#ffc91a]/15 blur-3xl" />
        <div className="relative">
          <button onClick={() => navigate(isToolDetail ? `/trip/${trip.Trip_ID}` : '/')} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#f5f2e8]/70 transition-colors hover:text-white">
            <ArrowLeft size={15} /> {isToolDetail ? '返回工具卡' : '所有行程'}
          </button>

          {editingName ? (
            <div className="mt-5 max-w-2xl rounded-2xl bg-white p-4 sm:p-5 text-slate-900">
              <div className="flex flex-col gap-3">
                <Input label="行程名稱" value={editName} onChange={e => setEditName(e.target.value)} required />
                <div className="grid grid-cols-2 gap-3"><Input label="出發日期" type="date" value={editStartDate} onChange={e => setEditStartDate(e.target.value)} /><Input label="結束日期" type="date" value={editEndDate} onChange={e => setEditEndDate(e.target.value)} /></div>
                <Select label="基礎貨幣" value={editCurrency} onChange={e => setEditCurrency(e.target.value)} options={CURRENCIES.map(c => ({ value: c, label: c }))} />
                <div className="flex gap-2 justify-end"><Button variant="outline" size="sm" onClick={() => setEditingName(false)}><X size={14} /> 取消</Button><Button size="sm" onClick={handleSaveName} loading={savingName}><Check size={14} /> 儲存變更</Button></div>
              </div>
            </div>
          ) : (
            <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="portal-eyebrow text-[#f5f2e8]/50">TRIP / PLAN</p>
                <div className="mt-3 flex flex-wrap items-center gap-3"><h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">{trip.Trip_Name}</h1><span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${tripStatus.className}`}>{tripStatus.label}</span></div>
                <p className="mt-2 text-sm text-[#f5f2e8]/70">{formatDate(trip.Start_Date)} — {formatDate(trip.End_Date)} <span className="mx-2 text-white/25">/</span><span className="font-semibold text-[#ffc91a]">{trip.Base_Currency}</span></p>
              </div>
              <div className="self-start sm:self-auto">
                <DropdownMenu
                  trigger={<><MoreHorizontal size={16} /> 更多</>}
                  triggerClassName="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                  menuClassName="w-48"
                >
                  {(close) => (
                    <>
                      <button
                        type="button"
                        onClick={() => { close(); void exportBooklet(); }}
                        disabled={exporting}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-[#f5f2e8] disabled:opacity-50"
                      >
                        <FileDown size={15} className={exporting ? 'animate-pulse' : ''} /> 匯出小冊子
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          setEditName(trip.Trip_Name);
                          setEditStartDate(trip.Start_Date);
                          setEditEndDate(trip.End_Date);
                          setEditCurrency(trip.Base_Currency);
                          setEditingName(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold hover:bg-[#f5f2e8]"
                      >
                        <Edit2 size={15} /> 編輯行程
                      </button>
                    </>
                  )}
                </DropdownMenu>
              </div>
            </div>
          )}
        </div>
      </section>

      {!isToolDetail ? (
      <section className="route-enter-delay">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
          {WORKSPACE_TOOLS.map(tool => {
            const className = tool.tone === 'ink'
              ? 'bg-[#111111] text-white shadow-[0_14px_30px_rgba(17,17,17,0.16)] hover:-translate-y-0.5'
              : tool.tone === 'yellow'
                ? 'bg-[#ffc91a] text-[#111111] shadow-[0_14px_30px_rgba(156,116,0,0.14)] hover:-translate-y-0.5'
                : 'border border-[#e3ddcf] bg-white text-[#171717] shadow-[0_12px_28px_rgba(17,17,17,0.06)] hover:-translate-y-0.5 hover:shadow-[0_16px_32px_rgba(17,17,17,0.10)]';
            const eyebrowClass = tool.tone === 'ink' ? 'text-[#ffc91a]' : tool.tone === 'yellow' ? 'text-[#735700]' : 'text-[#9b907c]';
            const descriptionClass = tool.tone === 'ink' ? 'text-white/65' : tool.tone === 'yellow' ? 'text-[#4d3900]' : 'text-slate-500';
            return (
              <button
                key={tool.number}
                onClick={() => openWorkspaceTool(tool)}
                className={`min-h-36 rounded-[1.35rem] p-5 text-left transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111] focus-visible:ring-offset-2 ${className}`}
              >
                <p className={`portal-eyebrow ${eyebrowClass}`}>{tool.number} / {tool.eyebrow}</p>
                <p className="mt-4 text-lg font-extrabold leading-tight">{tool.emoji} {tool.title}</p>
                <p className={`mt-2 text-xs leading-5 ${descriptionClass}`}>{tool.description}</p>
              </button>
            );
          })}
        </div>
      </section>
      ) : (

      <section className="route-enter-delay">
        <div className="min-w-0">
          {/* Desktop quick-switch pill bar */}
          <nav aria-label="行程工具快速切換" className="mb-4 hidden sm:flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-1">
            {WORKSPACE_TOOLS.map(tool => {
              const isCurrent = selectedTool ? tool.number === selectedTool.number : tool.tab === activeTab && !tool.query;
              return (
                <button
                  key={tool.number}
                  type="button"
                  onClick={() => openWorkspaceTool(tool)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-all ${
                    isCurrent
                      ? 'bg-[#111111] text-[#ffc91a] shadow-sm'
                      : 'border border-[#e3ddcf] bg-white text-slate-600 hover:bg-[#faf8f2] hover:text-[#111111]'
                  }`}
                >
                  <span aria-hidden="true">{tool.emoji}</span>
                  <span>{tool.number} {tool.shortTitle}</span>
                </button>
              );
            })}
          </nav>

          <div className="mb-4 flex items-center gap-3 px-1">
            <span className="text-base" aria-hidden="true">{selectedTool?.emoji || activeSection.emoji}</span>
            <div><p className="portal-eyebrow text-[#9b907c]">{selectedTool?.number || activeSection.number} / {selectedTool?.eyebrow || 'SECTION'}</p><h2 className="mt-0.5 text-base font-bold text-slate-950">{selectedTool?.title || activeSection.label}</h2></div>
          </div>

          <div className="min-h-[32rem] min-w-0 overflow-visible rounded-[1.5rem] border border-[#e3ddcf] bg-white shadow-[0_12px_28px_rgba(17,17,17,0.06)]">
            <Suspense fallback={<TabContentSkeleton />}>
              {activeTab === 'info' && (
                <InfoTab
                  trip={trip}
                  onTripUpdated={fetchTrip}
                  onExportPdf={exportBooklet}
                  defaultExpandDeparture={expandDeparturePanel}
                  onNavigate={(target, focusToday, openLens, focusItemIds, quickAdd) => {
                    const targetTool = target === 'itinerary'
                      ? '02'
                      : target === 'expenses'
                        ? '03'
                        : target === 'packing'
                          ? '04'
                          : '01';
                    const params = new URLSearchParams();
                    if (focusToday) params.set('focus', 'today');
                    if (openLens) params.set('lens', 'load');
                    if (focusItemIds?.length) params.set('focusItems', focusItemIds.join(','));
                    if (quickAdd) params.set('add', quickAdd);
                    const qs = params.toString();
                    navigate(`/trip/${trip.Trip_ID}/tool/${targetTool}${qs ? `?${qs}` : ''}`);
                  }}
                />
              )}
              {activeTab === 'itinerary' && <ItineraryTab trip={trip} focusToday={searchParams.get('focus') === 'today'} focusLens={searchParams.get('lens') === 'load'} focusItemIds={(searchParams.get('focusItems') || '').split(',').filter(Boolean)} />}
              {activeTab === 'expenses' && <ExpensesTab trip={trip} quickAddType={searchParams.get('add') as 'flight' | 'accommodation' | 'booking' | null} />}
              {activeTab === 'packing' && <PackingListTab trip={trip} />}
              {activeTab === 'ai' && <AITab trip={trip} />}
            </Suspense>
          </div>
        </div>

        {/* Mobile fixed bottom quick dock */}
        <nav
          aria-label="行動端快捷切換"
          className="fixed bottom-3 left-3 right-3 z-40 sm:hidden rounded-2xl border border-white/10 bg-[#111111]/95 px-2 py-1.5 shadow-[0_14px_36px_rgba(17,17,17,0.35)] backdrop-blur-md"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="grid grid-cols-5 gap-1">
            {MOBILE_DOCK_TOOLS.map(item => {
              const Icon = item.icon;
              const active = activeTab === item.tab;
              const matchedTool = WORKSPACE_TOOLS.find(t => t.number === item.number)!;
              return (
                <button
                  key={item.number}
                  type="button"
                  onClick={() => openWorkspaceTool(matchedTool)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] font-bold transition-colors ${
                    active ? 'bg-[#ffc91a] text-[#111111]' : 'text-[#f5f2e8]/75 hover:text-white'
                  }`}
                >
                  <Icon size={16} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </section>
      )}

    </div>
  );
}
