import { useEffect, useMemo, useState } from 'react';
import { NewCalculationView } from './components/NewCalculationView';
import { QueueFilter, QueueSidebar } from './components/QueueSidebar';
import { ReferenceView } from './components/ReferenceView';
import { RequestWorkbench } from './components/RequestWorkbench';
import { AppTab, TopBar } from './components/TopBar';
import { WorkedExamplesView } from './components/WorkedExamplesView';
import { calculateCancellation } from './engine/calculator';
import { WorkspaceDataset, loadWorkspaceDataset } from './engine/dataLoader';
import { AgentDecision, CalculationResult, CancellationRequest } from './types';
import { exportQueueCsv } from './utils/format';

const STORAGE_KEY_DECISIONS = 'pyt_cancel_desk_decisions_v1';
const STORAGE_KEY_ADHOC = 'pyt_cancel_desk_adhoc_v1';

function defaultDecisionFor(reqId: string): AgentDecision {
  return {
    requestId: reqId,
    settlementChoice: 'refund',
    waivePytFee: false,
    waiveReason: '',
    workflowStatus: 'pending_review',
    agentNotes: '',
    componentOverrides: {},
  };
}

export default function App() {
  const [dataset, setDataset] = useState<WorkspaceDataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('queue');
  const [selectedRequestId, setSelectedRequestId] = useState<string>('CR-9001');
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [adHocBookingId, setAdHocBookingId] = useState<string | undefined>();

  const [adHocRequests, setAdHocRequests] = useState<CancellationRequest[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_ADHOC);
      return raw ? (JSON.parse(raw) as CancellationRequest[]) : [];
    } catch {
      return [];
    }
  });

  const [decisionsById, setDecisionsById] = useState<
    Record<string, AgentDecision>
  >(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_DECISIONS);
      return raw ? (JSON.parse(raw) as Record<string, AgentDecision>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    loadWorkspaceDataset()
      .then((ds) => {
        setDataset(ds);
        if (ds.requests[0]) {
          setSelectedRequestId((curr) => curr || ds.requests[0].request_id);
        }
      })
      .catch((err) => {
        setLoadError(
          err instanceof Error ? err.message : 'Failed to load workspace data.'
        );
      });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_DECISIONS, JSON.stringify(decisionsById));
    } catch {
      // ignore storage quota errors
    }
  }, [decisionsById]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_ADHOC, JSON.stringify(adHocRequests));
    } catch {
      // ignore storage quota errors
    }
  }, [adHocRequests]);

  const allRequests = useMemo(() => {
    if (!dataset) return [];
    return [...adHocRequests, ...dataset.requests];
  }, [dataset, adHocRequests]);

  const evaluatedItems = useMemo(() => {
    if (!dataset) return [];
    return allRequests.map((req) => {
      const booking = dataset.bookingsById.get(req.booking_id)!;
      const components = dataset.componentsByBooking.get(req.booking_id) ?? [];
      const payments = dataset.paymentsByBooking.get(req.booking_id) ?? [];
      const decision =
        decisionsById[req.request_id] ?? defaultDecisionFor(req.request_id);
      const result: CalculationResult = calculateCancellation({
        request: req,
        booking,
        components,
        payments,
        fxTable: dataset.fxTable,
        policiesMap: dataset.policiesMap,
        allRequests,
        decision,
      });
      return { result, decision };
    });
  }, [dataset, allRequests, decisionsById]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluatedItems.filter(({ result }) => {
      if (filter === 'needs_review' && !result.hasUnresolvedPolicy) return false;
      if (
        filter === 'compassionate' &&
        !result.reasonAnalysis.compassionateEligible
      )
        return false;
      if (filter === 'partial_payment' && !result.isPartialPayment)
        return false;
      if (filter === 'duplicates' && result.duplicateOfRequestIds.length === 0)
        return false;
      if (filter === 'partial_trip' && result.isFullTripCancel) return false;

      if (!q) return true;
      return (
        result.request.request_id.toLowerCase().includes(q) ||
        result.booking.booking_id.toLowerCase().includes(q) ||
        result.booking.customer.toLowerCase().includes(q) ||
        result.booking.destination.toLowerCase().includes(q) ||
        result.request.reason.toLowerCase().includes(q)
      );
    });
  }, [evaluatedItems, filter, searchQuery]);

  const activeItem =
    evaluatedItems.find(
      ({ result }) => result.request.request_id === selectedRequestId
    ) ?? evaluatedItems[0];

  const handleUpdateDecision = (
    requestId: string,
    patch: Partial<AgentDecision>
  ) => {
    setDecisionsById((prev) => {
      const curr = prev[requestId] ?? defaultDecisionFor(requestId);
      const updated = { ...curr, ...patch };
      if (patch.settlementChoice === 'credit_note' && curr.workflowStatus === 'pending_review') {
        updated.workflowStatus = 'credit_note_issued';
      }
      return { ...prev, [requestId]: updated };
    });
  };

  const handleSetComponentOverride = (
    requestId: string,
    componentId: string,
    override: { chargeInr: number; note: string } | null
  ) => {
    setDecisionsById((prev) => {
      const curr = prev[requestId] ?? defaultDecisionFor(requestId);
      const nextOverrides = { ...curr.componentOverrides };
      if (override === null) {
        delete nextOverrides[componentId];
      } else {
        nextOverrides[componentId] = override;
      }
      return {
        ...prev,
        [requestId]: { ...curr, componentOverrides: nextOverrides },
      };
    });
  };

  const handleExportCsv = () => {
    if (evaluatedItems.length === 0) return;
    const csv = exportQueueCsv(evaluatedItems);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'pickyourtrail_cancellations_report.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleAddToQueue = (req: CancellationRequest) => {
    setAdHocRequests((prev) => [req, ...prev]);
    setSelectedRequestId(req.request_id);
    setActiveTab('queue');
  };

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-red-200 rounded-lg p-6 text-sm text-red-900">
          <h1 className="font-bold">Failed to load cancellation data</h1>
          <p className="mt-2 text-xs text-red-700">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="min-h-screen bg-slate-50">
        <div className="h-14 bg-white border-b border-slate-200 px-6 flex items-center">
          <span className="text-base font-bold text-slate-900">
            Pickyourtrail
          </span>
        </div>
        <div className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 h-96 bg-white border border-slate-200 rounded-lg animate-pulse" />
          <div className="lg:col-span-8 h-96 bg-white border border-slate-200 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onExportCsv={handleExportCsv}
      />

      <main className="flex-1 p-5 lg:p-6">
        {activeTab === 'queue' && (
          <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row items-start gap-5">
            <QueueSidebar
              items={filteredItems}
              selectedId={activeItem?.result.request.request_id ?? ''}
              onSelect={setSelectedRequestId}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              filter={filter}
              onFilterChange={setFilter}
            />
            {activeItem ? (
              <RequestWorkbench
                result={activeItem.result}
                decision={activeItem.decision}
                onUpdateDecision={(patch) =>
                  handleUpdateDecision(activeItem.result.request.request_id, patch)
                }
                onSetComponentOverride={(compId, override) =>
                  handleSetComponentOverride(
                    activeItem.result.request.request_id,
                    compId,
                    override
                  )
                }
                onSelectRequest={(reqId) => setSelectedRequestId(reqId)}
              />
            ) : (
              <div className="flex-1 bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
                Select a cancellation request from the queue to inspect its
                refund breakdown.
              </div>
            )}
          </div>
        )}

        {activeTab === 'examples' && <WorkedExamplesView dataset={dataset} />}

        {activeTab === 'reference' && (
          <ReferenceView
            dataset={dataset}
            onStartCalculationForBooking={(bId) => {
              setAdHocBookingId(bId);
              setActiveTab('calculator');
            }}
          />
        )}

        {activeTab === 'calculator' && (
          <NewCalculationView
            dataset={dataset}
            initialBookingId={adHocBookingId}
            onAddToQueue={handleAddToQueue}
          />
        )}
      </main>
    </div>
  );
}
