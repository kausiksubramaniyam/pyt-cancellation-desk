import {
  ComponentPolicyStatus,
  ComponentType,
  Currency,
  SupplierPolicyMeta,
  TripComponent,
} from '../types';
import { FxTable } from './fxEngine';
import {
  addDaysToDateStr,
  diffCalendarDays,
  formatUtcMsInOffset,
  getCityTimezone,
  parseLocalDateTimeToUtcMs,
  parseRequestIstToUtcMs,
} from './timezone';

export function bankersRound(value: number): number {
  if (value < 0) return -bankersRound(-value);
  const clean = Math.round(value * 1e9) / 1e9;
  const floor = Math.floor(clean);
  const diff = clean - floor;
  if (Math.abs(diff - 0.5) < 1e-9) {
    return floor % 2 === 0 ? floor : floor + 1;
  }
  return Math.round(clean);
}

export function parseSupplierPoliciesMarkdown(md: string): Map<string, SupplierPolicyMeta> {
  const map = new Map<string, SupplierPolicyMeta>();
  const sections = md.split(/^##\s+/m).slice(1);

  for (const section of sections) {
    const lines = section.trim().split('\n');
    const header = lines[0]?.trim() ?? '';
    const match = header.match(/^(SUP-\d+)\s*-\s*(.+)$/);
    if (!match) continue;

    const supplierId = match[1].trim();
    const supplierName = match[2].trim();

    let type: ComponentType | 'unknown' = 'unknown';
    let contractCurrency: Currency | 'UNKNOWN' = 'UNKNOWN';
    const bodyLines: string[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('Type:')) {
        const val = line.replace('Type:', '').trim().toLowerCase();
        if (
          val === 'flight' ||
          val === 'hotel' ||
          val === 'activity' ||
          val === 'transfer' ||
          val === 'visa' ||
          val === 'insurance'
        ) {
          type = val;
        }
      } else if (line.startsWith('Contract currency:')) {
        const val = line.replace('Contract currency:', '').trim().toUpperCase();
        if (val === 'INR' || val === 'THB' || val === 'SGD' || val === 'USD' || val === 'EUR') {
          contractCurrency = val;
        }
      } else if (line.length > 0) {
        bodyLines.push(line);
      }
    }

    const rawText = bodyLines.join(' ');
    const isVague = supplierId === 'SUP-109';
    map.set(supplierId, {
      supplier_id: supplierId,
      supplier_name: supplierName,
      type,
      contract_currency: contractCurrency,
      raw_text: rawText,
      is_vague: isVague,
      is_missing: false,
    });
  }

  return map;
}

export interface RawComponentPolicyEvaluation {
  isAlreadyUsed: boolean;
  status: ComponentPolicyStatus;
  policyOutcomeLabel: string;
  calculatedChargeInr: number | null;
  estimatedRangeInr?: { min: number; max: number };
  ruleCitation: string;
  fxDetail?: string;
  fxFallbackWarning?: string;
  timingDetail: string;
  hoursBeforeService: number;
  calendarDaysBefore: number;
  serviceLocalTimeDisplay: string;
  requestLocalTimeDisplay: string;
}

export function evaluateComponentPolicy(
  component: TripComponent,
  requestedAtIst: string,
  travellers: number,
  fxTable: FxTable,
  policiesMap: Map<string, SupplierPolicyMeta>
): RawComponentPolicyEvaluation {
  const reqUtcMs = parseRequestIstToUtcMs(requestedAtIst);
  const reqDateIst = requestedAtIst.trim().split(' ')[0];
  const tz = getCityTimezone(component.city);
  const reqInLocal = formatUtcMsInOffset(reqUtcMs, tz.offsetMinutes);

  const serviceTimeStr = component.service_time_local || '00:00';
  const serviceUtcMs = parseLocalDateTimeToUtcMs(
    component.service_date,
    serviceTimeStr,
    tz.offsetMinutes
  );

  const hoursBeforeService = (serviceUtcMs - reqUtcMs) / 3_600_000;
  const calendarDaysBefore = diffCalendarDays(component.service_date, reqInLocal.date);

  const serviceLocalTimeDisplay = component.service_time_local
    ? `${component.service_date} ${component.service_time_local} ${tz.label}`
    : `${component.service_date} (${tz.label})`;
  const requestLocalTimeDisplay = `${reqInLocal.dateTime} ${tz.label}`;

  const timingDetail =
    hoursBeforeService >= 0
      ? `${hoursBeforeService.toFixed(1)} hrs (${calendarDaysBefore} calendar day${Math.abs(calendarDaysBefore) === 1 ? '' : 's'}) before service`
      : `${Math.abs(hoursBeforeService).toFixed(1)} hrs after service start`;

  // Determine if already used
  let isAlreadyUsed = false;
  if (component.type === 'hotel') {
    const checkoutDate = addDaysToDateStr(component.service_date, component.nights ?? 1);
    if (reqInLocal.date >= checkoutDate) {
      isAlreadyUsed = true;
    } else if (reqUtcMs > serviceUtcMs) {
      // Mid-stay check-in passed
      isAlreadyUsed = true;
    }
  } else if (component.type === 'visa' || component.type === 'insurance') {
    // Only mark as already used if trip departure date is strictly before request local date (mid-trip cancellation)
    if (component.service_date < reqInLocal.date) {
      isAlreadyUsed = true;
    }
  } else {
    if (reqUtcMs >= serviceUtcMs) {
      isAlreadyUsed = true;
    }
  }

  if (isAlreadyUsed) {
    return {
      isAlreadyUsed: true,
      status: 'already_used',
      policyOutcomeLabel: 'Already used (cannot cancel)',
      calculatedChargeInr: 0,
      ruleCitation: `Service date (${serviceLocalTimeDisplay}) has already elapsed as of request time (${requestLocalTimeDisplay}). Per Pickyourtrail policy, services already used cannot be cancelled.`,
      timingDetail,
      hoursBeforeService,
      calendarDaysBefore,
      serviceLocalTimeDisplay,
      requestLocalTimeDisplay,
    };
  }

  const meta = policiesMap.get(component.supplier_id);
  const sell = component.sell_price_inr;

  const pct = (rate: number): number => bankersRound(sell * rate);
  const fxFee = (
    amountForeign: number,
    curr: Exclude<Currency, 'INR'>,
    unitLabel: string
  ) => {
    const fx = fxTable.lookup(curr, reqDateIst);
    const inr = bankersRound(amountForeign * fx.rate);
    const fxDetail = `${curr} ${amountForeign.toLocaleString('en-IN')} (${unitLabel}) × ₹${fx.rate.toFixed(4)}/${curr} [${fx.rateDate}${fx.isFallback ? ' fallback' : ''}] = ₹${inr.toLocaleString('en-IN')}`;
    const fxFallbackWarning = fx.isFallback
      ? `${curr} rate for ${reqDateIst} not published in FX table; used latest prior rate from ${fx.rateDate} (₹${fx.rate.toFixed(4)}).`
      : undefined;
    return { inr, fxDetail, fxFallbackWarning };
  };

  switch (component.supplier_id) {
    case 'SUP-101': {
      // Free cancellation until 3 days before check-in. Within 3 days: 100%.
      if (calendarDaysBefore > 3) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} days before check-in (> 3 days). Free cancellation applies.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${calendarDaysBefore} day(s) before check-in (within 3 days). 100% of booking value charged.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-102': {
      // > 7 days: 0%. 7 to 3 days: 50%. < 3 days: 100%.
      if (calendarDaysBefore > 7) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} days prior to arrival (> 7 days). No charge.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      if (calendarDaysBefore >= 3) {
        return {
          isAlreadyUsed: false,
          status: 'partial_penalty',
          policyOutcomeLabel: '50% charge',
          calculatedChargeInr: pct(0.5),
          ruleCitation: `Cancelled ${calendarDaysBefore} days prior to arrival (between 7 and 3 days). 50% of booking value charged.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${calendarDaysBefore} day(s) prior to arrival (< 3 days). 100% of booking value charged.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-103': {
      // >= 10 days: 0%. 5 to 9 days: 50%. < 5 days: 100%.
      if (calendarDaysBefore >= 10) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} days before arrival (>= 10 days). No charge.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      if (calendarDaysBefore >= 5) {
        return {
          isAlreadyUsed: false,
          status: 'partial_penalty',
          policyOutcomeLabel: '50% charge',
          calculatedChargeInr: pct(0.5),
          ruleCitation: `Cancelled ${calendarDaysBefore} days before arrival (5 to 9 days). 50% of booking value charged.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${calendarDaysBefore} day(s) before arrival (< 5 days). 100% charged.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-104': {
      // Free up to 72 hours before check-in (15:00 local). Thereafter 100% non-refundable.
      if (hoursBeforeService >= 72) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${hoursBeforeService.toFixed(2)} hrs before check-in (${serviceLocalTimeDisplay}) — meets >= 72 hrs requirement. Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${hoursBeforeService.toFixed(2)} hrs before check-in (< 72 hrs). Full stay is non-refundable.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-105': {
      // Free cancellation up to 7 days before travel date. After that, 100%.
      if (calendarDaysBefore >= 7) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} days before check-in (>= 7 days). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${calendarDaysBefore} days before check-in (< 7 days). 100% charged.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-106': {
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: 'Non-refundable rate. No refunds for cancellations or modifications.',
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-107': {
      // Free cancellation up to 5 days before check-in. Within 5 days: 100%.
      if (calendarDaysBefore >= 5) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} days before check-in (>= 5 days). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${calendarDaysBefore} day(s) before check-in (< 5 days). 100% charged.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-108': {
      // Free until 14 days before arrival. 13 to 7 days: 30%. < 7 days: 100%.
      if (calendarDaysBefore >= 14) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} days before arrival (>= 14 days). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      if (calendarDaysBefore >= 7) {
        return {
          isAlreadyUsed: false,
          status: 'partial_penalty',
          policyOutcomeLabel: '30% charge',
          calculatedChargeInr: pct(0.3),
          ruleCitation: `Cancelled ${calendarDaysBefore} days before arrival (13 to 7 days window). 30% of total stay charged.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${calendarDaysBefore} day(s) before arrival (< 7 days). 100% of total stay charged.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-109': {
      // VAGUE POLICY: "Cancellation charges apply within 7 days of arrival."
      if (calendarDaysBefore > 7) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} days before arrival (> 7 days). Outside the 7-day penalty window.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'needs_review',
        policyOutcomeLabel: 'Vague policy — review needed',
        calculatedChargeInr: null,
        estimatedRangeInr: { min: 0, max: sell },
        ruleCitation: `Cancelled ${calendarDaysBefore} day(s) before arrival (within 7 days). Supplier policy states "Cancellation charges apply within 7 days of arrival" without specifying percentage or nights. Confirm charge with Alpine Lodge Interlaken or apply override.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-110': {
      // Free until 2 days before check-in. After that: 100%.
      if (calendarDaysBefore >= 2) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} days before check-in (>= 2 days). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${calendarDaysBefore} day(s) before check-in (< 2 days). 100% charged.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-201': {
      // Phi Phi: Full refund if >= 24 hours before tour start time. Within 24 hours: 100%.
      if (hoursBeforeService >= 24) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before start (${serviceLocalTimeDisplay}) — >= 24 hrs. Full refund.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before start (${requestLocalTimeDisplay} vs ${serviceLocalTimeDisplay}) — strictly < 24 hrs. No refund.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-202':
    case 'SUP-203':
    case 'SUP-206': {
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: meta?.raw_text || 'Non-refundable once booked/issued.',
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-204': {
      // Night Safari: Free up to 48 hours before visit. Within 48 hours: 100%.
      if (hoursBeforeService >= 48) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before visit (>= 48 hrs). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before visit (< 48 hrs). No refund.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-205': {
      // Mount Batur: Cancel 2 or more days before trek for full refund. Within 2 days: 50% refund (50% charge).
      if (calendarDaysBefore >= 2) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} days before trek (>= 2 days). Full refund.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'partial_penalty',
        policyOutcomeLabel: '50% charge',
        calculatedChargeInr: pct(0.5),
        ruleCitation: `Cancelled ${calendarDaysBefore} day(s) before trek (< 2 days). 50% refund (50% charge).`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-207': {
      // Jungfraujoch: Free until 24 hours before departure. Afterwards 100% charged.
      if (hoursBeforeService >= 24) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before departure (>= 24 hrs). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before departure (< 24 hrs). 100% charged.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-301': {
      // Siam Smooth Transfers: Free up to 24 hours before pickup. Within 24 hours: THB 1,500 per transfer.
      if (hoursBeforeService >= 24) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before pickup (>= 24 hrs). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      const fee = fxFee(1500, 'THB', '1 transfer');
      const capped = Math.min(fee.inr, sell);
      return {
        isAlreadyUsed: false,
        status: 'partial_penalty',
        policyOutcomeLabel: 'THB 1,500 fee',
        calculatedChargeInr: capped,
        ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before pickup (< 24 hrs). Flat fee of THB 1,500 per transfer applies.`,
        fxDetail: fee.fxDetail,
        fxFallbackWarning: fee.fxFallbackWarning,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-302': {
      // Lion City Airport Limo: Free until 12 hours before pickup. No refund thereafter.
      if (hoursBeforeService >= 12) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before pickup (>= 12 hrs). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before pickup (< 12 hrs). No refund.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-303': {
      // Bali Island Drivers: No charge if >= 1 day before transfer date. Same-day: 100%.
      if (calendarDaysBefore >= 1) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${calendarDaysBefore} day(s) before transfer date (>= 1 day). No charge.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Same-day cancellation (${calendarDaysBefore} days before transfer). Charged in full.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-304': {
      // EuroShuttle Transfers: Free up to 48 hours before pickup; 100% thereafter.
      if (hoursBeforeService >= 48) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before pickup (>= 48 hrs). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before pickup (< 48 hrs). 100% charged.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-401':
    case 'SUP-406': {
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: meta?.raw_text || 'Fare is non-refundable.',
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-402': {
      // Singapore Airlines (Lite fare): SGD 200 per passenger before departure.
      const fee = fxFee(200 * travellers, 'SGD', `${travellers} pax × SGD 200`);
      const capped = Math.min(fee.inr, sell);
      return {
        isAlreadyUsed: false,
        status: capped >= sell ? 'non_refundable' : 'partial_penalty',
        policyOutcomeLabel: `SGD 200 × ${travellers} pax`,
        calculatedChargeInr: capped,
        ruleCitation: `Cancelled before departure. Airline penalty is SGD 200 per passenger (${travellers} pax).`,
        fxDetail: fee.fxDetail,
        fxFallbackWarning: fee.fxFallbackWarning,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-403': {
      // Emirates (Saver fare): USD 150 per passenger before departure.
      const fee = fxFee(150 * travellers, 'USD', `${travellers} pax × USD 150`);
      const capped = Math.min(fee.inr, sell);
      return {
        isAlreadyUsed: false,
        status: capped >= sell ? 'non_refundable' : 'partial_penalty',
        policyOutcomeLabel: `USD 150 × ${travellers} pax`,
        calculatedChargeInr: capped,
        ruleCitation: `Cancelled before departure. Airline penalty is USD 150 per passenger (${travellers} pax).`,
        fxDetail: fee.fxDetail,
        fxFallbackWarning: fee.fxFallbackWarning,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-404': {
      // Lufthansa (Flex fare): Fully refundable > 24h before departure. Within 24h: EUR 120/pax.
      if (hoursBeforeService > 24) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before departure (> 24 hrs). Flex fare is fully refundable.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      const fee = fxFee(120 * travellers, 'EUR', `${travellers} pax × EUR 120`);
      const capped = Math.min(fee.inr, sell);
      return {
        isAlreadyUsed: false,
        status: 'partial_penalty',
        policyOutcomeLabel: `EUR 120 × ${travellers} pax`,
        calculatedChargeInr: capped,
        ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before departure (<= 24 hrs). EUR 120 per passenger penalty applies.`,
        fxDetail: fee.fxDetail,
        fxFallbackWarning: fee.fxFallbackWarning,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-405': {
      // IndiGo (Flexi fare): Free up to 72 hours before departure. Within 72h: INR 3,500 per passenger.
      if (hoursBeforeService >= 72) {
        return {
          isAlreadyUsed: false,
          status: 'free',
          policyOutcomeLabel: '0% charge',
          calculatedChargeInr: 0,
          ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before departure (>= 72 hrs). Free cancellation.`,
          timingDetail,
          hoursBeforeService,
          calendarDaysBefore,
          serviceLocalTimeDisplay,
          requestLocalTimeDisplay,
        };
      }
      const feeInr = Math.min(3500 * travellers, sell);
      return {
        isAlreadyUsed: false,
        status: 'partial_penalty',
        policyOutcomeLabel: `INR 3,500 × ${travellers} pax`,
        calculatedChargeInr: feeInr,
        ruleCitation: `Cancelled ${hoursBeforeService.toFixed(1)} hrs before departure (< 72 hrs). Penalty is INR 3,500 per passenger (${travellers} pax = ₹${(3500 * travellers).toLocaleString('en-IN')}).`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-407': {
      // KLM (Standard fare): EUR 75 per passenger before departure.
      const fee = fxFee(75 * travellers, 'EUR', `${travellers} pax × EUR 75`);
      const capped = Math.min(fee.inr, sell);
      return {
        isAlreadyUsed: false,
        status: capped >= sell ? 'non_refundable' : 'partial_penalty',
        policyOutcomeLabel: `EUR 75 × ${travellers} pax`,
        calculatedChargeInr: capped,
        ruleCitation: `Cancelled before departure. Airline penalty is EUR 75 per passenger (${travellers} pax).`,
        fxDetail: fee.fxDetail,
        fxFallbackWarning: fee.fxFallbackWarning,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-501': {
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: 'Visa fees and service charges are non-refundable once the application is submitted.',
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    case 'SUP-601': {
      return {
        isAlreadyUsed: false,
        status: 'non_refundable',
        policyOutcomeLabel: '100% charge',
        calculatedChargeInr: sell,
        ruleCitation: 'Policy premium is non-refundable once the policy is issued.',
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }

    default: {
      // Missing supplier policy (e.g., SUP-299 Krabi Kayak Adventures)
      return {
        isAlreadyUsed: false,
        status: 'needs_review',
        policyOutcomeLabel: 'Policy missing — review needed',
        calculatedChargeInr: null,
        estimatedRangeInr: { min: 0, max: sell },
        ruleCitation: `No policy found in supplier_policies.md for ${component.supplier_id} (${component.supplier_name}). Verify terms directly with supplier before finalizing refund.`,
        timingDetail,
        hoursBeforeService,
        calendarDaysBefore,
        serviceLocalTimeDisplay,
        requestLocalTimeDisplay,
      };
    }
  }
}
