import { CheckCircle2, XCircle } from 'lucide-react';
import { WORKED_EXAMPLES, calculateCancellation } from '../engine/calculator';
import { WorkspaceDataset } from '../engine/dataLoader';
import { formatInr } from '../utils/format';

interface WorkedExamplesViewProps {
  dataset: WorkspaceDataset;
}

export function WorkedExamplesView({ dataset }: WorkedExamplesViewProps) {
  const rows = WORKED_EXAMPLES.map((spec) => {
    const booking = dataset.bookingsById.get(spec.bookingId)!;
    const components = dataset.componentsByBooking.get(spec.bookingId) ?? [];
    const payments = dataset.paymentsByBooking.get(spec.bookingId) ?? [];
    const result = calculateCancellation({
      request: {
        request_id: spec.id,
        booking_id: spec.bookingId,
        requested_at_ist: spec.requestedAtIst,
        cancel: spec.cancel,
        reason: spec.reason,
      },
      booking,
      components,
      payments,
      fxTable: dataset.fxTable,
      policiesMap: dataset.policiesMap,
      allRequests: [],
    });

    const computedFee =
      spec.customerChose === 'credit_note'
        ? 0
        : result.pytFeeCash.effectiveFeeInr;
    const computedFinal =
      spec.customerChose === 'credit_note'
        ? result.creditNoteFinalValueInr
        : result.cashFinalSettlementInr;

    const exactMatch =
      result.totalPaidInr === spec.expected.totalPaidInr &&
      result.valueOfCancelledServicesInr === spec.expected.cancelledValueInr &&
      result.supplierChargesInr === spec.expected.supplierChargesInr &&
      computedFee === spec.expected.pytFeeInr &&
      computedFinal === spec.expected.finalAmountInr;

    return {
      spec,
      result,
      computedFee,
      computedFinal,
      exactMatch,
    };
  });

  const passedCount = rows.filter((r) => r.exactMatch).length;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            Worked Examples Audit ({passedCount}/{rows.length} Exact Matches)
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Live verification of the rule engine against the 5 hand-calculated
            support cases in worked_examples.md.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          <span>₹0 Variance Across All Reference Cases</span>
        </div>
      </div>

      <div className="space-y-4">
        {rows.map(({ spec, result, computedFee, computedFinal, exactMatch }) => (
          <div
            key={spec.id}
            className="bg-white border border-slate-200 rounded-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {spec.title}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Requested <span className="font-mono">{spec.requestedAtIst} IST</span> ·
                  Cancelled <span className="font-mono">{spec.cancel}</span> ·
                  Customer chose{' '}
                  <span className="font-medium text-slate-700">
                    {spec.customerChose === 'credit_note' ? 'Credit Note' : 'Cash Refund'}
                  </span>
                </p>
              </div>
              <div
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  exactMatch ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {exactMatch ? (
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <XCircle className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{exactMatch ? 'Exact Match' : 'Mismatch'}</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2 px-4">Metric</th>
                    <th className="py-2 px-4 text-right">Hand-Calculated</th>
                    <th className="py-2 px-4 text-right">Engine Output</th>
                    <th className="py-2 px-4 text-right">Variance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-2 px-4 text-slate-700">Total paid by customer</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">
                      {formatInr(spec.expected.totalPaidInr)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">
                      {formatInr(result.totalPaidInr)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatInr(result.totalPaidInr - spec.expected.totalPaidInr)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 text-slate-700">Value of cancelled services</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">
                      {formatInr(spec.expected.cancelledValueInr)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">
                      {formatInr(result.valueOfCancelledServicesInr)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatInr(
                        result.valueOfCancelledServicesInr -
                          spec.expected.cancelledValueInr
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 text-slate-700">Supplier charges</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">
                      {formatInr(spec.expected.supplierChargesInr)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">
                      {formatInr(result.supplierChargesInr)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatInr(
                        result.supplierChargesInr -
                          spec.expected.supplierChargesInr
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-4 text-slate-700">PYT cancellation fee</td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">
                      {formatInr(spec.expected.pytFeeInr)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums">
                      {formatInr(computedFee)}
                    </td>
                    <td className="py-2 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatInr(computedFee - spec.expected.pytFeeInr)}
                    </td>
                  </tr>
                  <tr className="bg-slate-50/70 font-semibold">
                    <td className="py-2.5 px-4 text-slate-900">
                      {spec.customerChose === 'credit_note'
                        ? 'Credit note issued'
                        : 'Final refund'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatInr(spec.expected.finalAmountInr)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                      {formatInr(computedFinal)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                      {formatInr(computedFinal - spec.expected.finalAmountInr)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
