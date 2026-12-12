export type Currency = 'INR' | 'THB' | 'SGD' | 'USD' | 'EUR';

export type ComponentType =
  | 'flight'
  | 'hotel'
  | 'activity'
  | 'transfer'
  | 'visa'
  | 'insurance';

export interface Booking {
  booking_id: string;
  customer: string;
  booking_date: string;
  departure_date: string;
  return_date: string;
  destination: string;
  travellers: number;
  total_value_inr: number;
}

export interface TripComponent {
  component_id: string;
  booking_id: string;
  type: ComponentType;
  description: string;
  supplier_id: string;
  supplier_name: string;
  city: string;
  service_date: string;
  service_time_local: string;
  nights: number | null;
  supplier_cost: number;
  supplier_currency: Currency;
  sell_price_inr: number;
}

export interface Payment {
  payment_id: string;
  booking_id: string;
  payment_date: string;
  amount_inr: number;
  mode: string;
}

export interface FxRateEntry {
  date: string;
  currency: Exclude<Currency, 'INR'>;
  inr_per_unit: number;
}

export interface CancellationRequest {
  request_id: string;
  booking_id: string;
  requested_at_ist: string;
  cancel: string; // 'ALL' or comma-separated component_ids
  reason: string;
  isAdHoc?: boolean;
}

export interface SupplierPolicyMeta {
  supplier_id: string;
  supplier_name: string;
  type: ComponentType | 'unknown';
  contract_currency: Currency | 'UNKNOWN';
  raw_text: string;
  is_vague: boolean;
  is_missing: boolean;
}

export type ComponentPolicyStatus =
  | 'not_cancelled'
  | 'already_used'
  | 'free'
  | 'partial_penalty'
  | 'non_refundable'
  | 'needs_review';

export interface FxLookupResult {
  rate: number;
  rateDate: string;
  requestedDate: string;
  isFallback: boolean;
}

export interface ComponentEvaluation {
  component: TripComponent;
  isRequestedToCancel: boolean;
  isAlreadyUsed: boolean;
  isCancelled: boolean; // requested && !alreadyUsed
  status: ComponentPolicyStatus;
  policyOutcomeLabel: string;
  calculatedChargeInr: number | null; // null when needs_review and not overridden
  estimatedRangeInr?: { min: number; max: number };
  effectiveChargeInr: number; // uses override if present, else calculatedChargeInr ?? sell_price_inr (conservative)
  isOverridden: boolean;
  overrideChargeInr?: number;
  overrideNote?: string;
  ruleCitation: string;
  supplierPolicyText: string;
  fxDetail?: string;
  timingDetail: string;
  hoursBeforeService: number;
  calendarDaysBefore: number;
  serviceLocalTimeDisplay: string;
  requestLocalTimeDisplay: string;
}

export type ReasonCategory =
  | 'bereavement'
  | 'medical'
  | 'visa_external'
  | 'voluntary';

export interface ReasonAnalysis {
  category: ReasonCategory;
  label: string;
  compassionateEligible: boolean;
  guidance: string;
  suggestedActions: string[];
}

export interface PytFeeResult {
  cancelledValueInr: number;
  tierLabel: string;
  ratePercent: number;
  rawFeeInr: number;
  waived: boolean;
  effectiveFeeInr: number;
}

export interface CalculationResult {
  request: CancellationRequest;
  booking: Booking;
  payments: Payment[];
  totalPaidInr: number;
  balanceUnpaidBeforeCancelInr: number;
  isPartialPayment: boolean;
  isFullTripCancel: boolean;
  isMidTrip: boolean;
  componentEvaluations: ComponentEvaluation[];
  cancelledComponentsCount: number;
  alreadyUsedCount: number;
  retainedCount: number;
  needsReviewCount: number;
  valueOfCancelledServicesInr: number;
  valueOfRetainedServicesInr: number;
  valueOfAlreadyUsedServicesInr: number;
  supplierChargesInr: number;
  hasUnresolvedPolicy: boolean;
  pytFeeCash: PytFeeResult;
  // Cash refund scenario
  cashNetCancelledImpactInr: number; // cancelledValue - supplierCharges - pytFeeCash
  cashFinalSettlementInr: number; // totalPaid - (retained + used + supplierCharges + pytFeeCash)
  // Credit note scenario (PYT fee waived)
  creditNoteNetCancelledImpactInr: number; // cancelledValue - supplierCharges
  creditNoteFinalValueInr: number; // totalPaid - (retained + used + supplierCharges)
  creditNoteSavingsInr: number; // cash pytFee saved
  reasonAnalysis: ReasonAnalysis;
  duplicateOfRequestIds: string[];
  fxWarnings: string[];
}

export type RequestWorkflowStatus =
  | 'pending_review'
  | 'awaiting_supplier'
  | 'approved_refund'
  | 'credit_note_issued'
  | 'closed_duplicate';

export interface AgentDecision {
  requestId: string;
  settlementChoice: 'refund' | 'credit_note';
  waivePytFee: boolean;
  waiveReason: string;
  workflowStatus: RequestWorkflowStatus;
  agentNotes: string;
  componentOverrides: Record<
    string,
    {
      chargeInr: number;
      note: string;
    }
  >;
}

export interface WorkedExampleSpec {
  id: string;
  title: string;
  bookingId: string;
  requestedAtIst: string;
  cancel: string;
  reason: string;
  customerChose: 'refund' | 'credit_note';
  expected: {
    totalPaidInr: number;
    cancelledValueInr: number;
    supplierChargesInr: number;
    pytFeeInr: number;
    finalAmountInr: number;
  };
}
