import { ReasonAnalysis } from '../types';

export function analyzeCancellationReason(reason: string): ReasonAnalysis {
  const lower = reason.toLowerCase();

  if (
    lower.includes('death') ||
    lower.includes('bereavement') ||
    lower.includes('passed away')
  ) {
    return {
      category: 'bereavement',
      label: 'Bereavement / Family Emergency',
      compassionateEligible: true,
      guidance:
        'High-empathy compassionate case. Standard practice: waive the Pickyourtrail cancellation fee on approval, request compassionate waivers from non-refundable suppliers (hotels/transfers/airlines), and offer a flexible 12-month credit note.',
      suggestedActions: [
        'Approve Pickyourtrail cancellation fee waiver',
        'Contact hotels/transfers/airlines for bereavement waiver with documentation',
        'Offer 12-month credit note or expedited refund',
      ],
    };
  }

  if (
    lower.includes('medical') ||
    lower.includes('hospital') ||
    lower.includes('doctor') ||
    lower.includes('bed rest') ||
    lower.includes('health') ||
    lower.includes('not feeling well') ||
    lower.includes('sick')
  ) {
    return {
      category: 'medical',
      label: 'Medical / Health Grounds',
      compassionateEligible: true,
      guidance:
        'Eligible for compassionate review upon medical documentation (doctor certificate / hospital admission). Consider waiving the Pickyourtrail fee or pitching a 12-month credit note (automatic fee waiver) while requesting supplier medical waivers.',
      suggestedActions: [
        'Collect doctor certificate or hospitalisation note',
        'Offer 12-month credit note (waives PYT fee automatically)',
        'Consider discretionary PYT fee waiver if refund is required',
      ],
    };
  }

  if (
    lower.includes('visa') ||
    lower.includes('embassy') ||
    lower.includes('appointment')
  ) {
    return {
      category: 'visa_external',
      label: 'Visa / External Bottleneck',
      compassionateEligible: true,
      guidance:
        'Third-party visa processing delay. Visa fees (SUP-501) remain non-refundable, but team can offer a 12-month credit note so the customer rebooks without losing the PYT cancellation fee.',
      suggestedActions: [
        'Verify visa appointment delay proof',
        'Pitch 12-month credit note for postponed travel (waives PYT fee)',
        'Confirm if airline dates can be rescheduled instead of cancelled',
      ],
    };
  }

  return {
    category: 'voluntary',
    label: 'Standard / Voluntary Change',
    compassionateEligible: false,
    guidance:
      'Standard cancellation policy applies. Remind the customer that opting for a 12-month Pickyourtrail Credit Note waives the Pickyourtrail cancellation fee completely.',
    suggestedActions: [
      'Apply standard supplier penalties and PYT tiered cancellation fee',
      'Proactively present the Credit Note option and exact fee savings',
    ],
  };
}
