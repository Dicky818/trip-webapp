import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CheckCircle2, Circle, Edit2, GripVertical, MoreHorizontal, Trash2 } from 'lucide-react';
import type { Expense, Trip } from '../../../types/trip';
import { DropdownMenu, Spinner } from '../../../components/ui';

interface SortableExpenseItemProps {
  exp: Expense;
  trip: Trip;
  isSettled: boolean;
  settlingExpenseId: string | null;
  isRecentlySaved: boolean;
  onToggleSettled: (exp: Expense) => void;
  onEdit: (exp: Expense) => void;
  onDelete: (exp: Expense) => void;
}

export function SortableExpenseItem({
  exp,
  trip,
  isSettled,
  settlingExpenseId,
  isRecentlySaved,
  onToggleSettled,
  onEdit,
  onDelete,
}: SortableExpenseItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: exp.Expense_ID });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 };

  return (
    <div
      ref={setNodeRef}
      id={`expense-${exp.Expense_ID}`}
      style={style}
      className={`flex items-start gap-2 rounded-xl border p-3 scroll-mt-28 transition-[border-color,background-color,box-shadow,transform] duration-200 ${
        isRecentlySaved
          ? 'bg-[#fff8df] border-[#ffc91a] ring-4 ring-[#ffc91a]/25 shadow-sm'
          : isSettled
            ? 'bg-slate-50 border-slate-100 opacity-60'
            : 'bg-white border-[#e3ddcf] hover:border-[#c9c1af]'
      }`}
    >
      {/* Drag handle */}
      <button
        {...attributes}
        {...listeners}
        className="drag-handle p-1 text-slate-300 hover:text-slate-500 flex-shrink-0 mt-0.5 cursor-grab active:cursor-grabbing touch-none"
      >
        <GripVertical size={15} />
      </button>

      {/* Settled toggle */}
      <button onClick={() => onToggleSettled(exp)} className="mt-0.5 flex-shrink-0" aria-label={isSettled ? '標記為未結清' : '標記為已結清'}>
        {settlingExpenseId === exp.Expense_ID
          ? <Spinner size="sm" />
          : isSettled
            ? <CheckCircle2 size={18} className="text-emerald-500" />
            : <Circle size={18} className="text-slate-300" />}
      </button>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-sm font-semibold ${isSettled ? 'line-through text-slate-400' : 'text-slate-900'}`}>
            {exp.Main_Category}{exp.Sub_Category ? ` / ${exp.Sub_Category}` : ''}
          </span>
          {exp.Note && <span className="text-xs text-slate-400 truncate">{exp.Note}</span>}
        </div>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="text-xs text-slate-400">付款：{exp.Payer}</span>
          {exp.Splitters && <span className="text-xs text-slate-400">分帳：{exp.Splitters}</span>}
        </div>
      </div>

      {/* Amount + actions */}
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <div className="text-right">
          <p className="text-sm font-bold text-slate-900">
            {trip.Base_Currency} {parseFloat(String(exp.Base_Amount || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          {exp.Currency !== trip.Base_Currency && (
            <p className="text-xs text-slate-400">{exp.Currency} {parseFloat(String(exp.Original_Amount || 0)).toLocaleString()}</p>
          )}
        </div>
        <DropdownMenu
          trigger={<MoreHorizontal size={15} />}
          triggerAriaLabel="更多支出操作"
          triggerClassName="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-[#f5f2e8] hover:text-[#111111]"
          menuClassName="min-w-28"
        >
          {(close) => (
            <>
              <button
                type="button"
                onClick={() => { close(); onEdit(exp); }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-[#f5f2e8] hover:text-[#111111]"
              >
                <Edit2 size={14} /> 編輯
              </button>
              <button
                type="button"
                onClick={() => { close(); onDelete(exp); }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 size={14} /> 刪除
              </button>
            </>
          )}
        </DropdownMenu>
      </div>
    </div>
  );
}
