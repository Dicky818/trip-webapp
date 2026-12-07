import { useEffect, useRef, useState } from 'react';
/*
 * Design system: "Tabitime-inspired Trip Portal" — AI guidance is the
 * Journey Yellow support service, not an unrelated purple product surface.
 */
import { Sparkles, RefreshCw, AlertCircle, Copy, PackagePlus, Clock } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { api, Trip } from '../../api/supabaseApi';
import { Button, Card } from '../../components/ui';
import { useApp } from '../../context/AppContext';

interface Props { trip: Trip; }

interface CachedAdvice {
  advice: string;
  generatedAt: string;
}

function readCachedAdvice(tripId: string): CachedAdvice | null {
  try {
    const raw = localStorage.getItem(`ai_advice_${tripId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedAdvice;
    if (parsed && typeof parsed.advice === 'string' && parsed.advice.trim()) return parsed;
  } catch {
    // ignore corrupted cache
  }
  return null;
}

function extractSuggestedPackingItems(markdown: string): string[] {
  const lines = markdown.split('\n');
  let inPackingSection = false;
  const results: string[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^#{1,4}\s*/.test(line)) {
      inPackingSection = /(打包|行李|穿著|必備|攜帶|裝備|衣物)/.test(line);
      continue;
    }
    if (!inPackingSection) continue;
    const bulletMatch = line.match(/^[-*•]\s+(.+)$/);
    if (!bulletMatch) continue;
    // Strip bold markers and trailing explanations after colon/dash
    const cleaned = bulletMatch[1]
      .replace(/\*\*/g, '')
      .split(/[：:（(—–-]/)[0]
      .trim();
    if (cleaned.length >= 2 && cleaned.length <= 24 && !results.includes(cleaned)) {
      results.push(cleaned);
    }
  }
  return results.slice(0, 15);
}

export default function AITab({ trip }: Props) {
  const { showToast } = useApp();
  const initialCache = readCachedAdvice(trip.Trip_ID);
  const [advice, setAdvice] = useState<string>(initialCache?.advice || '');
  const [generatedAt, setGeneratedAt] = useState<string>(initialCache?.generatedAt || '');
  const [loading, setLoading] = useState(false);
  const [importingPacking, setImportingPacking] = useState(false);
  const [error, setError] = useState<string>('');
  const [generated, setGenerated] = useState(Boolean(initialCache?.advice));
  const adviceAbortRef = useRef<AbortController | null>(null);
  const adviceRequestIdRef = useRef(0);

  useEffect(() => () => {
    adviceAbortRef.current?.abort();
  }, []);

  useEffect(() => {
    adviceAbortRef.current?.abort();
    adviceAbortRef.current = null;
    adviceRequestIdRef.current += 1;
    setLoading(false);
    setError('');
    const cached = readCachedAdvice(trip.Trip_ID);
    setAdvice(cached?.advice || '');
    setGeneratedAt(cached?.generatedAt || '');
    setGenerated(Boolean(cached?.advice));
  }, [trip.Trip_ID]);

  const handleGenerate = async () => {
    adviceAbortRef.current?.abort();
    const controller = new AbortController();
    adviceAbortRef.current = controller;
    const requestId = adviceRequestIdRef.current + 1;
    adviceRequestIdRef.current = requestId;
    setLoading(true);
    setError('');
    try {
      const result = await api.generateAIAdvice(trip.Trip_ID, controller.signal);
      if (controller.signal.aborted || requestId !== adviceRequestIdRef.current) return;
      if (result.success && result.data) {
        const nowIso = new Date().toISOString();
        setAdvice(result.data);
        setGeneratedAt(nowIso);
        setGenerated(true);
        try {
          localStorage.setItem(`ai_advice_${trip.Trip_ID}`, JSON.stringify({ advice: result.data, generatedAt: nowIso }));
        } catch {
          // ignore quota errors
        }
        showToast('AI 注意事項已生成並自動保存');
      } else {
        throw new Error((!result.success && result.error) || '回應格式異常');
      }
    } catch (e: unknown) {
      if (controller.signal.aborted || requestId !== adviceRequestIdRef.current) return;
      const msg = e instanceof Error ? e.message : 'AI 生成失敗';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      if (adviceAbortRef.current === controller) {
        adviceAbortRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleCopy = async () => {
    if (!advice) return;
    try {
      await navigator.clipboard.writeText(advice);
      showToast('已複製旅遊注意事項');
    } catch {
      showToast('複製失敗', 'error');
    }
  };

  const handleImportPacking = async () => {
    const suggested = extractSuggestedPackingItems(advice);
    if (suggested.length === 0) {
      showToast('未偵測到可匯入的行李建議項目', 'info');
      return;
    }
    setImportingPacking(true);
    try {
      const storageKey = `packing_${trip.Trip_ID}`;
      let existing: Array<{ id: string; name: string; category: string; checked: boolean }> = [];
      try {
        existing = JSON.parse(localStorage.getItem(storageKey) || '[]');
      } catch {
        existing = [];
      }
      const existingNames = new Set(existing.map(i => i.name.trim().toLowerCase()));
      const toAdd = suggested
        .filter(name => !existingNames.has(name.toLowerCase()))
        .map(name => ({ name, category: '其他', checked: false }));

      if (toAdd.length === 0) {
        showToast('建議物品都已在打包清單中', 'info');
        return;
      }

      const cloudRes = await api.bulkCreatePackingItems(trip.Trip_ID, toAdd);
      if (cloudRes.success && cloudRes.data.length > 0) {
        localStorage.setItem(storageKey, JSON.stringify([...existing, ...cloudRes.data]));
      } else {
        const localAdded = toAdd.map(item => ({
          id: Date.now().toString() + Math.random().toString(36).slice(2),
          ...item,
        }));
        localStorage.setItem(storageKey, JSON.stringify([...existing, ...localAdded]));
      }
      showToast(`已將 ${toAdd.length} 項建議物品加入打包清單`);
    } catch {
      showToast('匯入打包清單失敗', 'error');
    } finally {
      setImportingPacking(false);
    }
  };

  const formattedTime = generatedAt
    ? new Date(generatedAt).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' })
    : '';

  return (
    <div className="p-5">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
        <div className="flex items-center gap-2">
          <Sparkles size={18} className="text-[#9a7100]" />
          <div>
            <p className="portal-eyebrow text-[#9a7100]">05 / TRAVEL SUPPORT</p>
            <h3 className="mt-0.5 font-extrabold text-[#111111]">旅程助手</h3>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {generated && advice && !loading && (
            <>
              <Button size="sm" variant="outline" onClick={() => void handleCopy()}>
                <Copy size={13} /> 複製
              </Button>
              <Button size="sm" variant="outline" onClick={() => void handleImportPacking()} loading={importingPacking}>
                <PackagePlus size={13} /> 匯入打包清單
              </Button>
            </>
          )}
          <Button
            size="sm"
            onClick={handleGenerate}
            loading={loading}
            variant={generated ? 'outline' : 'primary'}
            className={!generated ? 'bg-[#ffc91a] text-[#111111] hover:bg-[#f1b900] border-0' : ''}
          >
            {loading ? '生成中...' : generated ? <><RefreshCw size={14} /> 重新生成</> : <><Sparkles size={14} /> 生成注意事項</>}
          </Button>
        </div>
      </div>

      {/* 說明卡片 */}
      {!generated && !loading && (
        <Card className="mb-4 border-[#f3cf59] bg-[#fff3c4] p-5">
          <div className="flex gap-3">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-[#111111]">
              <Sparkles size={20} className="text-[#ffc91a]" />
            </div>
            <div>
              <h4 className="mb-1 font-extrabold text-[#111111]">AI 智能旅遊助手</h4>
              <p className="text-sm leading-relaxed text-[#4d3900]">
                系統將根據您的行程資訊（目的地、日期、航班、住宿、每日行程等），
                自動生成個人化的旅遊注意事項並保存於此裝置，包括：
              </p>
              <ul className="mt-2 list-inside list-disc space-y-1 text-sm text-[#4d3900]">
                <li>目的地入境要求（簽證、護照有效期）</li>
                <li>當地天氣與穿著建議</li>
                <li>交通與住宿注意事項</li>
                <li>文化禮儀與當地習俗</li>
                <li>緊急聯絡資訊與行李打包建議（可一鍵匯入打包清單）</li>
              </ul>
            </div>
          </div>
        </Card>
      )}

      {/* 載入中 */}
      {loading && (
        <div className="flex flex-col items-center justify-center py-16 gap-4">
          <div className="relative">
            <div className="h-16 w-16 animate-spin rounded-full border-4 border-[#fff3c4] border-t-[#111111]" />
            <div className="absolute inset-0 flex items-center justify-center">
              <Sparkles size={20} className="text-[#9a7100]" />
            </div>
          </div>
          <div className="text-center">
            <p className="font-medium text-slate-700">AI 正在分析您的行程...</p>
            <p className="text-sm text-slate-500 mt-1">這可能需要 10-30 秒，生成後會自動保留</p>
          </div>
        </div>
      )}

      {/* 錯誤提示 */}
      {error && !loading && (
        <Card className="p-4 border-red-200 bg-red-50">
          <div className="flex gap-3">
            <AlertCircle size={20} className="text-red-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-medium text-red-800 mb-1">生成失敗</p>
              <p className="text-sm text-red-700">{error}</p>
              <p className="text-xs text-red-600 mt-2">
                請確認網路連線正常，或稍後再試。如問題持續，請聯絡管理員。
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* AI 生成結果 */}
      {generated && advice && !loading && (
        <div>
          {formattedTime && (
            <div className="flex items-center gap-1.5 mb-3 text-xs text-slate-400">
              <Clock size={12} />
              <span>已自動保存 · 上次生成於 {formattedTime}</span>
            </div>
          )}
          <Card className="p-5">
            <div className="markdown-content prose prose-sm max-w-none text-slate-700">
              <ReactMarkdown>{advice}</ReactMarkdown>
            </div>
          </Card>
          <p className="text-xs text-slate-400 mt-3 text-center">
            ⚠️ AI 生成內容僅供參考，請以官方資訊為準。出發前請自行確認最新入境要求。
          </p>
        </div>
      )}
    </div>
  );
}
