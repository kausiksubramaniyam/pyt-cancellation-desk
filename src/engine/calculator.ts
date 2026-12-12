import {
  AgentDecision,
  Booking,
  CalculationResult,
  CancellationRequest,
  ComponentEvaluation,
  Payment,
  PytFeeResult,
  SupplierPolicyMeta,
  TripComponent,
  WorkedExampleSpec,
} from '../types';
import { FxTable } from './fxEngine';
import { bankersRound, evaluateComponentPolicy } from './policyEngine';
import { analyzeCancellationReason } from './reasonClassifier';

export function calculatePytFee(
  cancelledValueInr: number,
  waived: boolean
): PytFeeResult {
  let ratePercent = 5;
  let tierLabel = 'Up to ₹1,00,000 (5%)';

  if (cancelledValueInr > 200_000) {
    ratePercent = 1;
    tierLabel = 'Above ₹2,00,000 (1%)';
  } else if (cancelledValueInr > 100_000) {
    ratePercent = 3;
    tierLabel = '₹1,00,000 – ₹2,00,000 (3%)';
  }

  const rawFeeInr = bankersRound((cancelledValueInr * ratePercent) / 100);
  const effectiveFeeInr = waived ? 0 : rawFeeInr;

  return {
    cancelledValueInr,
    tierLabel,
    ratePercent,
    rawFeeInr,
    waived,
    effectiveFeeInr,
  };
}

export function calculateCancellation(params: {
  request: CancellationRequest;
  booking: Booking;
  components: TripComponent[];
  payments: Payment[];
  fxTable: FxTable;
  policiesMap: Map<string, SupplierPolicyMeta>;
  allRequests: CancellationRequest[];
  decision?: Partial<AgentDecision>;
}): CalculationResult {
  const {
    request,
    booking,
    components,
    payments,
    fxTable,
    policiesMap,
    allRequests,
    decision,
  } = params;

  const isFullTripCancel = request.cancel.trim().toUpperCase() === 'ALL';
  const requestedIds = new Set(
    isFullTripCancel
      ? components.map((c) => c.component_id)
      : request.cancel
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
  );

  const totalPaidInr = payments.reduce((sum, p) => sum + p.amount_inr, 0);
  const balanceUnpaidBeforeCancelInr = booking.total_value_inr - totalPaidInr;
  const isPartialPayment = totalPaidInr < booking.total_value_inr;

  const fxWarningsSet = new Set<string>();
  const overrides = decision?.componentOverrides ?? {};

  const componentEvaluations: ComponentEvaluation[] = components.map((comp) => {
    const isRequestedToCancel = requestedIds.has(comp.component_id);
    const meta = policiesMap.get(comp.supplier_id);
    const supplierPolicyText =
      meta?.raw_text ??
      `Missing policy for ${comp.supplier_id} (${comp.supplier_name}) in supplier_policies.md.`;

    if (!isRequestedToCancel) {
      return {
        component: comp,
        isRequestedToCancel: false,
        isAlreadyUsed: false,
        isCancelled: false,
        status: 'not_cancelled',
        policyOutcomeLabel: 'Retained in trip',
        calculatedChargeInr: 0,
        effectiveChargeInr: 0,
        isOverridden: false,
        ruleCitation: 'Customer is keeping this service.',
        supplierPolicyText,
        timingDetail: '',
        hoursBeforeService: 0,
        calendarDaysBefore: 0,
        serviceLocalTimeDisplay: comp.service_time_local
          ? `${comp.service_date} ${comp.service_time_local}`
          : comp.service_date,
        requestLocalTimeDisplay: request.requested_at_ist,
      };
    }

    const raw = evaluateComponentPolicy(
      comp,
      request.requested_at_ist,
      booking.travellers,
      fxTable,
      policiesMap
    );

    if (raw.fxFallbackWarning) {
      fxWarningsSet.add(raw.fxFallbackWarning);
    }

    const override = overrides[comp.component_id];
    const isOverridden = override !== undefined;

    const effectiveChargeInr = isOverridden
      ? override.chargeInr
      : raw.calculatedChargeInr ?? comp.sell_price_inr; // Conservative fallback until resolved

    return {
      component: comp,
      isRequestedToCancel: true,
      isAlreadyUsed: raw.isAlreadyUsed,
      isCancelled: !raw.isAlreadyUsed,
      status: raw.status,
      policyOutcomeLabel: isOverridden
        ? `Override: ₹${override.chargeInr.toLocaleString('en-IN')}`
        : raw.policyOutcomeLabel,
      calculatedChargeInr: raw.calculatedChargeInr,
      estimatedRangeInr: raw.estimatedRangeInr,
      effectiveChargeInr,
      isOverridden,
      overrideChargeInr: override?.chargeInr,
      overrideNote: override?.note,
      ruleCitation: raw.ruleCitation,
      supplierPolicyText,
      fxDetail: raw.fxDetail,
      timingDetail: raw.timingDetail,
      hoursBeforeService: raw.hoursBeforeService,
      calendarDaysBefore: raw.calendarDaysBefore,
      serviceLocalTimeDisplay: raw.serviceLocalTimeDisplay,
      requestLocalTimeDisplay: raw.requestLocalTimeDisplay,
    };
  });

  let valueOfCancelledServicesInr = 0;
  let valueOfRetainedServicesInr = 0;
  let valueOfAlreadyUsedServicesInr = 0;
  let supplierChargesInr = 0;
  let cancelledComponentsCount = 0;
  let alreadyUsedCount = 0;
  let retainedCount = 0;
  let needsReviewCount = 0;

  for (const ev of componentEvaluations) {
    if (!ev.isRequestedToCancel) {
      retainedCount++;
      valueOfRetainedServicesInr += ev.component.sell_price_inr;
    } else if (ev.isAlreadyUsed) {
      alreadyUsedCount++;
      valueOfAlreadyUsedServicesInr += ev.component.sell_price_inr;
    } else {
      cancelledComponentsCount++;
      valueOfCancelledServicesInr += ev.component.sell_price_inr;
      supplierChargesInr += ev.effectiveChargeInr;
      if (ev.status === 'needs_review' && !ev.isOverridden) {
        needsReviewCount++;
      }
    }
  }

  const waivePytFee = decision?.waivePytFee ?? false;
  const pytFeeCash = calculatePytFee(valueOfCancelledServicesInr, waivePytFee);

  const cashNetCancelledImpactInr =
    valueOfCancelledServicesInr - supplierChargesInr - pytFeeCash.effectiveFeeInr;
  const cashFinalSettlementInr =
    totalPaidInr -
    (valueOfRetainedServicesInr +
      valueOfAlreadyUsedServicesInr +
      supplierChargesInr +
      pytFeeCash.effectiveFeeInr);

  const creditNoteNetCancelledImpactInr =
    valueOfCancelledServicesInr - supplierChargesInr;
  const creditNoteFinalValueInr =
    totalPaidInr -
    (valueOfRetainedServicesInr +
      valueOfAlreadyUsedServicesInr +
      supplierChargesInr);

  const creditNoteSavingsInr = pytFeeCash.rawFeeInr;

  const duplicateOfRequestIds = allRequests
    .filter(
      (r) =>
        r.request_id !== request.request_id &&
        r.booking_id === request.booking_id &&
        r.cancel.trim().toUpperCase() === request.cancel.trim().toUpperCase()
    )
    .map((r) => r.request_id);

  return {
    request,
    booking,
    payments,
    totalPaidInr,
    balanceUnpaidBeforeCancelInr,
    isPartialPayment,
    isFullTripCancel,
    isMidTrip: alreadyUsedCount > 0,
    componentEvaluations,
    cancelledComponentsCount,
    alreadyUsedCount,
    retainedCount,
    needsReviewCount,
    valueOfCancelledServicesInr,
    valueOfRetainedServicesInr,
    valueOfAlreadyUsedServicesInr,
    supplierChargesInr,
    hasUnresolvedPolicy: needsReviewCount > 0,
    pytFeeCash,
    cashNetCancelledImpactInr,
    cashFinalSettlementInr,
    creditNoteNetCancelledImpactInr,
    creditNoteFinalValueInr,
    creditNoteSavingsInr,
    reasonAnalysis: analyzeCancellationReason(request.reason),
    duplicateOfRequestIds,
    fxWarnings: Array.from(fxWarningsSet),
  };
}

export const WORKED_EXAMPLES: WorkedExampleSpec[] = [
  {
    id: 'EX-1',
    title: 'Example 1 - PYT-26102 (Customer 2, Bali, 1 traveller)',
    bookingId: 'PYT-26102',
    requestedAtIst: '2026-12-03 11:00',
    cancel: 'ALL',
    reason: 'Change of plans.',
    customerChose: 'refund',
    expected: {
      totalPaidInr: 90600,
      cancelledValueInr: 90600,
      supplierChargesInr: 65310,
      pytFeeInr: 4530,
      finalAmountInr: 20760,
    },
  },
  {
    id: 'EX-2',
    title: 'Example 2 - PYT-26108 (Customer 8, Thailand, 2 travellers)',
    bookingId: 'PYT-26108',
    requestedAtIst: '2026-12-02 15:30',
    cancel: 'PYT-26108-C06',
    reason: 'Dropping Phuket, extending Bangkok separately.',
    customerChose: 'refund',
    expected: {
      totalPaidInr: 161580,
      cancelledValueInr: 45820,
      supplierChargesInr: 0,
      pytFeeInr: 2291,
      finalAmountInr: 43529,
    },
  },
  {
    id: 'EX-3',
    title: 'Example 3 - PYT-26114 (Customer 14, Thailand, 1 traveller)',
    bookingId: 'PYT-26114',
    requestedAtIst: '2026-12-05 10:10',
    cancel: 'ALL',
    reason: 'Medical reasons.',
    customerChose: 'credit_note',
    expected: {
      totalPaidInr: 94810,
      cancelledValueInr: 94810,
      supplierChargesInr: 55415,
      pytFeeInr: 0,
      finalAmountInr: 39395,
    },
  },
  {
    id: 'EX-4',
    title: 'Example 4 - PYT-26115 (Customer 15, Singapore, 2 travellers)',
    bookingId: 'PYT-26115',
    requestedAtIst: '2026-12-01 09:45',
    cancel: 'PYT-26115-C04',
    reason: 'Kids not keen on the theme park.',
    customerChose: 'refund',
    expected: {
      totalPaidInr: 198290,
      cancelledValueInr: 13870,
      supplierChargesInr: 13870,
      pytFeeInr: 694,
      finalAmountInr: -694,
    },
  },
  {
    id: 'EX-5',
    title: 'Example 5 - PYT-26121 (Customer 21, Thailand, 1 traveller)',
    bookingId: 'PYT-26121',
    requestedAtIst: '2026-12-04 17:20',
    cancel: 'PYT-26121-C06, PYT-26121-C05',
    reason: 'Skipping Krabi, will stay on in Bangkok on our own.',
    customerChose: 'refund',
    expected: {
      totalPaidInr: 100640,
      cancelledValueInr: 39850,
      supplierChargesInr: 0,
      pytFeeInr: 1992,
      finalAmountInr: 37858,
    },
  },
];
