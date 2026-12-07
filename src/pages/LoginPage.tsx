/**
 * Design system: "編輯式旅程入口" — GitHub Private Repo & Local-First sign-in.
 */
import { useState } from 'react';
import { ArrowRight, CheckCircle2, FolderGit2, HardDrive, KeyRound, Plane, ReceiptText, Route } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { signInWithGitHub, signInLocally } = useAuth();
  const [token, setToken] = useState('');
  const [repoName, setRepoName] = useState('trip-webapp-data');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGitHubLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await signInWithGitHub(token, repoName);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'GitHub 連線失敗，請檢查 Token 與 Repo 名稱');
    } finally {
      setLoading(false);
    }
  };

  const handleLocalStart = async () => {
    setError('');
    setLoading(true);
    try {
      await signInLocally();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="route-grid flex min-h-screen items-center bg-[#f5f2e8] p-4 sm:p-8">
      <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-[#e3ddcf] bg-white shadow-[0_28px_80px_rgba(17,17,17,0.12)] lg:grid-cols-[1.1fr_0.9fr]">
        <section className="portal-pass relative overflow-hidden p-8 text-white sm:p-12 lg:p-14">
          <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#ffc91a]/20 blur-3xl" />
          <div className="relative">
            <div className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-[#f5f2e8]">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#ffc91a]"><Plane size={16} className="-rotate-12 text-[#111111]" /></span>
              旅途作戰桌
            </div>
            <p className="portal-eyebrow text-[#ffc91a]">GITHUB PRIVATE REPO · ZERO DATABASE</p>
            <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-5xl">把行程存在你自己的 GitHub 私有空間。</h1>
            <p className="mt-5 max-w-xl leading-7 text-[#f5f2e8]/70">不需租用任何資料庫，所有行程、支出與打包清單以 JSON 儲存在你的私有 Repo，自帶完整版本紀錄。</p>
            <div className="mt-10 space-y-4">
              {[
                [Route, '零資料庫、永不休眠', '資料存在自己的私有 GitHub Repo，免費且永遠掌握在自己手中。'],
                [ReceiptText, '本機秒開＋自動同步', '所有操作先寫入裝置快取再背景 Commit，流暢不卡頓。'],
                [CheckCircle2, '自帶 Git 版本歷史', '每一次行程修改都有完整 Commit 紀錄，隨時可回溯。'],
              ].map(([Icon, title, description]) => {
                const FeatureIcon = Icon as typeof Route;
                return <div key={title as string} className="flex gap-3"><FeatureIcon size={19} className="mt-0.5 shrink-0 text-[#ffc91a]" /><div><p className="font-semibold">{title as string}</p><p className="mt-0.5 text-sm text-[#f5f2e8]/55">{description as string}</p></div></div>;
              })}
            </div>
          </div>
        </section>

        <section className="p-8 sm:p-12 flex flex-col justify-center">
          <div className="max-w-sm mx-auto w-full">
            <p className="portal-eyebrow text-[#9a7100]">CONNECT STORAGE</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950">連結你的私有 GitHub Repo</h2>
            <p className="mt-2 text-xs leading-5 text-slate-500">
              輸入 GitHub Personal Access Token（僅存在本機瀏覽器），若 Repo 尚未建立會自動幫你建立私有 Repo。
            </p>

            <form onSubmit={handleGitHubLogin} className="mt-6 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">GitHub Personal Access Token</label>
                <div className="relative">
                  <KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={token}
                    onChange={e => setToken(e.target.value)}
                    placeholder="ghp_... 或 github_pat_..."
                    className="w-full rounded-xl border border-[#c9c1af] bg-white pl-9 pr-3 py-2.5 text-sm focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#ffc91a]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">私有 Repo 名稱（或 owner/repo）</label>
                <div className="relative">
                  <FolderGit2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={repoName}
                    onChange={e => setRepoName(e.target.value)}
                    placeholder="trip-webapp-data"
                    className="w-full rounded-xl border border-[#c9c1af] bg-white pl-9 pr-3 py-2.5 text-sm focus:border-[#111111] focus:outline-none focus:ring-2 focus:ring-[#ffc91a]"
                  />
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading || !token.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#ffc91a] px-4 py-3 text-sm font-bold text-[#111111] shadow-sm transition-all hover:bg-[#f1b900] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FolderGit2 size={17} />
                {loading ? '正在驗證並連結 Repo…' : <><span>連結 GitHub 私有儲存庫</span><ArrowRight size={16} /></>}
              </button>
            </form>

            <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-slate-200" />
              <span>或</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <button
              type="button"
              onClick={() => void handleLocalStart()}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#e3ddcf] bg-[#faf8f2] px-4 py-2.5 text-xs font-bold text-[#111111] transition-colors hover:bg-[#f5f2e8]"
            >
              <HardDrive size={15} className="text-[#9a7100]" />
              暫不連結 GitHub，先使用本機瀏覽器儲存
            </button>

            <details className="mt-5 rounded-xl border border-[#e3ddcf] bg-[#faf8f2] p-3 text-xs text-slate-600">
              <summary className="cursor-pointer font-bold text-[#111111]">如何取得 GitHub Token？（30 秒完成）</summary>
              <ol className="mt-2 list-inside list-decimal space-y-1 leading-5">
                <li>前往 GitHub → <strong>Settings → Developer settings → Personal access tokens → Tokens (classic)</strong>（或 Fine-grained）。</li>
                <li>勾選 <strong>repo</strong> 權限（或 Fine-grained 開放 Repository 的 <strong>Contents: Read and write</strong> 與 <strong>Administration: Read and write</strong>）。</li>
                <li>複製產生的 Token 貼到上方即可，若 Repo 不存在會自動建立為 <strong>Private</strong>。</li>
              </ol>
            </details>
          </div>
        </section>
      </div>
    </div>
  );
}
