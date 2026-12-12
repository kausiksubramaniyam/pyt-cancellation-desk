import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  RotateCcw,
} from 'lucide-react';
import {
  AgentDecision,
  CalculationResult,
  ComponentEvaluation,
  RequestWorkflowStatus,
} from '../types';
import { buildCustomerExplanation, formatInr } from '../utils/format';

interface RequestWorkbenchProps {
  result: CalculationResult;
  decision: AgentDecision;
  onUpdateDecision: (patch: Partial<AgentDecision>) => void;
  onSetComponentOverride: (
    componentId: string,
    override: { chargeInr: number; note: string } | null
  ) => void;
  onSelectRequest: (requestId: string) => void;
}

const STATUS_OPTIONS: { value: RequestWorkflowStatus; label: string }[] = [
  { value: 'pending_review', label: 'Pending review' },
  { value: 'awaiting_supplier', label: 'Awaiting supplier confirmation' },
  { value: 'approved_refund', label: 'Approved for cash refund' },
  { value: 'credit_note_issued', label: 'Credit note issued' },
  { value: 'closed_duplicate', label: 'Closed (duplicate)' },
];

export function RequestWorkbench({
  result,
  decision,
  onUpdateDecision,
  onSetComponentOverride,
  onSelectRequest,
}: RequestWorkbenchProps) {
  const [expandedCompId, setExpandedCompId] = useState<string | null>(null);
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [overrideInput, setOverrideInput] = useState<string>('');
  const [overrideNote, setOverrideNote] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const { booking, request, reasonAnalysis } = result;
  const explanationText = buildCustomerExplanation(result, decision);

  const handleOpenOverride = (ev: ComponentEvaluation) => {
    setEditingCompId(ev.component.component_id);
    setOverrideInput(String(ev.effectiveChargeInr));
    setOverrideNote(ev.overrideNote ?? '');
  };

  const handleSaveOverride = (componentId: string) => {
    const parsed = Number(overrideInput);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onSetComponentOverride(componentId, {
      chargeInr: Math.round(parsed),
      note: overrideNote.trim() || 'Manual supplier confirmation',
    });
    setEditingCompId(null);
  };

  const handleCopyExplanation = async () => {
    try {
      await navigator.clipboard.writeText(explanationText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex-1 min-w-0 space-y-5">
      {/* Header & Status Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900">
                {request.request_id}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-700">
                {booking.booking_id}
              </span>
              <span aria-hidden="true">·</span>
              <span>{booking.destination}</span>
              <span aria-hidden="true">·</span>
              <span>
                {booking.travellers} traveller{booking.travellers > 1 ? 's' : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Trip {booking.departure_date} to {booking.return_date}
              </span>
            </div>

            <h1 className="text-xl font-bold text-slate-900">
              {booking.customer} —{' '}
              {result.isFullTripCancel
                ? 'Full Trip Cancellation'
                : `Partial Cancellation (${result.cancelledComponentsCount} item${result.cancelledComponentsCount === 1 ? '' : 's'})`}
            </h1>

            <div className="text-xs text-slate-600">
              Requested{' '}
              <span className="font-mono font-medium text-slate-900">
                {request.requested_at_ist} IST
              </span>
              <span className="mx-2 text-slate-300" aria-hidden="true">
                |
              </span>
              Booked{' '}
              <span className="font-mono text-slate-700">
                {booking.booking_date}
              </span>
              <span className="mx-2 text-slate-300" aria-hidden="true">
                |
              </span>
              Trip value{' '}
              <span className="font-mono font-medium text-slate-900">
                {formatInr(booking.total_value_inr)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <label className="text-xs font-medium text-slate-600">
              Status
              <select
                value={decision.workflowStatus}
                onChange={(e) =>
                  onUpdateDecision({
                    workflowStatus: e.target.value as RequestWorkflowStatus,
                  })
                }
                className="ml-2 px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Customer Reason & Compassionate Guidance */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-500">
              Customer reason ·{' '}
              <span
                className={
                  reasonAnalysis.compassionateEligible
                    ? 'text-amber-800 font-semibold'
                    : 'text-slate-700'
                }
              >
                {reasonAnalysis.label}
              </span>
            </div>
            <p className="text-sm text-slate-900">“{request.reason}”</p>
            <p className="text-xs text-slate-600 max-w-3xl">
              {reasonAnalysis.guidance}
            </p>
          </div>
        </div>

        {/* Operational Alerts */}
        {(result.duplicateOfRequestIds.length > 0 ||
          result.hasUnresolvedPolicy ||
          result.isMidTrip ||
          result.isPartialPayment ||
          result.fxWarnings.length > 0) && (
          <div className="mt-4 pt-4 border-t border-slate-100 space-y-2">
            {result.duplicateOfRequestIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-900">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>
                    <strong>Possible duplicate request:</strong> Matches{' '}
                    {result.duplicateOfRequestIds.join(', ')} for booking{' '}
                    {booking.booking_id}. Verify before processing refund.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSelectRequest(result.duplicateOfRequestIds[0])
                    }
                    className="px-2.5 py-1 font-medium bg-white border border-red-300 rounded hover:bg-red-100 cursor-pointer"
                  >
                    View {result.duplicateOfRequestIds[0]}
                  </button>
                  {decision.workflowStatus !== 'closed_duplicate' && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDecision({ workflowStatus: 'closed_duplicate' })
                      }
                      className="px-2.5 py-1 font-medium bg-red-700 text-white rounded hover:bg-red-800 cursor-pointer"
                    >
                      Mark as Duplicate
                    </button>
                  )}
                </div>
              </div>
            )}

            {result.hasUnresolvedPolicy && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>
                    Supplier policy requires manual confirmation (
                    {result.needsReviewCount} item):
                  </strong>{' '}
                  Conservative 100% penalty is assumed in totals until you
                  confirm or override the supplier charge below.
                </span>
              </div>
            )}

            {result.isMidTrip && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Mid-trip cancellation:</strong>{' '}
                  {result.alreadyUsedCount} service(s) worth{' '}
                  <span className="font-mono font-semibold">
                    {formatInr(result.valueOfAlreadyUsedServicesInr)}
                  </span>{' '}
                  have already elapsed as of {request.requested_at_ist} IST and
                  cannot be cancelled or charged a PYT cancellation fee.
                </span>
              </div>
            )}

            {result.isPartialPayment && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 bg-slate-100 border border-slate-300 rounded-md text-xs text-slate-800">
                <AlertTriangle className="w-4 h-4 text-slate-600 shrink-0" />
                <span>
                  <strong>Advance payment only:</strong> Customer has paid{' '}
                  <span className="font-mono font-semibold">
                    {formatInr(result.totalPaidInr)}
                  </span>{' '}
                  out of{' '}
                  <span className="font-mono font-semibold">
                    {formatInr(booking.total_value_inr)}
                  </span>{' '}
                  ({formatInr(result.balanceUnpaidBeforeCancelInr)} unpaid
                  balance before cancellation).
                </span>
              </div>
            )}

            {result.fxWarnings.map((warn, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-700"
              >
                <span>
                  <strong>FX rate fallback:</strong> {warn}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Settlement Comparison: Cash Refund vs Credit Note */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        {/* Cash Refund Card */}
        <div
          className={`bg-white rounded-lg p-5 border flex flex-col justify-between transition-colors ${
            decision.settlementChoice === 'refund'
              ? 'border-teal-700 ring-1 ring-teal-700'
              : 'border-slate-200'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                Option A · Cash Refund
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateDecision({ settlementChoice: 'refund' })
                }
                className={`px-3 py-1 text-xs font-medium rounded cursor-pointer transition-colors ${
                  decision.settlementChoice === 'refund'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {decision.settlementChoice === 'refund'
                  ? 'Selected'
                  : 'Select Refund'}
              </button>
            </div>

            <div className="mt-3 flex items-baseline gap-2">
              <span
                className={`font-mono text-2xl font-bold tabular-nums ${
                  result.cashFinalSettlementInr < 0
                    ? 'text-red-700'
                    : 'text-slate-900'
                }`}
              >
                {formatInr(result.cashFinalSettlementInr)}
              </span>
              <span className="text-xs text-slate-500">
                {result.cashFinalSettlementInr < 0
                  ? 'Balance payable by customer'
                  : 'Net cash refund to customer'}
              </span>
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 space-y-1 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Cancelled services value</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatInr(result.valueOfCancelledServicesInr)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Supplier charges</span>
                <span className="font-mono tabular-nums text-slate-900">
                  -{formatInr(result.supplierChargesInr)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>
                  PYT fee ({result.pytFeeCash.tierLabel})
                  {decision.waivePytFee ? ' — waived' : ''}
                </span>
                <span className="font-mono tabular-nums text-slate-900">
                  -{formatInr(result.pytFeeCash.effectiveFeeInr)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={decision.waivePytFee}
                onChange={(e) =>
                  onUpdateDecision({
                    waivePytFee: e.target.checked,
                    waiveReason:
                      e.target.checked && !decision.waiveReason
                        ? reasonAnalysis.label
                        : decision.waiveReason,
                  })
                }
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              Waive PYT fee ({formatInr(result.pytFeeCash.rawFeeInr)})
            </label>
            {decision.waivePytFee && (
              <input
                type="text"
                value={decision.waiveReason}
                onChange={(e) =>
                  onUpdateDecision({ waiveReason: e.target.value })
                }
                placeholder="Approval reason..."
                className="px-2 py-1 text-xs border border-slate-200 rounded bg-slate-50 text-slate-800 w-44"
              />
            )}
          </div>
        </div>

        {/* Credit Note Card */}
        <div
          className={`bg-white rounded-lg p-5 border flex flex-col justify-between transition-colors ${
            decision.settlementChoice === 'credit_note'
              ? 'border-teal-700 ring-1 ring-teal-700'
              : 'border-slate-200'
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-teal-800">
                Option B · 12-Month Credit Note
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateDecision({ settlementChoice: 'credit_note' })
                }
                className={`px-3 py-1 text-xs font-medium rounded cursor-pointer transition-colors ${
                  decision.settlementChoice === 'credit_note'
                    ? 'bg-teal-700 text-white'
                    : 'bg-teal-50 text-teal-800 hover:bg-teal-100'
                }`}
              >
                {decision.settlementChoice === 'credit_note'
                  ? 'Selected'
                  : 'Select Credit Note'}
              </button>
            </div>

            <div className="mt-3 flex items-baseline gap-2">
              <span
                className={`font-mono text-2xl font-bold tabular-nums ${
                  result.creditNoteFinalValueInr < 0
                    ? 'text-red-700'
                    : 'text-teal-900'
                }`}
              >
                {formatInr(result.creditNoteFinalValueInr)}
              </span>
              <span className="text-xs text-slate-500">
                {result.creditNoteFinalValueInr < 0
                  ? 'Shortfall after supplier charges'
                  : 'Travel credit valid for 12 months'}
              </span>
            </div>

            <div className="mt-3 pt-3 border-t border-slate-100 space-y-1 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Cancelled services value</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatInr(result.valueOfCancelledServicesInr)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Supplier charges</span>
                <span className="font-mono tabular-nums text-slate-900">
                  -{formatInr(result.supplierChargesInr)}
                </span>
              </div>
              <div className="flex justify-between text-teal-800 font-medium">
                <span>PYT cancellation fee (waived)</span>
                <span className="font-mono tabular-nums">
                  ₹0 (saves {formatInr(result.creditNoteSavingsInr)})
                </span>
              </div>
            </div>
          </div>

          <p className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600">
            Always offer this option: customer saves{' '}
            <span className="font-mono font-semibold text-teal-800">
              {formatInr(result.creditNoteSavingsInr)}
            </span>{' '}
            in Pickyourtrail fees if applied toward a future trip within 12
            months.
          </p>
        </div>
      </section>

      {/* Component-by-Component Audit Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Trip Component &amp; Supplier Policy Breakdown
            </h2>
            <p className="text-xs text-slate-500">
              Click any row to inspect the verbatim supplier policy, local
              timezone check, and FX conversion formula.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {result.cancelledComponentsCount} cancelled ·{' '}
            {result.alreadyUsedCount} used · {result.retainedCount} retained
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Component &amp; Supplier</th>
                <th className="py-2.5 px-3">Service Time (Local)</th>
                <th className="py-2.5 px-3">Policy Outcome</th>
                <th className="py-2.5 px-3 text-right">Sell Price</th>
                <th className="py-2.5 px-3 text-right">Supplier Charge</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {result.componentEvaluations.map((ev) => {
                const isExpanded =
                  expandedCompId === ev.component.component_id;
                const isEditing = editingCompId === ev.component.component_id;

                const statusTextClass =
                  ev.status === 'needs_review' && !ev.isOverridden
                    ? 'text-amber-800 font-semibold'
                    : ev.status === 'free'
                    ? 'text-emerald-700 font-medium'
                    : ev.status === 'already_used'
                    ? 'text-slate-500 font-medium'
                    : ev.status === 'not_cancelled'
                    ? 'text-slate-400'
                    : ev.status === 'partial_penalty'
                    ? 'text-amber-800 font-medium'
                    : 'text-red-700 font-medium';

                return (
                  <FragmentRow
                    key={ev.component.component_id}
                    ev={ev}
                    statusTextClass={statusTextClass}
                    isExpanded={isExpanded}
                    isEditing={isEditing}
                    overrideInput={overrideInput}
                    overrideNote={overrideNote}
                    onToggleExpand={() =>
                      setExpandedCompId(
                        isExpanded ? null : ev.component.component_id
                      )
                    }
                    onOpenOverride={() => handleOpenOverride(ev)}
                    onCancelOverride={() => setEditingCompId(null)}
                    onOverrideInputChange={setOverrideInput}
                    onOverrideNoteChange={setOverrideNote}
                    onSaveOverride={() =>
                      handleSaveOverride(ev.component.component_id)
                    }
                    onResetOverride={() => {
                      onSetComponentOverride(ev.component.component_id, null);
                      setEditingCompId(null);
                    }}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Payment Reconciliation & Customer Explanation */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Payment & Math Reconciliation */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Payment Reconciliation
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Audit trail from customer payments to final settlement.
            </p>

            <div className="mt-4 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Total booked trip value</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {formatInr(booking.total_value_inr)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Total paid by customer</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {formatInr(result.totalPaidInr)}
                </span>
              </div>
              {result.valueOfRetainedServicesInr > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Less: Retained trip services</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    -{formatInr(result.valueOfRetainedServicesInr)}
                  </span>
                </div>
              )}
              {result.valueOfAlreadyUsedServicesInr > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Less: Already used services</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    -{formatInr(result.valueOfAlreadyUsedServicesInr)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Less: Supplier cancellation charges</span>
                <span className="font-mono tabular-nums text-slate-900">
                  -{formatInr(result.supplierChargesInr)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>
                  Less: PYT fee (
                  {decision.settlementChoice === 'credit_note'
                    ? 'waived on credit note'
                    : decision.waivePytFee
                    ? 'waived'
                    : `${result.pytFeeCash.ratePercent}%`}
                  )
                </span>
                <span className="font-mono tabular-nums text-slate-900">
                  -
                  {formatInr(
                    decision.settlementChoice === 'credit_note'
                      ? 0
                      : result.pytFeeCash.effectiveFeeInr
                  )}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-semibold text-slate-900">
                <span>
                  {decision.settlementChoice === 'credit_note'
                    ? 'Net Credit Note'
                    : 'Net Cash Settlement'}
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    (decision.settlementChoice === 'credit_note'
                      ? result.creditNoteFinalValueInr
                      : result.cashFinalSettlementInr) < 0
                      ? 'text-red-700'
                      : 'text-teal-800'
                  }`}
                >
                  {formatInr(
                    decision.settlementChoice === 'credit_note'
                      ? result.creditNoteFinalValueInr
                      : result.cashFinalSettlementInr
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-2">
              Recorded Payments ({result.payments.length})
            </h3>
            <div className="space-y-1.5">
              {result.payments.map((p) => (
                <div
                  key={p.payment_id}
                  className="flex items-center justify-between text-xs text-slate-600"
                >
                  <span>
                    <span className="font-mono text-slate-800">
                      {p.payment_id}
                    </span>{' '}
                    · {p.payment_date} · {p.mode}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {formatInr(p.amount_inr)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Customer Explanation Draft */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Customer Explanation Draft
              </h2>
              <p className="text-xs text-slate-500">
                Auto-generated from active calculations and credit note offer.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyExplanation}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Copy Message
                </>
              )}
            </button>
          </div>

          <textarea
            readOnly
            value={explanationText}
            rows={11}
            className="w-full p-3 text-xs font-mono leading-relaxed bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none"
          />

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Internal Agent Notes
            </label>
            <input
              type="text"
              value={decision.agentNotes}
              onChange={(e) =>
                onUpdateDecision({ agentNotes: e.target.value })
              }
              placeholder="Log supplier email confirmation, medical proof status, or refund approval..."
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>
      </section>
    </div>
  );
}

interface FragmentRowProps {
  ev: ComponentEvaluation;
  statusTextClass: string;
  isExpanded: boolean;
  isEditing: boolean;
  overrideInput: string;
  overrideNote: string;
  onToggleExpand: () => void;
  onOpenOverride: () => void;
  onCancelOverride: () => void;
  onOverrideInputChange: (v: string) => void;
  onOverrideNoteChange: (v: string) => void;
  onSaveOverride: () => void;
  onResetOverride: () => void;
}

function FragmentRow({
  ev,
  statusTextClass,
  isExpanded,
  isEditing,
  overrideInput,
  overrideNote,
  onToggleExpand,
  onOpenOverride,
  onCancelOverride,
  onOverrideInputChange,
  onOverrideNoteChange,
  onSaveOverride,
  onResetOverride,
}: FragmentRowProps) {
  const { component } = ev;

  return (
    <>
      <tr
        className={`transition-colors ${
          ev.status === 'needs_review' && !ev.isOverridden
            ? 'bg-amber-50/40 hover:bg-amber-50/70'
            : !ev.isRequestedToCancel
            ? 'opacity-65 hover:bg-slate-50'
            : 'hover:bg-slate-50'
        }`}
      >
        <td className="py-3 px-4 align-top">
          <button
            type="button"
            onClick={onToggleExpand}
            className="text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
          >
            <div className="flex items-center gap-1.5 font-medium text-slate-900 group-hover:text-teal-800">
              <span>{component.description}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              <span className="font-mono">{component.component_id}</span> ·{' '}
              <span className="capitalize">{component.type}</span> ·{' '}
              {component.supplier_id} ({component.supplier_name})
            </div>
          </button>
        </td>

        <td className="py-3 px-3 align-top whitespace-nowrap">
          <div className="font-mono text-slate-800">
            {ev.serviceLocalTimeDisplay}
          </div>
          {ev.isCancelled && (
            <div className="text-[11px] text-slate-500 mt-0.5">
              {ev.timingDetail}
            </div>
          )}
        </td>

        <td className="py-3 px-3 align-top">
          <div className={statusTextClass}>{ev.policyOutcomeLabel}</div>
          {ev.fxDetail && (
            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
              {ev.fxDetail}
            </div>
          )}
        </td>

        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
          {formatInr(component.sell_price_inr)}
        </td>

        <td className="py-3 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
          {ev.isCancelled ? (
            <div>
              <span
                className={
                  ev.effectiveChargeInr > 0
                    ? 'font-semibold text-slate-900'
                    : 'text-emerald-700 font-medium'
                }
              >
                {formatInr(ev.effectiveChargeInr)}
              </span>
              {ev.status === 'needs_review' && !ev.isOverridden && (
                <div className="text-[10px] text-amber-700 font-sans">
                  Max estimate (unconfirmed)
                </div>
              )}
            </div>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>

        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
          {ev.isCancelled && (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenOverride}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
              >
                <Edit3 className="w-3 h-3" aria-hidden="true" />
                {ev.status === 'needs_review' && !ev.isOverridden
                  ? 'Resolve'
                  : 'Override'}
              </button>
              {ev.isOverridden && (
                <button
                  type="button"
                  onClick={onResetOverride}
                  title="Reset override"
                  className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </td>
      </tr>

      {(isExpanded || isEditing) && (
        <tr className="bg-slate-50/80">
          <td colSpan={6} className="px-4 py-3 border-t border-slate-100">
            <div className="space-y-2 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <span className="font-semibold text-slate-700">
                    Evaluation Logic:{' '}
                  </span>
                  <span className="text-slate-700">{ev.ruleCitation}</span>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Request time in service city timezone:{' '}
                    <span className="font-mono">
                      {ev.requestLocalTimeDisplay}
                    </span>{' '}
                    · Supplier cost:{' '}
                    <span className="font-mono">
                      {component.supplier_currency}{' '}
                      {component.supplier_cost.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                <div>
                  <span className="font-semibold text-slate-700">
                    Supplier Policy Text ({component.supplier_id}):{' '}
                  </span>
                  <span className="text-slate-600">{ev.supplierPolicyText}</span>
                </div>
              </div>

              {isEditing && ev.isCancelled && (
                <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-800">
                    Set Supplier Charge (INR):
                  </span>
                  <button
                    type="button"
                    onClick={() => onOverrideInputChange('0')}
                    className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    0% (₹0)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOverrideInputChange(
                        String(Math.round(component.sell_price_inr * 0.5))
                      )
                    }
                    className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    50% ({formatInr(component.sell_price_inr * 0.5)})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOverrideInputChange(String(component.sell_price_inr))
                    }
                    className="px-2 py-1 text-[11px] bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    100% ({formatInr(component.sell_price_inr)})
                  </button>
                  <input
                    type="number"
                    min={0}
                    value={overrideInput}
                    onChange={(e) => onOverrideInputChange(e.target.value)}
                    className="w-28 px-2.5 py-1 font-mono text-xs bg-white border border-slate-300 rounded text-slate-900"
                  />
                  <input
                    type="text"
                    value={overrideNote}
                    onChange={(e) => onOverrideNoteChange(e.target.value)}
                    placeholder="Reason / supplier email note..."
                    className="flex-1 min-w-44 px-2.5 py-1 text-xs bg-white border border-slate-300 rounded text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={onSaveOverride}
                    className="px-3 py-1 text-xs font-medium bg-teal-700 text-white rounded hover:bg-teal-800 cursor-pointer"
                  >
                    Apply
                  </button>
                  <button
                    type="button"
                    onClick={onCancelOverride}
                    className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
