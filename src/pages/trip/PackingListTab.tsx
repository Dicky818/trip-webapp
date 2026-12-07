import { useState, useEffect, useMemo } from 'react';
import { CheckSquare, Square, Plus, Trash2, ChevronDown, ChevronRight, Package, Cloud, CloudOff, Edit2, Check, X, RotateCcw, Sparkles } from 'lucide-react';
import { api, PackingItem, Trip } from '../../api/supabaseApi';
import { Button, Input, EmptyState, DropdownMenu } from '../../components/ui';
import { useApp } from '../../context/AppContext';

const PACKING_CATEGORIES = ['證件與文件', '衣物', '冬季／滑雪', '自駕必備', '電子產品', '盥洗用品', '藥品與健康', '其他'] as const;

const PACKING_TEMPLATES: Record<string, { label: string; emoji: string; items: Record<string, string[]> }> = {
  basic: {
    label: '基本必備清單',
    emoji: '📦',
    items: {
      '證件與文件': ['護照', '身份證', '機票確認信', '酒店確認信', '旅遊保險', '信用卡／現金'],
      '衣物': ['上衣', '褲子', '內衣褲', '襪子', '外套', '睡衣'],
      '電子產品': ['手機充電器', '行動電源', '轉接插頭', '耳機', '充電線'],
      '盥洗用品': ['牙刷牙膏', '洗面乳', '護膚品', '毛巾'],
      '藥品與健康': ['常備藥物', '暈車藥', 'OK繃', '口罩'],
      '其他': ['雨傘', '水壺', '購物袋'],
    },
  },
  winter_ski: {
    label: '冬季／滑雪裝備',
    emoji: '❄️',
    items: {
      '冬季／滑雪': ['發熱衣／保暖底層', '羽絨／防風外套', '防水滑雪手套', '雪靴／防滑冰爪', '毛帽與圍脖', '滑雪護目鏡', '厚羊毛襪', '暖暖包', '護唇膏與保濕乳液'],
    },
  },
  self_drive: {
    label: '海外自駕必備',
    emoji: '🚗',
    items: {
      '自駕必備': ['國際駕照（IDP）', '本國正本駕照', '租車確認單', '車用手機支架', '車用充電器／USB線', '太陽眼鏡（防雪地反光）', '零錢包（過路費／停車）'],
    },
  },
  beach: {
    label: '海島／夏季裝備',
    emoji: '🏖️',
    items: {
      '衣物': ['泳衣', '拖鞋／涼鞋', '遮陽帽', '太陽眼鏡'],
      '盥洗用品': ['高係數防曬乳', '蘆薈鎮靜凝膠'],
      '其他': ['防水手機袋', '快乾毛巾'],
    },
  },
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
  const { showToast } = useApp();
  const storageKey = `packing_${trip.Trip_ID}`;

  const [items, setItems] = useState<PackingItem[]>(() => readLocalPacking(storageKey));
  const [cloudSynced, setCloudSynced] = useState(false);

  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(new Set());
  const [showAddItem, setShowAddItem] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState<string>('其他');
  const [filterMode, setFilterMode] = useState<'all' | 'unpacked'>('all');

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState<string>('其他');

  // Undo last deleted item
  const [deletedItem, setDeletedItem] = useState<PackingItem | null>(null);

  // Load from Supabase cloud table when available; gracefully fall back to localStorage offline
  useEffect(() => {
    let cancelled = false;
    setItems(readLocalPacking(storageKey));
    setCloudSynced(false);
    setDeletedItem(null);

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
    const order = PACKING_CATEGORIES as readonly string[];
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
    const target = items.find(i => i.id === id) || null;
    setItems(prev => prev.filter(i => i.id !== id));
    setDeletedItem(target);
    if (cloudSynced) {
      void api.deletePackingItem(id);
    }
  };

  const undoDelete = async () => {
    if (!deletedItem) return;
    const itemToRestore = deletedItem;
    setDeletedItem(null);
    if (cloudSynced) {
      const res = await api.createPackingItem(trip.Trip_ID, {
        name: itemToRestore.name,
        category: itemToRestore.category,
        checked: itemToRestore.checked,
      });
      if (res.success) {
        setItems(prev => [...prev, res.data]);
        showToast(`已復原「${itemToRestore.name}」`);
        return;
      }
    }
    setItems(prev => [...prev, itemToRestore]);
    showToast(`已復原「${itemToRestore.name}」`);
  };

  const startEdit = (item: PackingItem) => {
    setEditingId(item.id);
    setEditName(item.name);
    setEditCategory(item.category);
  };

  const commitEdit = () => {
    if (!editingId) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      showToast('物品名稱不能留空', 'error');
      return;
    }
    setItems(prev => prev.map(i => (i.id === editingId ? { ...i, name: trimmed, category: editCategory } : i)));
    if (cloudSynced) {
      void api.updatePackingItem(editingId, { name: trimmed, category: editCategory });
    }
    setEditingId(null);
    showToast('已更新物品');
  };

  const resetAllChecked = () => {
    const checkedIds = items.filter(i => i.checked).map(i => i.id);
    if (checkedIds.length === 0) return;
    setItems(prev => prev.map(i => ({ ...i, checked: false })));
    if (cloudSynced) {
      checkedIds.forEach(id => { void api.updatePackingItem(id, { checked: false }); });
    }
    showToast('已重置全部項目為未打包');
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

  const loadTemplate = async (templateKey: string) => {
    const template = PACKING_TEMPLATES[templateKey];
    if (!template) return;
    const missing: Array<{ name: string; category: string; checked: boolean }> = [];
    Object.entries(template.items).forEach(([cat, names]) => {
      names.forEach(name => {
        if (!items.some(i => i.name === name && i.category === cat)) {
          missing.push({ name, category: cat, checked: false });
        }
      });
    });
    if (missing.length === 0) {
      showToast(`「${template.label}」的項目皆已存在`, 'info');
      return;
    }

    if (cloudSynced) {
      const res = await api.bulkCreatePackingItems(trip.Trip_ID, missing);
      if (res.success) {
        setItems(prev => [...prev, ...res.data]);
        showToast(`已載入 ${res.data.length} 項「${template.label}」`);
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
    showToast(`已載入 ${missing.length} 項「${template.label}」`);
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

      {/* Undo banner for accidental deletion */}
      {deletedItem && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[#f3cf59] bg-[#fff8df] px-3.5 py-2.5 text-xs text-[#4d3900]">
          <span>已刪除「<strong className="text-[#111111]">{deletedItem.name}</strong>」</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void undoDelete()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#111111] px-2.5 py-1 font-bold text-[#ffc91a] hover:bg-[#252525]"
            >
              <RotateCcw size={12} /> 復原
            </button>
            <button type="button" onClick={() => setDeletedItem(null)} className="text-slate-400 hover:text-slate-700" aria-label="關閉提示">
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Actions & Filter */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex gap-2 flex-wrap items-center">
          <Button size="sm" onClick={() => setShowAddItem(true)}>
            <Plus size={14} /> 新增物品
          </Button>
          <DropdownMenu
            trigger={<><Sparkles size={13} className="text-[#9a7100]" /> 套用範本</>}
            triggerClassName="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#e3ddcf] bg-white px-3 py-1.5 text-xs font-bold text-[#111111] transition-colors hover:bg-[#faf8f2]"
            menuClassName="w-48"
          >
            {(close) => (
              <>
                {Object.entries(PACKING_TEMPLATES).map(([key, tpl]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => { close(); void loadTemplate(key); }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-[#f5f2e8]"
                  >
                    <span>{tpl.emoji}</span>
                    <span>{tpl.label}</span>
                  </button>
                ))}
                {checkedItems > 0 && (
                  <>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => { close(); resetAllChecked(); }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-amber-700 hover:bg-amber-50"
                    >
                      <RotateCcw size={13} /> 全部重置為未打包
                    </button>
                  </>
                )}
              </>
            )}
          </DropdownMenu>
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
              label="物品名稱（可含數量，如：保暖襪 x5）"
              placeholder="例如：充電線"
              value={newItemName}
              onChange={e => setNewItemName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void addItem(); }}
            />
          </div>
          <div className="sm:w-36">
            <label className="text-sm font-medium text-slate-700 block mb-1">分類</label>
            <select
              value={newItemCategory}
              onChange={e => setNewItemCategory(e.target.value)}
              className="w-full rounded-lg border border-[#c9c1af] px-2.5 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#111111]"
            >
              {PACKING_CATEGORIES.map(cat => (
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
          description="選擇下方情境範本快速建立，或手動新增個人與團體裝備"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" onClick={() => void loadTemplate('basic')}>📦 基本必備</Button>
              <Button size="sm" variant="outline" onClick={() => void loadTemplate('winter_ski')}>❄️ 冬季／滑雪</Button>
              <Button size="sm" variant="outline" onClick={() => void loadTemplate('self_drive')}>🚗 自駕必備</Button>
            </div>
          }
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
                        className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-[#faf8f2] transition-colors group"
                      >
                        {editingId === item.id ? (
                          <div className="flex flex-1 flex-wrap items-center gap-2">
                            <input
                              value={editName}
                              onChange={e => setEditName(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') commitEdit();
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="h-8 flex-1 min-w-[140px] rounded-lg border border-[#c9c1af] bg-white px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#111111]"
                              autoFocus
                            />
                            <select
                              value={editCategory}
                              onChange={e => setEditCategory(e.target.value)}
                              className="h-8 rounded-lg border border-[#c9c1af] bg-white px-2 text-xs"
                            >
                              {PACKING_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                            <button type="button" onClick={commitEdit} className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50" aria-label="儲存修改"><Check size={15} /></button>
                            <button type="button" onClick={() => setEditingId(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="取消修改"><X size={15} /></button>
                          </div>
                        ) : (
                          <>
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
                            <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => startEdit(item)}
                                aria-label={`編輯 ${item.name}`}
                                className="p-2 text-slate-400 hover:text-[#111111]"
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteItem(item.id)}
                                aria-label={`刪除 ${item.name}`}
                                className="p-2 text-slate-400 hover:text-red-500"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </>
                        )}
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
