/*
 * Design system: "Departure Package" — Journey Yellow names the one action;
 * Ink Black holds the operational state, then a five-line checklist makes
 * offline readiness legible without adding a new workspace destination.
 */
import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, CircleAlert, CloudDownload, CloudOff, FileDown, Package, Plane, RefreshCw, Route, Wifi, XCircle } from 'lucide-react';
import type { Trip } from '../api/supabaseApi';
import { useApp } from '../context/AppContext';
import { useDeparturePackage } from '../hooks/useDeparturePackage';
import { useOfflineSync } from '../hooks/useOfflineSync';
import type { DepartureSection, DepartureSectionKey, DepartureReadinessStatus } from '../lib/departurePackage';

type NavigationTarget = 'itinerary' | 'expenses' | 'info' | 'packing';

interface Props {
  trip: Trip;
  defaultExpanded?: boolean;
  onNavigate?: (target: NavigationTarget) => void;
  onExportPdf?: () => Promise<boolean>;
}

const SECTION_ORDER: Array<{ key: DepartureSectionKey; title: string; icon: typeof Route }> = [
  { key: 'itinerary', title: '行程', icon: Route },
  { key: 'flights', title: '航班', icon: Plane },
  { key: 'accommodations', title: '住宿', icon: CloudDownload },
  { key: 'pdf', title: 'PDF', icon: FileDown },
  { key: 'sync', title: '同步', icon: RefreshCw },
];

function statusPresentation(status: DepartureReadinessStatus) {
  if (status === 'ready') return { label: '本機快照就緒', className: 'bg-[#111111] text-[#ffc91a]', icon: CheckCircle2 };
  if (status === 'pending_sync') return { label: '等待同步', className: 'border border-slate-300 bg-slate-100 text-slate-700', icon: CloudOff };
  if (status === 'stale') return { label: '需要更新', className: 'border border-[#d2b65c] bg-[#fff8df] text-[#735700]', icon: CircleAlert };
  return { label: '需要檢查', className: 'border border-[#ffc91a] bg-[#fffdf4] text-[#735700]', icon: CircleAlert };
}

function SectionIcon({ section }: { section: DepartureSection }) {
  if (section.status === 'ready') return <CheckCircle2 size={17} className="text-[#111111]" aria-hidden="true" />;
  if (section.status === 'pending_sync') return <CloudOff size={17} className="text-slate-500" aria-hidden="true" />;
  return <XCircle size={17} className="text-[#9a7100]" aria-hidden="true" />;
}

export default function DeparturePackageCard({ trip, defaultExpanded = false, onNavigate, onExportPdf }: Props) {
  const { showToast } = useApp();
  const { snapshot, readiness, isLoading, isPreparing, prepare, markPdfGenerated, online } = useDeparturePackage(trip);
  const { isSyncing, syncNow } = useOfflineSync();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [packingStats, setPackingStats] = useState<{ checked: number; total: number }>({ checked: 0, total: 0 });

  useEffect(() => {
    if (defaultExpanded) setExpanded(true);
  }, [defaultExpanded]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`packing_${trip.Trip_ID}`);
      if (raw) {
        const list = JSON.parse(raw) as Array<{ checked?: boolean }>;
        if (Array.isArray(list)) {
          setPackingStats({ checked: list.filter(i => i.checked).length, total: list.length });
          return;
        }
      }
    } catch {
      // ignore localStorage read errors
    }
    setPackingStats({ checked: 0, total: 0 });
  }, [trip.Trip_ID]);

  const handlePrepare = async () => {
    try {
      await prepare();
      showToast('出發前快照已更新並保存在此裝置');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '更新出發前包失敗', 'error');
    }
  };

  const handleSectionAction = async (key: DepartureSectionKey) => {
    if (key === 'sync') {
      const result = await syncNow();
      if (result.failed > 0) showToast(`${result.failed} 筆支出尚未同步，請稍後重試`, 'error');
      else if (result.synced > 0) showToast(`已同步 ${result.synced} 筆離線支出`);
      else showToast(online ? '目前沒有等待同步的支出' : '目前離線，恢復連線後會自動同步', 'info');
      return;
    }
    if (key === 'pdf') {
      if (!onExportPdf) return;
      const exported = await onExportPdf();
      if (exported) await markPdfGenerated();
      return;
    }
    onNavigate?.(key === 'itinerary' ? 'itinerary' : 'expenses');
  };

  if (isLoading) {
    return <section aria-label="正在讀取出發前包" className="animate-pulse rounded-[1.5rem] border border-[#e3ddcf] bg-[#f5f2e8] p-5"><div className="h-3 w-32 rounded bg-slate-200" /><div className="mt-4 h-7 w-2/3 rounded bg-slate-200" /></section>;
  }

  const status = readiness?.status || 'review';
  const presentation = statusPresentation(status);
  const StatusIcon = presentation.icon;
  const preparedAt = snapshot?.preparedAt ? new Date(snapshot.preparedAt).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' }) : null;
  const packingReady = packingStats.total > 0 && packingStats.checked === packingStats.total;

  const sections = readiness?.sections;
  return (
    <section id="departure-package" className="relative overflow-hidden rounded-[1.5rem] border border-[#e3ddcf] bg-[#f5f2e8] p-4 sm:p-5 shadow-[0_8px_20px_rgba(17,17,17,0.04)]" aria-labelledby="departure-package-checklist">
      <div className="absolute right-0 top-0 h-20 w-20 rounded-bl-[3rem] bg-[#ffc91a]/35 pointer-events-none" />
      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setExpanded(prev => !prev)}
            aria-expanded={expanded}
            className="flex flex-1 min-w-0 items-center justify-between gap-3 text-left"
          >
            <div className="min-w-0">
              <p className="portal-eyebrow text-[#9a7100]">DEPARTURE / PRE-TRIP PACK</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h2 id="departure-package-checklist" className="text-base sm:text-lg font-extrabold tracking-tight text-[#111111]">🧳 出發前準備與離線小冊子</h2>
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${presentation.className}`}><StatusIcon size={12} /> {snapshot ? presentation.label : '尚未建立'}</span>
              </div>
              {!expanded && (
                <p className="mt-1 text-xs text-slate-600 truncate">
                  {preparedAt ? `快照更新於 ${preparedAt}` : '點此展開檢核行程、機票、打包進度與下載 PDF 小冊子'}
                  {packingStats.total > 0 ? ` · 打包 ${packingStats.checked}/${packingStats.total}` : ''}
                </p>
              )}
            </div>
            <ChevronDown size={18} className={`flex-none text-slate-500 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
          </button>
          {!expanded && onExportPdf && (
            <button
              type="button"
              onClick={async () => {
                const exported = await onExportPdf();
                if (exported) await markPdfGenerated();
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#111111] px-3 py-2 text-xs font-bold text-[#ffc91a] transition-colors hover:bg-[#252525]"
            >
              <FileDown size={14} /> 下載 PDF
            </button>
          )}
        </div>

        {expanded && (
          <div className="mt-4">
            <p className="max-w-2xl text-xs sm:text-sm leading-6 text-slate-600">
              將精簡行程摘要保存在此裝置，並建議出發前下載 PDF 旅行小冊子作為無網路備援；不包含收據、護照或付款資料。
            </p>

            {!snapshot ? (
              <div className="mt-4 rounded-2xl border border-dashed border-[#d8ceb9] bg-white/70 p-4">
                <p className="text-sm font-bold text-[#111111]">先建立第一份本機行程快照</p>
                <p className="mt-1 text-xs leading-5 text-slate-600">連線時按下方「更新本機快照」，即可檢核各項出發準備狀態。</p>
              </div>
            ) : sections ? (
              <div className="mt-4 divide-y divide-[#e3ddcf] overflow-hidden rounded-2xl border border-[#e3ddcf] bg-white">
                {SECTION_ORDER.map(({ key, title, icon: Icon }) => {
                  const section = sections[key];
                  const busy = key === 'sync' && isSyncing;
                  return (
                    <div key={key} className="flex items-center gap-3 p-3.5 sm:p-4">
                      <div className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-[#f5f2e8] text-[#111111]"><Icon size={17} /></div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2"><p className="text-sm font-extrabold text-[#111111]">{title}</p><SectionIcon section={section} /></div>
                        <p className="mt-0.5 text-xs leading-5 text-slate-500">{section.detail}</p>
                      </div>
                      <button type="button" onClick={() => void handleSectionAction(key)} disabled={busy || (key === 'pdf' && !onExportPdf)} className="flex-none text-right text-xs font-bold text-[#735700] underline-offset-4 transition-colors hover:text-[#111111] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">{busy ? '同步中…' : section.actionLabel}</button>
                    </div>
                  );
                })}
                {/* Packing progress integration row */}
                <div className="flex items-center gap-3 p-3.5 sm:p-4">
                  <div className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-[#f5f2e8] text-[#111111]"><Package size={17} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-extrabold text-[#111111]">打包清單</p>
                      {packingReady ? <CheckCircle2 size={17} className="text-[#111111]" aria-hidden="true" /> : <XCircle size={17} className="text-[#9a7100]" aria-hidden="true" />}
                    </div>
                    <p className="mt-0.5 text-xs leading-5 text-slate-500">
                      {packingStats.total === 0 ? '尚未建立打包清單' : `已確認 ${packingStats.checked} / ${packingStats.total} 項物品`}
                    </p>
                  </div>
                  <button type="button" onClick={() => onNavigate?.('packing')} className="flex-none text-right text-xs font-bold text-[#735700] underline-offset-4 transition-colors hover:text-[#111111] hover:underline">
                    前往打包
                  </button>
                </div>
              </div>
            ) : null}

            <div className="mt-4 flex flex-col gap-3 border-t border-[#d8ceb9] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Wifi size={15} /> 地圖與旅程助手需要網絡；離線建議使用 PDF 小冊子</div>
              <div className="flex flex-wrap gap-2">
                {onExportPdf && (
                  <button
                    type="button"
                    onClick={async () => {
                      const exported = await onExportPdf();
                      if (exported) await markPdfGenerated();
                    }}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[#111111] bg-white px-3.5 py-2 text-xs font-bold text-[#111111] transition-colors hover:bg-[#faf8f2]"
                  >
                    <FileDown size={15} /> 下載 PDF 小冊子
                  </button>
                )}
                <button type="button" onClick={handlePrepare} disabled={isPreparing || !online} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[#ffc91a] px-3.5 py-2 text-xs font-bold text-[#111111] transition-colors hover:bg-[#f1b900] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.98]"><RefreshCw size={15} className={isPreparing ? 'animate-spin' : ''} /> {isPreparing ? '正在更新…' : '更新本機快照'}</button>
              </div>
            </div>
            <p className="mt-2.5 text-[11px] font-medium text-slate-400">{preparedAt ? `此裝置快照更新於 ${preparedAt}` : '尚未建立本機快照'}{!online && ' · 目前離線，仍可查看既有資料'}</p>
          </div>
        )}
      </div>
    </section>
  );
}
