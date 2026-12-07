import { useState, useEffect, useRef } from 'react';
import { Settings, User, Tag, Check, FolderGit2, Sparkles, RefreshCw, DatabaseBackup, Copy, Upload, Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { api } from '../api/supabaseApi';
import { getStoredGeminiApiKey, setStoredGeminiApiKey } from '../lib/geminiClient';
import { ensureIndexLoaded, flushPendingGitHubWrites } from '../lib/githubStorage';
import { exportAllDataAsJson, importDataFromJson, SUPABASE_EXPORT_SQL } from '../lib/dataMigration';
import { CategoryManager } from '../components/CategoryManager';
import { Button, Card, Input, Spinner } from '../components/ui';

export default function SettingsPage() {
  const { userProfile, fetchUserProfile, profileLoading, fetchCategories, fetchTrips, showToast } = useApp();
  const { authConfig, signInWithGitHub } = useAuth();

  // Display name state
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);

  // GitHub Repo bind / sync state
  const [ghToken, setGhToken] = useState('');
  const [ghRepo, setGhRepo] = useState(authConfig?.mode === 'github' ? `${authConfig.owner}/${authConfig.repo}` : 'trip-webapp-data');
  const [connectingGh, setConnectingGh] = useState(false);
  const [syncingGh, setSyncingGh] = useState(false);

  // Gemini API Key state (stored locally for AI 助手 & 收據辨識)
  const [geminiKey, setGeminiKey] = useState(() => getStoredGeminiApiKey());

  // Supabase / JSON migration state
  const [importJsonText, setImportJsonText] = useState('');
  const [importingData, setImportingData] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchUserProfile();
    fetchCategories();
  }, [fetchUserProfile, fetchCategories]);

  useEffect(() => {
    if (userProfile) {
      setDisplayNameInput(userProfile.Display_Name || '');
    }
  }, [userProfile]);

  const handleSaveDisplayName = async () => {
    if (!displayNameInput.trim()) {
      showToast('請輸入顯示名稱', 'error');
      return;
    }
    setSavingName(true);
    try {
      await api.upsertUserProfile(displayNameInput.trim());
      showToast('顯示名稱已儲存');
      await fetchUserProfile();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '儲存失敗', 'error');
    } finally {
      setSavingName(false);
    }
  };

  const handleConnectGitHub = async () => {
    if (!ghToken.trim()) {
      showToast('請輸入 GitHub Token', 'error');
      return;
    }
    setConnectingGh(true);
    try {
      await signInWithGitHub(ghToken, ghRepo);
      setGhToken('');
      await Promise.all([fetchTrips(), fetchCategories(), fetchUserProfile()]);
      showToast('已連結 GitHub 私有儲存庫並同步完成');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'GitHub 連線失敗', 'error');
    } finally {
      setConnectingGh(false);
    }
  };

  const handleForceSync = async () => {
    setSyncingGh(true);
    try {
      await flushPendingGitHubWrites();
      await ensureIndexLoaded(true);
      await Promise.all([fetchTrips(), fetchCategories()]);
      showToast('已與 GitHub 私有儲存庫同步最新資料');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '同步失敗', 'error');
    } finally {
      setSyncingGh(false);
    }
  };

  const handleSaveGeminiKey = () => {
    setStoredGeminiApiKey(geminiKey);
    showToast(geminiKey.trim() ? 'Gemini API Key 已儲存於此裝置' : '已清除 Gemini API Key');
  };

  const handleCopyExportSql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_EXPORT_SQL);
      showToast('已複製 Supabase 匯出 SQL，請貼到 Supabase SQL Editor 執行');
    } catch {
      showToast('複製失敗', 'error');
    }
  };

  const handleImportJson = async () => {
    if (!importJsonText.trim()) {
      showToast('請先貼上 JSON 或選擇 .json 檔案', 'error');
      return;
    }
    setImportingData(true);
    try {
      const summary = await importDataFromJson(importJsonText);
      await Promise.all([fetchTrips(), fetchCategories(), fetchUserProfile()]);
      setImportJsonText('');
      showToast(`匯入成功！共 ${summary.tripsCount} 個行程、${summary.itineraryCount} 筆景點、${summary.expensesCount} 筆支出（已同步至 GitHub）`);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '匯入失敗，請確認 JSON 格式正確', 'error');
    } finally {
      setImportingData(false);
    }
  };

  const handleExportBackup = () => {
    const json = exportAllDataAsJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trip-webapp-backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('完整備份檔已下載');
  };

  return (
    <div className="max-w-2xl mx-auto route-enter space-y-4">
      <div className="flex items-center gap-3 mb-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#111111] shadow-[0_8px_18px_rgba(17,17,17,0.16)]">
          <Settings size={20} className="text-[#ffc91a]" />
        </div>
        <div>
          <p className="portal-eyebrow text-[#9a7100]">PREFERENCES</p>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111111]">系統設定</h1>
        </div>
      </div>

      {/* GitHub 私有儲存庫狀態 */}
      <Card className="p-5">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#fff3c4] text-[#9a7100]">
              <FolderGit2 size={16} />
            </span>
            <h2 className="font-bold text-[#111111]">資料儲存位置（GitHub 私有 Repo）</h2>
          </div>
          {authConfig?.mode === 'github' ? (
            <span className="rounded-full bg-[#111111] px-2.5 py-0.5 text-[11px] font-bold text-[#ffc91a]">
              已連結 {authConfig.owner}/{authConfig.repo}
            </span>
          ) : (
            <span className="rounded-full bg-[#ece7da] px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
              目前僅存於本機
            </span>
          )}
        </div>

        {authConfig?.mode === 'github' ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">
              行程、支出與打包清單會自動以 JSON 提交至私有儲存庫{' '}
              <a
                href={`https://github.com/${authConfig.owner}/${authConfig.repo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-bold text-[#111111] underline"
              >
                {authConfig.owner}/{authConfig.repo}
              </a>
              。
            </p>
            <Button size="sm" variant="outline" onClick={() => void handleForceSync()} loading={syncingGh}>
              <RefreshCw size={14} /> 立即同步 GitHub
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-500">
              目前資料僅保存在此瀏覽器。填入 GitHub Token 與 Repo 名稱即可開啟跨裝置私有雲端同步。
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Input
                type="password"
                placeholder="GitHub Personal Access Token"
                value={ghToken}
                onChange={e => setGhToken(e.target.value)}
              />
              <Input
                placeholder="trip-webapp-data"
                value={ghRepo}
                onChange={e => setGhRepo(e.target.value)}
              />
            </div>
            <Button size="sm" onClick={() => void handleConnectGitHub()} loading={connectingGh} disabled={!ghToken.trim()}>
              <FolderGit2 size={14} /> 連結並同步
            </Button>
          </div>
        )}
      </Card>

      {/* 從舊版 Supabase / JSON 備份匯入與匯出 */}
      <Card className="p-5">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#fff3c4] text-[#9a7100]">
              <DatabaseBackup size={16} />
            </span>
            <h2 className="font-bold text-[#111111]">資料遷移與備份（Supabase / JSON）</h2>
          </div>
          <Button size="sm" variant="outline" onClick={handleExportBackup}>
            <Download size={13} /> 匯出完整備份
          </Button>
        </div>
        <p className="text-xs leading-5 text-slate-500 mb-3">
          要搬移舊版 Supabase 的所有行程與支出：先按下方「複製匯出 SQL」→ 在 Supabase SQL Editor 執行並複製 JSON 結果 → 貼到下方輸入框按「開始匯入」。
        </p>
        <div className="flex flex-wrap gap-2 mb-3">
          <Button size="sm" variant="outline" onClick={() => void handleCopyExportSql()}>
            <Copy size={13} /> 1. 複製 Supabase 匯出 SQL
          </Button>
          <input
            ref={importFileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={async e => {
              const file = e.target.files?.[0];
              if (!file) return;
              const txt = await file.text();
              setImportJsonText(txt);
              showToast(`已載入 ${file.name}，請按「開始匯入」`);
              e.target.value = '';
            }}
          />
          <Button size="sm" variant="outline" onClick={() => importFileRef.current?.click()}>
            <Upload size={13} /> 或選擇 .json 檔
          </Button>
        </div>
        <textarea
          rows={4}
          value={importJsonText}
          onChange={e => setImportJsonText(e.target.value)}
          placeholder='貼上 Supabase SQL Editor 匯出的 JSON（或 Trip-WebApp 備份 JSON）...'
          className="w-full rounded-xl border border-[#c9c1af] bg-white p-3 font-mono text-xs text-slate-800 focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#ffc91a]"
        />
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            onClick={() => void handleImportJson()}
            loading={importingData}
            disabled={!importJsonText.trim()}
          >
            <Upload size={13} /> 2. 開始匯入並同步至 GitHub
          </Button>
        </div>
      </Card>

      {/* Gemini API Key（AI 助手與收據辨識） */}
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#fff3c4] text-[#9a7100]">
            <Sparkles size={16} />
          </span>
          <h2 className="font-bold text-[#111111]">AI 助手與收據辨識（Gemini API Key）</h2>
        </div>
        <p className="text-sm text-slate-500 mb-3">
          無後端模式下，「05 助手」與「收據掃描」直接從瀏覽器呼叫 Google Gemini API。金鑰僅保存於此裝置的本機儲存空間。
        </p>
        <div className="flex gap-2">
          <Input
            type="password"
            placeholder="AIzaSy..."
            value={geminiKey}
            onChange={e => setGeminiKey(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSaveGeminiKey()}
            className="flex-1"
          />
          <Button onClick={handleSaveGeminiKey}>
            <Check size={15} /> 儲存
          </Button>
        </div>
      </Card>

      {/* 個人顯示名稱 */}
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-4">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#fff3c4] text-[#9a7100]">
            <User size={16} />
          </span>
          <h2 className="font-bold text-[#111111]">我的顯示名稱</h2>
        </div>
        <p className="text-sm text-slate-500 mb-4">
          設定您在行程中的顯示名稱，用於支出分帳時識別付款人和分帳成員。
          加入或建立行程後，此名稱將自動成為您在該行程中的成員名稱。
        </p>
        {profileLoading ? (
          <div className="flex justify-center py-4"><Spinner /></div>
        ) : (
          <div className="flex gap-2">
            <Input
              placeholder="例如：Dicky、Alex、小明"
              value={displayNameInput}
              onChange={e => setDisplayNameInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSaveDisplayName()}
              className="flex-1"
            />
            <Button onClick={handleSaveDisplayName} loading={savingName} disabled={!displayNameInput.trim()}>
              <Check size={15} /> 儲存
            </Button>
          </div>
        )}
        {userProfile?.Display_Name && (
          <p className="text-xs text-slate-400 mt-2">
            目前名稱：<span className="font-medium text-slate-700">{userProfile.Display_Name}</span>
          </p>
        )}
      </Card>

      {/* 支出分類管理 */}
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#fff3c4] text-[#9a7100]">
            <Tag size={16} />
          </span>
          <h2 className="font-bold text-[#111111]">支出分類</h2>
        </div>
        <CategoryManager description="全域設定，所有行程共用" addButtonVariant="outline" addButtonLabel="新增分類" />
      </Card>
    </div>
  );
}
