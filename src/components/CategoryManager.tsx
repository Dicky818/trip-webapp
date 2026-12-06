import { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { api, Category } from '../api/supabaseApi';
import { useApp } from '../context/AppContext';
import { Button, ConfirmDialog, Input, Modal, Spinner } from './ui';

interface CategoryManagerProps {
  /** Use bounded vertical scrolling when embedded inside a modal. */
  scrollable?: boolean;
  /** Optional subtitle shown beside the Add button. */
  description?: string;
  /** Button variant for the Add trigger. */
  addButtonVariant?: 'primary' | 'outline';
  /** Button label for the Add trigger. */
  addButtonLabel?: string;
}

export function CategoryManager({
  scrollable = false,
  description,
  addButtonVariant = 'outline',
  addButtonLabel = '新增分類',
}: CategoryManagerProps) {
  const { categories, categoriesLoading, fetchCategories, showToast } = useApp();

  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCat, setNewCat] = useState({ Main_Category: '', Sub_Category: '' });
  const [addingCat, setAddingCat] = useState(false);
  const [deleteCategory, setDeleteCategory] = useState<Category | null>(null);
  const [deletingCat, setDeletingCat] = useState(false);

  const categoryGroups = useMemo(() => {
    const activeCategories = categories.filter(c => String(c.Is_Active).toUpperCase() === 'TRUE');
    const groups: Record<string, Category[]> = {};
    activeCategories.forEach(cat => {
      if (!groups[cat.Main_Category]) groups[cat.Main_Category] = [];
      groups[cat.Main_Category].push(cat);
    });
    return groups;
  }, [categories]);

  const handleAddCategory = async () => {
    if (!newCat.Main_Category.trim() || !newCat.Sub_Category.trim()) {
      showToast('請填寫主分類和子分類', 'error');
      return;
    }
    setAddingCat(true);
    try {
      const createRes = await api.createCategory({
        Main_Category: newCat.Main_Category.trim(),
        Sub_Category: newCat.Sub_Category.trim(),
      });
      if (!createRes.success) throw new Error(createRes.error);
      showToast('分類已新增');
      setShowAddCategory(false);
      setNewCat({ Main_Category: '', Sub_Category: '' });
      await fetchCategories();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '新增失敗', 'error');
    } finally {
      setAddingCat(false);
    }
  };

  const handleDeactivateCategory = async () => {
    if (!deleteCategory) return;
    setDeletingCat(true);
    try {
      const deactivateRes = await api.deactivateCategory(deleteCategory.Category_ID);
      if (!deactivateRes.success) throw new Error(deactivateRes.error);
      showToast('分類已停用');
      setDeleteCategory(null);
      await fetchCategories();
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : '停用失敗', 'error');
    } finally {
      setDeletingCat(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        {description ? <p className="text-sm text-slate-500">{description}</p> : <span />}
        <Button size="sm" variant={addButtonVariant} onClick={() => setShowAddCategory(true)}>
          <Plus size={14} /> {addButtonLabel}
        </Button>
      </div>

      {categoriesLoading ? (
        <div className="flex justify-center py-4"><Spinner /></div>
      ) : (
        <div className={`space-y-3 ${scrollable ? 'max-h-[50vh] overflow-y-auto' : ''}`}>
          {Object.entries(categoryGroups).map(([mainCat, subCats]) => (
            <div key={mainCat}>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">{mainCat}</p>
              <div className="flex flex-wrap gap-2">
                {subCats.map(cat => (
                  <div key={cat.Category_ID} className="flex items-center gap-1 bg-slate-100 rounded-full px-3 py-1">
                    <span className="text-sm text-slate-700">{cat.Sub_Category}</span>
                    <button
                      type="button"
                      onClick={() => setDeleteCategory(cat)}
                      aria-label={`停用 ${cat.Main_Category} / ${cat.Sub_Category}`}
                      className="text-slate-400 hover:text-red-500 transition-colors ml-1"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
          {Object.keys(categoryGroups).length === 0 && (
            <p className="text-sm text-slate-400 text-center py-3">尚無分類</p>
          )}
        </div>
      )}

      <Modal
        open={showAddCategory}
        onClose={() => setShowAddCategory(false)}
        title="新增支出分類"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowAddCategory(false)}>取消</Button>
            <Button onClick={handleAddCategory} loading={addingCat}>新增</Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Input
            label="主分類"
            required
            placeholder="例如：交通、餐飲、住宿"
            value={newCat.Main_Category}
            onChange={e => setNewCat(c => ({ ...c, Main_Category: e.target.value }))}
          />
          <Input
            label="子分類"
            required
            placeholder="例如：機票、午餐、Airbnb"
            value={newCat.Sub_Category}
            onChange={e => setNewCat(c => ({ ...c, Sub_Category: e.target.value }))}
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteCategory}
        onClose={() => setDeleteCategory(null)}
        onConfirm={handleDeactivateCategory}
        title="停用分類"
        message={`確定要停用分類「${deleteCategory?.Main_Category} / ${deleteCategory?.Sub_Category}」嗎？`}
        confirmText="確認停用"
        loading={deletingCat}
      />
    </div>
  );
}
