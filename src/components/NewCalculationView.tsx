import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { calculateCancellation } from '../engine/calculator';
import { WorkspaceDataset } from '../engine/dataLoader';
import { CancellationRequest } from '../types';
import { formatInr } from '../utils/format';

interface NewCalculationViewProps {
  dataset: WorkspaceDataset;
  initialBookingId?: string;
  onAddToQueue: (req: CancellationRequest) => void;
}

export function NewCalculationView({
  dataset,
  initialBookingId,
  onAddToQueue,
}: NewCalculationViewProps) {
  const [bookingId, setBookingId] = useState(
    initialBookingId || dataset.bookings[0]?.booking_id || 'PYT-26101'
  );
  const [requestDate, setRequestDate] = useState('2026-12-12');
  const [requestTime, setRequestTime] = useState('12:00');
  const [scope, setScope] = useState<'ALL' | 'PARTIAL'>('ALL');
  const [selectedComponentIds, setSelectedComponentIds] = useState<string[]>(
    []
  );
  const [reason, setReason] = useState('Change of plans.');

  const booking = dataset.bookingsById.get(bookingId) ?? dataset.bookings[0];
  const components = dataset.componentsByBooking.get(booking.booking_id) ?? [];
  const payments = dataset.paymentsByBooking.get(booking.booking_id) ?? [];

  const cancelStr =
    scope === 'ALL'
      ? 'ALL'
      : selectedComponentIds.length > 0
      ? selectedComponentIds.join(', ')
      : components[0]?.component_id ?? 'ALL';

  const previewRequest: CancellationRequest = {
    request_id: `ADHOC-${booking.booking_id}`,
    booking_id: booking.booking_id,
    requested_at_ist: `${requestDate} ${requestTime}`,
    cancel: cancelStr,
    reason,
    isAdHoc: true,
  };

  const result = useMemo(
    () =>
      calculateCancellation({
        request: previewRequest,
        booking,
        components,
        payments,
        fxTable: dataset.fxTable,
        policiesMap: dataset.policiesMap,
        allRequests: dataset.requests,
      }),
    [booking, components, payments, dataset, previewRequest]
  );

  const toggleComp = (id: string) => {
    setSelectedComponentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSaveToQueue = () => {
    const newId = `CR-NEW-${Math.floor(100 + Math.random() * 900)}`;
    onAddToQueue({
      ...previewRequest,
      request_id: newId,
    });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Ad-Hoc Cancellation Calculator
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Simulate or log a new cancellation request against any of the 50
              bookings.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveToQueue}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add to Queue &amp; Open
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <label className="block text-xs font-medium text-slate-700 md:col-span-2">
            Booking
            <select
              value={bookingId}
              onChange={(e) => {
                setBookingId(e.target.value);
                setSelectedComponentIds([]);
              }}
              className="mt-1 w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-md text-slate-900"
            >
              {dataset.bookings.map((b) => (
                <option key={b.booking_id} value={b.booking_id}>
                  {b.booking_id} — {b.customer} ({b.destination},{' '}
                  {b.departure_date})
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Request Date (IST)
            <input
              type="date"
              value={requestDate}
              onChange={(e) => setRequestDate(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md text-slate-900"
            />
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Request Time (IST)
            <input
              type="time"
              value={requestTime}
              onChange={(e) => setRequestTime(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md text-slate-900"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <div className="text-xs font-medium text-slate-700 mb-1.5">
              Cancellation Scope
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setScope('ALL')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  scope === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Entire Trip
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope('PARTIAL');
                  if (selectedComponentIds.length === 0 && components[0]) {
                    setSelectedComponentIds([components[0].component_id]);
                  }
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  scope === 'PARTIAL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                Specific Components
              </button>
            </div>
          </div>

          <label className="block text-xs font-medium text-slate-700">
            Customer Reason
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-md text-slate-900"
            />
          </label>
        </div>

        {scope === 'PARTIAL' && (
          <div className="border border-slate-200 rounded-md divide-y divide-slate-100">
            {components.map((c) => (
              <label
                key={c.component_id}
                className="flex items-center justify-between px-4 py-2.5 text-xs hover:bg-slate-50 cursor-pointer"
              >
                <span className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={selectedComponentIds.includes(c.component_id)}
                    onChange={() => toggleComp(c.component_id)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  <span>
                    <span className="font-mono font-medium text-slate-900">
                      {c.component_id}
                    </span>{' '}
                    · {c.description} ({c.service_date})
                  </span>
                </span>
                <span className="font-mono tabular-nums text-slate-700">
                  {formatInr(c.sell_price_inr)}
                </span>
              </label>
            ))}
          </div>
        )}
      </div>

      {/* Live Preview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Cancelled Services</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {formatInr(result.valueOfCancelledServicesInr)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Paid: {formatInr(result.totalPaidInr)} /{' '}
            {formatInr(booking.total_value_inr)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Supplier Charges</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {formatInr(result.supplierChargesInr)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {result.hasUnresolvedPolicy
              ? `${result.needsReviewCount} policy review needed`
              : 'All policies resolved'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">
            Cash Refund ({result.pytFeeCash.ratePercent}% PYT fee)
          </div>
          <div
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              result.cashFinalSettlementInr < 0
                ? 'text-red-700'
                : 'text-slate-900'
            }`}
          >
            {formatInr(result.cashFinalSettlementInr)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            PYT Fee: {formatInr(result.pytFeeCash.rawFeeInr)}
          </div>
        </div>

        <div className="bg-white border border-teal-700 rounded-lg p-4">
          <div className="text-xs font-medium text-teal-800">
            12-Month Credit Note
          </div>
          <div
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              result.creditNoteFinalValueInr < 0
                ? 'text-red-700'
                : 'text-teal-900'
            }`}
          >
            {formatInr(result.creditNoteFinalValueInr)}
          </div>
          <div className="text-[11px] text-teal-700 mt-1">
            Saves {formatInr(result.creditNoteSavingsInr)} in PYT fee
          </div>
        </div>
      </div>
    </div>
  );
}
