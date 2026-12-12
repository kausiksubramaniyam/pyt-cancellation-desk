import {
  Booking,
  CancellationRequest,
  ComponentType,
  Currency,
  FxRateEntry,
  Payment,
  SupplierPolicyMeta,
  TripComponent,
} from '../types';
import { parseCsv } from './csvParser';
import { FxTable } from './fxEngine';
import { parseSupplierPoliciesMarkdown } from './policyEngine';

export interface WorkspaceDataset {
  bookings: Booking[];
  bookingsById: Map<string, Booking>;
  components: TripComponent[];
  componentsByBooking: Map<string, TripComponent[]>;
  payments: Payment[];
  paymentsByBooking: Map<string, Payment[]>;
  requests: CancellationRequest[];
  fxTable: FxTable;
  policiesMap: Map<string, SupplierPolicyMeta>;
  pytPolicyMarkdown: string;
  supplierPoliciesMarkdown: string;
}

const ASSET_URLS = {
  bookings: '/assets/aistudio/bookings_11455a0e.csv',
  components: '/assets/aistudio/components_53fb462f.csv',
  payments: '/assets/aistudio/payments_664eee6e.csv',
  fxRates: '/assets/aistudio/fx_rates_81f7024d.csv',
  requests: '/assets/aistudio/cancellation_requests_358ecfae.csv',
  supplierPolicies: '/assets/aistudio/supplier_policies_a684c93c.md',
  pytPolicy: '/assets/aistudio/pyt_cancellation_policy_8ba3549c.md',
};

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load ${url} (${res.status})`);
  }
  return res.text();
}

export async function loadWorkspaceDataset(): Promise<WorkspaceDataset> {
  const [
    bookingsRaw,
    componentsRaw,
    paymentsRaw,
    fxRaw,
    requestsRaw,
    supplierPoliciesMd,
    pytPolicyMd,
  ] = await Promise.all([
    fetchText(ASSET_URLS.bookings),
    fetchText(ASSET_URLS.components),
    fetchText(ASSET_URLS.payments),
    fetchText(ASSET_URLS.fxRates),
    fetchText(ASSET_URLS.requests),
    fetchText(ASSET_URLS.supplierPolicies),
    fetchText(ASSET_URLS.pytPolicy),
  ]);

  const bookings: Booking[] = parseCsv(bookingsRaw).map((r) => ({
    booking_id: r.booking_id,
    customer: r.customer,
    booking_date: r.booking_date,
    departure_date: r.departure_date,
    return_date: r.return_date,
    destination: r.destination,
    travellers: Number(r.travellers),
    total_value_inr: Number(r.total_value_inr),
  }));

  const bookingsById = new Map<string, Booking>();
  for (const b of bookings) {
    bookingsById.set(b.booking_id, b);
  }

  const components: TripComponent[] = parseCsv(componentsRaw).map((r) => ({
    component_id: r.component_id,
    booking_id: r.booking_id,
    type: r.type as ComponentType,
    description: r.description,
    supplier_id: r.supplier_id,
    supplier_name: r.supplier_name,
    city: r.city,
    service_date: r.service_date,
    service_time_local: r.service_time_local,
    nights: r.nights ? Number(r.nights) : null,
    supplier_cost: Number(r.supplier_cost),
    supplier_currency: r.supplier_currency as Currency,
    sell_price_inr: Number(r.sell_price_inr),
  }));

  const componentsByBooking = new Map<string, TripComponent[]>();
  for (const c of components) {
    const arr = componentsByBooking.get(c.booking_id) ?? [];
    arr.push(c);
    componentsByBooking.set(c.booking_id, arr);
  }

  const payments: Payment[] = parseCsv(paymentsRaw).map((r) => ({
    payment_id: r.payment_id,
    booking_id: r.booking_id,
    payment_date: r.payment_date,
    amount_inr: Number(r.amount_inr),
    mode: r.mode,
  }));

  const paymentsByBooking = new Map<string, Payment[]>();
  for (const p of payments) {
    const arr = paymentsByBooking.get(p.booking_id) ?? [];
    arr.push(p);
    paymentsByBooking.set(p.booking_id, arr);
  }

  const requests: CancellationRequest[] = parseCsv(requestsRaw).map((r) => ({
    request_id: r.request_id,
    booking_id: r.booking_id,
    requested_at_ist: r.requested_at_ist,
    cancel: r.cancel,
    reason: r.reason,
  }));

  const fxEntries: FxRateEntry[] = parseCsv(fxRaw).map((r) => ({
    date: r.date,
    currency: r.currency as Exclude<Currency, 'INR'>,
    inr_per_unit: Number(r.inr_per_unit),
  }));

  const fxTable = new FxTable(fxEntries);
  const policiesMap = parseSupplierPoliciesMarkdown(supplierPoliciesMd);

  return {
    bookings,
    bookingsById,
    components,
    componentsByBooking,
    payments,
    paymentsByBooking,
    requests,
    fxTable,
    policiesMap,
    pytPolicyMarkdown: pytPolicyMd,
    supplierPoliciesMarkdown: supplierPoliciesMd,
  };
}
