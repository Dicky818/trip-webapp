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
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center">
          <Settings size={20} className="text-slate-600" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">系統設定</h1>
          <p className="text-sm text-slate-500">設定個人顯示名稱和支出分類</p>
        </div>
      </div>

      {/* 個人顯示名稱 */}
      <Card className="p-5 mb-4">
        <div className="flex items-center gap-2 mb-4">
          <User size={18} className="text-blue-600" />
          <h2 className="font-semibold text-slate-900">我的顯示名稱</h2>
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
            目前名稱：<span className="font-medium text-slate-600">{userProfile.Display_Name}</span>
          </p>
        )}
      </Card>

      {/* 支出分類管理 */}
      <Card className="p-5">
        <div className="flex items-center gap-2 mb-3">
          <Tag size={18} className="text-blue-600" />
          <h2 className="font-semibold text-slate-900">支出分類</h2>
        </div>
        <CategoryManager description="全域設定，所有行程共用" addButtonVariant="outline" addButtonLabel="新增分類" />
      </Card>
    </div>
  );
}
