import { useState, useEffect } from 'react';
import { Settings, User, Tag, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../api/supabaseApi';
import { CategoryManager } from '../components/CategoryManager';
import { Button, Card, Input, Spinner } from '../components/ui';

export default function SettingsPage() {
  const { userProfile, fetchUserProfile, profileLoading, fetchCategories, showToast } = useApp();

  // Display name state
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);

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

  return (
    <div className="max-w-2xl mx-auto route-enter">
      <div className="flex items-center gap-3 mb-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#111111] shadow-[0_8px_18px_rgba(17,17,17,0.16)]">
          <Settings size={20} className="text-[#ffc91a]" />
        </div>
        <div>
          <p className="portal-eyebrow text-[#9a7100]">PREFERENCES</p>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#111111]">系統設定</h1>
        </div>
      </div>

      {/* 個人顯示名稱 */}
      <Card className="p-5 mb-4">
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
