import { AgentDecision, CalculationResult } from '../types';

export function formatInr(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toLocaleString('en-IN');
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function formatInrPlain(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toLocaleString('en-IN');
  return amount < 0 ? `-Rs ${formatted}` : `Rs ${formatted}`;
}

export function buildCustomerExplanation(
  result: CalculationResult,
  decision: AgentDecision
): string {
  const { booking, request } = result;
  const isCreditNote = decision.settlementChoice === 'credit_note';

  const lines: string[] = [];
  lines.push(
    `Hi ${booking.customer},`
  );
  lines.push('');
  lines.push(
    `Here is the cancellation breakdown for your ${booking.destination} trip (${booking.booking_id}, ${booking.travellers} traveller${booking.travellers > 1 ? 's' : ''}) requested on ${request.requested_at_ist} IST:`
  );
  lines.push('');

  const cancelledItems = result.componentEvaluations.filter((e) => e.isCancelled);
  const usedItems = result.componentEvaluations.filter((e) => e.isAlreadyUsed);
  const retainedItems = result.componentEvaluations.filter(
    (e) => !e.isRequestedToCancel
  );

  if (cancelledItems.length > 0) {
    lines.push('Cancelled Services:');
    for (const item of cancelledItems) {
      const chargeLabel =
        item.effectiveChargeInr === 0
          ? 'No supplier charge'
          : `Supplier charge ${formatInrPlain(item.effectiveChargeInr)}`;
      lines.push(
        `- ${item.component.description} (${item.component.supplier_name}): Sell value ${formatInrPlain(item.component.sell_price_inr)} | ${chargeLabel} (${item.policyOutcomeLabel})`
      );
    }
    lines.push('');
  }

  if (usedItems.length > 0) {
    lines.push(
      `Services Already Used (non-cancellable, total ${formatInrPlain(result.valueOfAlreadyUsedServicesInr)}):`
    );
    for (const item of usedItems) {
      lines.push(`- ${item.component.description} (${item.component.service_date})`);
    }
    lines.push('');
  }

  if (retainedItems.length > 0) {
    lines.push(
      `Retained Services (staying active, total ${formatInrPlain(result.valueOfRetainedServicesInr)}):`
    );
    for (const item of retainedItems) {
      lines.push(`- ${item.component.description} (${item.component.service_date})`);
    }
    lines.push('');
  }

  lines.push('Summary:');
  lines.push(
    `- Value of cancelled services: ${formatInrPlain(result.valueOfCancelledServicesInr)}`
  );
  lines.push(
    `- Total supplier cancellation charges: ${formatInrPlain(result.supplierChargesInr)}`
  );

  if (isCreditNote) {
    lines.push(
      `- Pickyourtrail cancellation fee: Waived (saved ${formatInrPlain(result.creditNoteSavingsInr)} via Credit Note)`
    );
  } else if (decision.waivePytFee) {
    lines.push(
      `- Pickyourtrail cancellation fee: Waived (${decision.waiveReason || 'Compassionate exception'})`
    );
  } else {
    lines.push(
      `- Pickyourtrail cancellation fee (${result.pytFeeCash.ratePercent}%): ${formatInrPlain(result.pytFeeCash.effectiveFeeInr)}`
    );
  }

  if (result.isPartialPayment) {
    lines.push(
      `- Total trip value: ${formatInrPlain(booking.total_value_inr)} | Amount paid so far: ${formatInrPlain(result.totalPaidInr)}`
    );
  } else {
    lines.push(`- Total paid: ${formatInrPlain(result.totalPaidInr)}`);
  }

  lines.push('');

  const finalAmt = isCreditNote
    ? result.creditNoteFinalValueInr
    : result.cashFinalSettlementInr;

  if (isCreditNote) {
    if (finalAmt >= 0) {
      lines.push(
        `Credit Note Value: ${formatInrPlain(finalAmt)} (valid for 12 months on a future Pickyourtrail trip).`
      );
    } else {
      lines.push(
        `Net Balance Payable: ${formatInrPlain(Math.abs(finalAmt))} (amount paid so far does not fully cover retained services and supplier penalties).`
      );
    }
  } else {
    if (finalAmt >= 0) {
      lines.push(`Net Cash Refund: ${formatInrPlain(finalAmt)}`);
    } else {
      lines.push(
        `Net Balance Payable: ${formatInrPlain(Math.abs(finalAmt))} (charges exceed the refundable balance).`
      );
    }
    if (!decision.waivePytFee && result.creditNoteSavingsInr > 0) {
      lines.push('');
      lines.push(
        `Alternative — Pickyourtrail Credit Note: If you choose a 12-month Credit Note instead of a cash refund, we waive our ${formatInrPlain(result.creditNoteSavingsInr)} cancellation fee, giving you ${result.creditNoteFinalValueInr >= 0 ? formatInrPlain(result.creditNoteFinalValueInr) + ' in travel credit' : 'a reduced balance of ' + formatInrPlain(Math.abs(result.creditNoteFinalValueInr))}.`
      );
    }
  }

  lines.push('');
  lines.push('Please let us know how you would like to proceed.');
  return lines.join('\n');
}

export function exportQueueCsv(
  rows: { result: CalculationResult; decision: AgentDecision }[]
): string {
  const headers = [
    'request_id',
    'booking_id',
    'customer',
    'destination',
    'requested_at_ist',
    'scope',
    'workflow_status',
    'settlement_choice',
    'total_paid_inr',
    'cancelled_value_inr',
    'supplier_charges_inr',
    'pyt_fee_inr',
    'cash_refund_inr',
    'credit_note_inr',
    'needs_policy_review',
    'duplicate_of',
    'reason_category',
  ];

  const escape = (v: string | number | boolean) => {
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };

  const lines = [headers.join(',')];
  for (const { result, decision } of rows) {
    lines.push(
      [
        result.request.request_id,
        result.booking.booking_id,
        result.booking.customer,
        result.booking.destination,
        result.request.requested_at_ist,
        result.isFullTripCancel ? 'ALL' : result.request.cancel,
        decision.workflowStatus,
        decision.settlementChoice,
        result.totalPaidInr,
        result.valueOfCancelledServicesInr,
        result.supplierChargesInr,
        decision.settlementChoice === 'credit_note'
          ? 0
          : result.pytFeeCash.effectiveFeeInr,
        result.cashFinalSettlementInr,
        result.creditNoteFinalValueInr,
        result.hasUnresolvedPolicy,
        result.duplicateOfRequestIds.join(';'),
        result.reasonAnalysis.category,
      ]
        .map(escape)
        .join(',')
    );
  }
  return lines.join('\n');
}
