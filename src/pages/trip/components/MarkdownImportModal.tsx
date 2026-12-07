import { useMemo, useRef, useState } from 'react';
import { Upload, FileText, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api, ItineraryAlternative, ItineraryItem, Trip } from '../../../api/supabaseApi';
import { Button, Modal } from '../../../components/ui';
import { parseMarkdownItinerary } from '../../../lib/markdownItineraryParser';
import { useApp } from '../../../context/AppContext';

interface Props {
  open: boolean;
  onClose: () => void;
  trip: Trip;
  tripDays: Array<{ day: number; date: string }>;
  existingItems: ItineraryItem[];
  existingAlternatives: ItineraryAlternative[];
  onImported: () => Promise<void>;
}

export function MarkdownImportModal({
  open,
  onClose,
  trip,
  tripDays,
  existingItems,
  existingAlternatives,
  onImported,
}: Props) {
  const { showToast } = useApp();
  const [markdown, setMarkdown] = useState('');
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [importing, setImporting] = useState(false);
  const [progressText, setProgressText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(
    () => parseMarkdownItinerary(markdown, tripDays),
    [markdown, tripDays],
  );

  const handleFileChange = async (file?: File) => {
    if (!file) return;
    try {
      const text = await file.text();
      setMarkdown(text);
      showToast(`已讀取 ${file.name}`);
    } catch {
      showToast('檔案讀取失敗', 'error');
    }
  };

  const handleImport = async () => {
    if (parsed.items.length === 0 && parsed.alternatives.length === 0) {
      showToast('尚未偵測到可匯入的行程項目（請確認包含 ### Day 1 標題）', 'error');
      return;
    }

    setImporting(true);
    try {
      if (mode === 'replace') {
        setProgressText('正在清空原有行程...');
        await Promise.all([
          ...existingItems.map(i => api.deleteItineraryItem(i.Itinerary_ID)),
          ...existingAlternatives.map(a => api.deleteAlternative(a.Alt_ID)),
        ]);
      }

      // Compute starting sort_order per day when appending
      const baseSortByDay: Record<number, number> = {};
      if (mode === 'append') {
        existingItems.forEach(item => {
          const d = Number(item.Day_Number);
          baseSortByDay[d] = Math.max(baseSortByDay[d] || 0, Number(item.Sort_Order) || 0);
        });
      }

      const total = parsed.items.length + parsed.alternatives.length;
      let done = 0;

      // Insert itinerary items in small concurrent chunks
      const CHUNK_SIZE = 6;
      for (let i = 0; i < parsed.items.length; i += CHUNK_SIZE) {
        const chunk = parsed.items.slice(i, i + CHUNK_SIZE);
        await Promise.all(chunk.map(item => api.createItineraryItem({
          Trip_ID: trip.Trip_ID,
          Day_Number: item.dayNumber,
          Date: item.date,
          Time: item.time,
          Activity_Name: item.activityName,
          Activity: item.activity,
          Note: item.note,
          Sort_Order: (baseSortByDay[item.dayNumber] || 0) + item.sortOrder,
        })));
        done += chunk.length;
        setProgressText(`正在寫入行程 (${done}/${total})...`);
      }

      for (let i = 0; i < parsed.alternatives.length; i += CHUNK_SIZE) {
        const chunk = parsed.alternatives.slice(i, i + CHUNK_SIZE);
        await Promise.all(chunk.map(alt => api.createAlternative({
          Trip_ID: trip.Trip_ID,
          Day_Number: alt.dayNumber,
          Time: '',
          Activity_Name: alt.activityName,
          Activity: alt.activity,
          Note: alt.note,
        })));
        done += chunk.length;
        setProgressText(`正在寫入備選景點 (${done}/${total})...`);
      }

      await onImported();
      showToast(`已匯入 ${parsed.items.length} 筆行程與 ${parsed.alternatives.length} 筆備選景點`);
      setMarkdown('');
      setProgressText('');
      onClose();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '匯入失敗', 'error');
    } finally {
      setImporting(false);
      setProgressText('');
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="批次匯入 Markdown 行程">
      <div className="space-y-4">
        <div className="rounded-xl border border-[#e3ddcf] bg-[#faf8f2] p-3 text-xs leading-5 text-slate-600">
          支援直接上傳 <code className="font-mono text-[#111111]">.md</code> 行程檔或貼上 Markdown 文字，自動辨識
          <strong className="text-[#111111]"> Day 1–N 標題、時間表表格、條列時間、當日交通重點與順路備選景點</strong>。
        </div>

        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-[#111111]">貼上 Markdown 內容或選擇檔案</label>
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.txt,text/markdown,text/plain"
            className="hidden"
            onChange={e => {
              void handleFileChange(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()}>
            <Upload size={13} /> 選擇 .md 檔案
          </Button>
        </div>

        <textarea
          rows={7}
          value={markdown}
          onChange={e => setMarkdown(e.target.value)}
          placeholder={'### Day 1：2027-01-13\n| 時間 | 景點／活動 | 交通時間 | 預計停留時間 | 備註 |\n| :--- | :--- | :--- | :--- | :--- |\n| 15:15 - 16:30 | 新千歲機場入境 | － | 1小時 | 辦理入境 |\n* **順路備選景點：** 狸小路商店街、札幌電視塔'}
          className="w-full rounded-xl border border-[#c9c1af] bg-white p-3 font-mono text-xs text-slate-800 focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#ffc91a]"
        />

        {/* Preview Summary */}
        {markdown.trim().length > 0 && (
          <div className={`rounded-xl border p-3.5 text-xs ${
            parsed.items.length > 0
              ? 'border-[#e3ddcf] bg-white'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}>
            {parsed.items.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-bold text-[#111111]">
                  <CheckCircle2 size={15} className="text-emerald-600" />
                  <span>
                    解析成功：共 {parsed.daysDetected.length} 天 · {parsed.items.length} 筆正式行程
                    {parsed.alternatives.length > 0 ? ` · ${parsed.alternatives.length} 筆順路備選` : ''}
                  </span>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 border-t border-slate-100 pt-2">
                  {parsed.daysDetected.map(day => {
                    const dayItems = parsed.items.filter(i => i.dayNumber === day);
                    const dayAlts = parsed.alternatives.filter(a => a.dayNumber === day);
                    return (
                      <div key={day} className="flex items-center justify-between text-slate-600">
                        <span className="font-semibold text-[#111111]">Day {day}</span>
                        <span className="truncate mx-2 flex-1 text-slate-500">
                          {dayItems.slice(0, 2).map(i => i.activityName).join('、')}
                          {dayItems.length > 2 ? ` 等 ${dayItems.length} 項` : ''}
                        </span>
                        {dayAlts.length > 0 && (
                          <span className="shrink-0 rounded-full bg-[#fff3c4] px-2 py-0.5 text-[10px] font-bold text-[#8a6500]">
                            +{dayAlts.length} 備選
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <AlertTriangle size={15} />
                <span>尚未解析到有效行程，請確認包含 <code className="font-mono">### Day 1</code> 標題與時間表或條列項目。</span>
              </div>
            )}
          </div>
        )}

        {/* Import Mode */}
        {existingItems.length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs">
            <label className={`flex flex-1 cursor-pointer items-center gap-2 rounded-xl border p-2.5 ${mode === 'append' ? 'border-[#111111] bg-[#faf8f2] font-bold text-[#111111]' : 'border-slate-200 text-slate-600'}`}>
              <input type="radio" name="importMode" checked={mode === 'append'} onChange={() => setMode('append')} />
              附加至現有行程（保留原 {existingItems.length} 筆）
            </label>
            <label className={`flex flex-1 cursor-pointer items-center gap-2 rounded-xl border p-2.5 ${mode === 'replace' ? 'border-red-500 bg-red-50 font-bold text-red-700' : 'border-slate-200 text-slate-600'}`}>
              <input type="radio" name="importMode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
              清空原行程後覆寫
            </label>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          {progressText && <span className="mr-auto text-xs font-medium text-[#8a6500]">{progressText}</span>}
          <Button variant="ghost" size="sm" onClick={onClose} disabled={importing}>取消</Button>
          <Button
            size="sm"
            onClick={() => void handleImport()}
            loading={importing}
            disabled={parsed.items.length === 0 && parsed.alternatives.length === 0}
          >
            <FileText size={14} /> 開始匯入 ({parsed.items.length + parsed.alternatives.length})
          </Button>
        </div>
      </div>
    </Modal>
  );
}
