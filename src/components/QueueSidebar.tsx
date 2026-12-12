import { AlertTriangle, Search } from 'lucide-react';
import { AgentDecision, CalculationResult } from '../types';
import { formatInr } from '../utils/format';

export type QueueFilter =
  | 'all'
  | 'needs_review'
  | 'compassionate'
  | 'partial_payment'
  | 'duplicates'
  | 'partial_trip';

interface QueueSidebarProps {
  items: { result: CalculationResult; decision: AgentDecision }[];
  selectedId: string;
  onSelect: (requestId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filter: QueueFilter;
  onFilterChange: (f: QueueFilter) => void;
}

const FILTERS: { id: QueueFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'needs_review', label: 'Policy Review' },
  { id: 'compassionate', label: 'Compassionate' },
  { id: 'partial_payment', label: 'Advance Paid' },
  { id: 'partial_trip', label: 'Partial Trip' },
  { id: 'duplicates', label: 'Duplicates' },
];

const STATUS_LABELS: Record<AgentDecision['workflowStatus'], string> = {
  pending_review: 'Pending review',
  awaiting_supplier: 'Awaiting supplier',
  approved_refund: 'Refund approved',
  credit_note_issued: 'Credit note issued',
  closed_duplicate: 'Closed duplicate',
};

export function QueueSidebar({
  items,
  selectedId,
  onSelect,
  searchQuery,
  onSearchChange,
  filter,
  onFilterChange,
}: QueueSidebarProps) {
  return (
    <aside className="w-full lg:w-88 xl:w-96 shrink-0 bg-white border border-slate-200 rounded-lg flex flex-col overflow-hidden lg:h-[calc(100vh-7rem)]">
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Cancellation Queue
          </h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {items.length} requests
          </span>
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search ID, booking, destination..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => onFilterChange(f.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {items.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No cancellation requests match your filter.
          </div>
        ) : (
          items.map(({ result, decision }) => {
            const isSelected = result.request.request_id === selectedId;
            const flags: string[] = [];
            if (result.hasUnresolvedPolicy) flags.push('Policy review');
            if (result.duplicateOfRequestIds.length > 0) flags.push('Duplicate');
            if (result.isMidTrip) flags.push('Mid-trip');
            if (result.isPartialPayment) flags.push('Advance only');
            if (result.reasonAnalysis.compassionateEligible) flags.push(result.reasonAnalysis.label.split(' / ')[0]);

            const displayAmount =
              decision.settlementChoice === 'credit_note'
                ? result.creditNoteFinalValueInr
                : result.cashFinalSettlementInr;

            return (
              <button
                key={result.request.request_id}
                type="button"
                onClick={() => onSelect(result.request.request_id)}
                className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600 ${
                  isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {result.request.request_id}
                    </span>
                    <span className="text-xs text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-xs text-slate-600 truncate">
                      {result.booking.booking_id}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                      displayAmount < 0 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {formatInr(displayAmount)}
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="truncate">
                    {result.booking.customer} · {result.booking.destination} ·{' '}
                    {result.isFullTripCancel ? 'Full trip' : 'Partial'}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">
                    {result.request.requested_at_ist.split(' ')[0]}
                  </span>
                </div>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-500 truncate">
                    {STATUS_LABELS[decision.workflowStatus]}
                  </span>
                  {flags.length > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-amber-800 shrink-0">
                      <AlertTriangle className="w-3 h-3 text-amber-600" aria-hidden="true" />
                      {flags.slice(0, 2).join(' · ')}
                    </span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
