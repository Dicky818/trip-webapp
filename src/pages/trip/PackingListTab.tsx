import { useState, useEffect, useMemo } from 'react';
import { CheckSquare, Square, Plus, Trash2, ChevronDown, ChevronRight, Package, Cloud, CloudOff } from 'lucide-react';
import { api, PackingItem, Trip } from '../../api/supabaseApi';
import { Button, Input, EmptyState } from '../../components/ui';

const DEFAULT_CATEGORIES: Record<string, string[]> = {
  '證件與文件': ['護照', '身份證', '機票列印', '酒店確認信', '旅遊保險', '簽證'],
  '衣物': ['上衣', '褲子', '內衣褲', '襪子', '外套', '睡衣', '泳衣'],
  '電子產品': ['手機充電器', '行動電源', '轉接插頭', '耳機', '相機'],
  '盥洗用品': ['牙刷牙膏', '洗面乳', '防曬乳', '護膚品', '毛巾'],
  '藥品與健康': ['常備藥物', '暈車藥', 'OK繃', '口罩'],
  '其他': ['雨傘', '水壺', '零食', '筆記本'],
};

interface Props { trip: Trip; }

function readLocalPacking(storageKey: string): PackingItem[] {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return JSON.parse(saved);
  } catch {
    // Ignore malformed localStorage cache
  }
  return [];
}

export default function PackingListTab({ trip }: Props) {
  const storageKey = `packing_${trip.Trip_ID}`;

  const [items, setItems] = useState<PackingItem[]>(() => readLocalPacking(storageKey));
  const [cloudSynced, setCloudSynced] = useState(false);

  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(new Set());
  const [showAddItem, setShowAddItem] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('其他');
  const [filterMode, setFilterMode] = useState<'all' | 'unpacked'>('all');

  // Load from Supabase cloud table when available; gracefully fall back to localStorage offline
  useEffect(() => {
    let cancelled = false;
    setItems(readLocalPacking(storageKey));
    setCloudSynced(false);

    void api.getPackingItems(trip.Trip_ID).then(async (res) => {
      if (cancelled || !res.success) return;
      setCloudSynced(true);
      if (res.data.length > 0) {
        setItems(res.data);
        return;
      }
      // One-time migration: push existing local items to cloud if cloud list is empty
      const localItems = readLocalPacking(storageKey);
      if (localItems.length > 0) {
        const migrated = await api.bulkCreatePackingItems(
          trip.Trip_ID,
          localItems.map(item => ({ name: item.name, category: item.category, checked: item.checked })),
        );
        if (!cancelled && migrated.success && migrated.data.length > 0) {
          setItems(migrated.data);
        }
      }
    });

    return () => { cancelled = true; };
  }, [trip.Trip_ID, storageKey]);

  // Always keep localStorage mirror for instant offline access
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items, storageKey]);

  const visibleItems = useMemo(
    () => (filterMode === 'unpacked' ? items.filter(i => !i.checked) : items),
    [items, filterMode],
  );

  // Group items by category
  const grouped = useMemo(() => {
    const map: Record<string, PackingItem[]> = {};
    visibleItems.forEach(item => {
      if (!map[item.category]) map[item.category] = [];
      map[item.category].push(item);
    });
    return map;
  }, [visibleItems]);

  const categories = Object.keys(grouped).sort((a, b) => {
    const order = Object.keys(DEFAULT_CATEGORIES);
    return (order.indexOf(a) === -1 ? 999 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 999 : order.indexOf(b));
  });

  // Progress
  const totalItems = items.length;
  const checkedItems = items.filter(i => i.checked).length;
  const unpackedCount = totalItems - checkedItems;
  const progress = totalItems > 0 ? Math.round((checkedItems / totalItems) * 100) : 0;

  const toggleItem = (id: string) => {
    const target = items.find(i => i.id === id);
    if (!target) return;
    const nextChecked = !target.checked;
    setItems(prev => prev.map(i => (i.id === id ? { ...i, checked: nextChecked } : i)));
    if (cloudSynced) {
      void api.updatePackingItem(id, { checked: nextChecked });
    }
  };

  const deleteItem = (id: string) => {
    setItems(prev => prev.filter(i => i.id !== id));
    if (cloudSynced) {
      void api.deletePackingItem(id);
    }
  };

  const addItem = async () => {
    const trimmed = newItemName.trim();
    if (!trimmed) return;
    setNewItemName('');
    setShowAddItem(false);

    if (cloudSynced) {
      const res = await api.createPackingItem(trip.Trip_ID, { name: trimmed, category: newItemCategory, checked: false });
      if (res.success) {
        setItems(prev => [...prev, res.data]);
        return;
      }
    }

    setItems(prev => [...prev, {
      id: Date.now().toString() + Math.random().toString(36).slice(2),
      name: trimmed,
      checked: false,
      category: newItemCategory,
    }]);
  };

  const loadDefaults = async () => {
    const missing: Array<{ name: string; category: string; checked: boolean }> = [];
    Object.entries(DEFAULT_CATEGORIES).forEach(([cat, names]) => {
      names.forEach(name => {
        if (!items.some(i => i.name === name && i.category === cat)) {
          missing.push({ name, category: cat, checked: false });
        }
      });
    });
    if (missing.length === 0) return;

    if (cloudSynced) {
      const res = await api.bulkCreatePackingItems(trip.Trip_ID, missing);
      if (res.success) {
        setItems(prev => [...prev, ...res.data]);
        return;
      }
    }

    setItems(prev => [
      ...prev,
      ...missing.map(item => ({
        id: Date.now().toString() + Math.random().toString(36).slice(2) + item.name,
        ...item,
      })),
    ]);
  };

  const toggleCategory = (cat: string) => {
    setCollapsedCategories(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat); else next.add(cat);
      return next;
    });
  };

  return (
    <div className="p-5 space-y-4">
      {/* Progress Header (Ink Black + Journey Yellow) */}
      <div className="portal-pass relative overflow-hidden rounded-2xl p-4 sm:p-5 text-white">
        <div className="absolute inset-0 route-grid opacity-35" />
        <div className="relative">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Package size={18} className="text-[#ffc91a]" />
              <span className="text-sm font-bold text-white">行李準備進度</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-[#f5f2e8]/80">
                {cloudSynced ? <><Cloud size={11} className="text-[#ffc91a]" /> 雲端同步</> : <><CloudOff size={11} /> 本機保存</>}
              </span>
            </div>
            <span className="text-sm font-extrabold text-[#ffc91a]">{progress}%</span>
          </div>
          <div className="w-full h-2.5 bg-white/15 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#ffc91a] rounded-full transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs text-[#f5f2e8]/70 mt-2">
            已確認 {checkedItems} / {totalItems} 項物品{unpackedCount > 0 ? ` · 尚餘 ${unpackedCount} 項未打包` : totalItems > 0 ? ' · 全部準備完成！' : ''}
          </p>
        </div>
      </div>

      {/* Actions & Filter */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex gap-2 flex-wrap">
          <Button size="sm" variant="outline" onClick={() => setShowAddItem(true)}>
            <Plus size={14} /> 新增物品
          </Button>
          {items.length === 0 && (
            <Button size="sm" onClick={() => void loadDefaults()}>
              <Package size={14} /> 載入預設清單
            </Button>
          )}
          {items.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => void loadDefaults()}>
              補充預設項目
            </Button>
          )}
        </div>
        {items.length > 0 && (
          <div className="inline-flex rounded-xl border border-[#e3ddcf] bg-[#faf8f2] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`rounded-lg px-2.5 py-1 transition-colors ${filterMode === 'all' ? 'bg-[#111111] text-[#ffc91a]' : 'text-slate-600 hover:text-[#111111]'}`}
            >
              全部 ({totalItems})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('unpacked')}
              className={`rounded-lg px-2.5 py-1 transition-colors ${filterMode === 'unpacked' ? 'bg-[#111111] text-[#ffc91a]' : 'text-slate-600 hover:text-[#111111]'}`}
            >
              未打包 ({unpackedCount})
            </button>
          </div>
        )}
      </div>

      {/* Add Item Inline */}
      {showAddItem && (
        <div className="flex flex-col sm:flex-row gap-2 sm:items-end bg-[#faf8f2] rounded-xl p-3 border border-[#e3ddcf]">
          <div className="flex-1">
            <Input
              label="物品名稱"
              placeholder="例如：充電線"
              value={newItemName}
              onChange={e => setNewItemName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void addItem(); }}
            />
          </div>
          <div className="sm:w-32">
            <label className="text-sm font-medium text-slate-700 block mb-1">分類</label>
            <select
              value={newItemCategory}
              onChange={e => setNewItemCategory(e.target.value)}
              className="w-full rounded-lg border border-[#c9c1af] px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#111111]"
            >
              {Object.keys(DEFAULT_CATEGORIES).map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void addItem()}>新增</Button>
            <Button size="sm" variant="ghost" onClick={() => setShowAddItem(false)}>取消</Button>
          </div>
        </div>
      )}

      {/* Packing List */}
      {items.length === 0 ? (
        <EmptyState
          icon={<Package size={36} />}
          title="尚未建立打包清單"
          description="點擊「載入預設清單」快速開始，或手動新增物品"
          action={<Button onClick={() => void loadDefaults()}><Package size={15} /> 載入預設清單</Button>}
        />
      ) : visibleItems.length === 0 ? (
        <EmptyState
          icon={<CheckSquare size={32} className="text-emerald-500" />}
          title="所有物品都已打包完成！"
          description="可切換回「全部」檢視完整清單"
          action={<Button size="sm" variant="outline" onClick={() => setFilterMode('all')}>檢視全部項目</Button>}
        />
      ) : (
        <div className="space-y-3">
          {categories.map(cat => {
            const catItems = grouped[cat];
            const catChecked = catItems.filter(i => i.checked).length;
            const isCollapsed = collapsedCategories.has(cat);

            return (
              <div key={cat} className="border border-[#e3ddcf] rounded-xl overflow-hidden bg-white">
                <button
                  onClick={() => toggleCategory(cat)}
                  className="w-full flex items-center justify-between px-4 py-2.5 bg-[#faf8f2] hover:bg-[#f5f2e8] transition-colors"
                >
                  <div className="flex items-center gap-2">
                    {isCollapsed ? <ChevronRight size={15} className="text-slate-400" /> : <ChevronDown size={15} className="text-slate-400" />}
                    <span className="text-sm font-semibold text-[#111111]">{cat}</span>
                  </div>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                    catChecked === catItems.length
                      ? 'bg-[#111111] text-[#ffc91a]'
                      : 'bg-[#ece7da] text-slate-700'
                  }`}>
                    {catChecked}/{catItems.length}
                  </span>
                </button>

                {!isCollapsed && (
                  <div className="divide-y divide-slate-100">
                    {catItems.map(item => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between px-4 py-2.5 hover:bg-[#faf8f2] transition-colors group"
                      >
                        <button
                          onClick={() => toggleItem(item.id)}
                          className="flex items-center gap-3 flex-1 text-left min-h-9"
                        >
                          {item.checked ? (
                            <CheckSquare size={18} className="text-[#111111] flex-shrink-0" />
                          ) : (
                            <Square size={18} className="text-[#c9c1af] flex-shrink-0" />
                          )}
                          <span className={`text-sm ${item.checked ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                            {item.name}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteItem(item.id)}
                          aria-label={`刪除 ${item.name}`}
                          className="p-2 text-slate-400 hover:text-red-500 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 transition-all"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
