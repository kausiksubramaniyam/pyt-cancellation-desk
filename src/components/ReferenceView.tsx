import { useMemo, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { WorkspaceDataset } from '../engine/dataLoader';
import { formatInr } from '../utils/format';

interface ReferenceViewProps {
  dataset: WorkspaceDataset;
  onStartCalculationForBooking: (bookingId: string) => void;
}

type RefSection = 'bookings' | 'policies' | 'fx';

export function ReferenceView({
  dataset,
  onStartCalculationForBooking,
}: ReferenceViewProps) {
  const [section, setSection] = useState<RefSection>('bookings');
  const [query, setQuery] = useState('');

  const bookingsList = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dataset.bookings.filter(
      (b) =>
        !q ||
        b.booking_id.toLowerCase().includes(q) ||
        b.customer.toLowerCase().includes(q) ||
        b.destination.toLowerCase().includes(q)
    );
  }, [dataset.bookings, query]);

  const policiesList = useMemo(() => {
    const list = Array.from(dataset.policiesMap.values());
    // Also surface SUP-299 missing policy explicitly in the directory
    list.push({
      supplier_id: 'SUP-299',
      supplier_name: 'Krabi Kayak Adventures',
      type: 'activity',
      contract_currency: 'THB',
      raw_text:
        'Missing from supplier_policies.md — requires direct supplier confirmation when cancelled.',
      is_vague: false,
      is_missing: true,
    });
    const q = query.trim().toLowerCase();
    return list
      .filter(
        (p) =>
          !q ||
          p.supplier_id.toLowerCase().includes(q) ||
          p.supplier_name.toLowerCase().includes(q) ||
          p.raw_text.toLowerCase().includes(q)
      )
      .sort((a, b) => a.supplier_id.localeCompare(b.supplier_id));
  }, [dataset.policiesMap, query]);

  const fxDates = useMemo(() => {
    const byDate = new Map<string, Record<string, number>>();
    for (const entry of dataset.fxTable.getAllEntries()) {
      const row = byDate.get(entry.date) ?? {};
      row[entry.currency] = entry.inr_per_unit;
      byDate.set(entry.date, row);
    }
    const q = query.trim().toLowerCase();
    return Array.from(byDate.entries())
      .filter(([d]) => !q || d.includes(q))
      .sort((a, b) => a[0].localeCompare(b[0]));
  }, [dataset.fxTable, query]);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              ['bookings', `Bookings (${dataset.bookings.length})`],
              ['policies', `Supplier & PYT Policies (${policiesList.length})`],
              ['fx', `FX Rates (${fxDates.length} days)`],
            ] as [RefSection, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                section === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              section === 'bookings'
                ? 'Search booking, customer, destination...'
                : section === 'policies'
                ? 'Search supplier ID, name, terms...'
                : 'Filter date (YYYY-MM-DD)...'
            }
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
          />
        </div>
      </div>

      {section === 'bookings' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Booking ID</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Destination</th>
                  <th className="py-2.5 px-3">Travel Dates</th>
                  <th className="py-2.5 px-3 text-right">Pax</th>
                  <th className="py-2.5 px-3 text-right">Trip Value</th>
                  <th className="py-2.5 px-3 text-right">Paid to Date</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookingsList.map((b) => {
                  const paid = (
                    dataset.paymentsByBooking.get(b.booking_id) ?? []
                  ).reduce((s, p) => s + p.amount_inr, 0);
                  const isPartial = paid < b.total_value_inr;
                  return (
                    <tr key={b.booking_id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                        {b.booking_id}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{b.customer}</td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {b.destination}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">
                        {b.departure_date} → {b.return_date}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {b.travellers}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                        {formatInr(b.total_value_inr)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            isPartial ? 'text-amber-800 font-semibold' : 'text-slate-700'
                          }
                        >
                          {formatInr(paid)}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            onStartCalculationForBooking(b.booking_id)
                          }
                          className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded cursor-pointer"
                        >
                          Calculate Cancellation
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'policies' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Pickyourtrail Cancellation &amp; Credit Note Policy
            </h2>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-700">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="font-semibold text-slate-900">
                  Tiered PYT Fee
                </div>
                <div className="mt-1 space-y-0.5 font-mono">
                  <div>Up to ₹1,00,000 → 5%</div>
                  <div>₹1,00,000 – ₹2,00,000 → 3%</div>
                  <div>Above ₹2,00,000 → 1%</div>
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="font-semibold text-slate-900">
                  Credit Note Option
                </div>
                <p className="mt-1 text-slate-600">
                  Valid for 12 months on a future trip. Pickyourtrail
                  cancellation fee is completely waived.
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                <div className="font-semibold text-slate-900">General Rules</div>
                <p className="mt-1 text-slate-600">
                  All refunds are settled in INR. Services already used cannot
                  be cancelled.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Supplier</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Currency</th>
                  <th className="py-2.5 px-4">Verbatim Policy Terms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {policiesList.map((p) => (
                  <tr
                    key={p.supplier_id}
                    className={
                      p.is_vague || p.is_missing
                        ? 'bg-amber-50/50'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="font-mono font-semibold text-slate-900">
                        {p.supplier_id}
                      </div>
                      <div className="text-slate-600">{p.supplier_name}</div>
                    </td>
                    <td className="py-3 px-3 align-top capitalize text-slate-700">
                      {p.type}
                    </td>
                    <td className="py-3 px-3 align-top font-mono text-slate-700">
                      {p.contract_currency}
                    </td>
                    <td className="py-3 px-4 align-top text-slate-700">
                      {(p.is_vague || p.is_missing) && (
                        <div className="inline-flex items-center gap-1 text-amber-800 font-semibold mb-1">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {p.is_missing
                              ? 'Missing from supplier_policies.md'
                              : 'Vague wording (requires manual confirmation within 7 days)'}
                          </span>
                        </div>
                      )}
                      <div>{p.raw_text}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'fx' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs text-slate-600">
            Note: Dates without a published FX feed (such as 2026-12-13 and
            2026-12-25) automatically fall back to the most recent prior
            published rate.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4 text-right">EUR → INR</th>
                  <th className="py-2.5 px-4 text-right">SGD → INR</th>
                  <th className="py-2.5 px-4 text-right">THB → INR</th>
                  <th className="py-2.5 px-4 text-right">USD → INR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {fxDates.map(([date, rates]) => (
                  <tr key={date} className="hover:bg-slate-50">
                    <td className="py-2 px-4 text-slate-900">{date}</td>
                    <td className="py-2 px-4 text-right text-slate-700">
                      {rates.EUR?.toFixed(4) ?? '—'}
                    </td>
                    <td className="py-2 px-4 text-right text-slate-700">
                      {rates.SGD?.toFixed(4) ?? '—'}
                    </td>
                    <td className="py-2 px-4 text-right text-slate-700">
                      {rates.THB?.toFixed(4) ?? '—'}
                    </td>
                    <td className="py-2 px-4 text-right text-slate-700">
                      {rates.USD?.toFixed(4) ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
