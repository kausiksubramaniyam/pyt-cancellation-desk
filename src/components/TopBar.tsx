import { Download } from 'lucide-react';

export type AppTab = 'queue' | 'examples' | 'reference' | 'calculator';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onExportCsv: () => void;
}

const NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'queue', label: 'Requests Queue' },
  { id: 'examples', label: 'Worked Examples' },
  { id: 'reference', label: 'Bookings & Policies' },
  { id: 'calculator', label: 'New Calculation' },
];

export function TopBar({ activeTab, onSelectTab, onExportCsv }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-8 bg-white border-b border-slate-200 px-6 h-14">
      <button
        type="button"
        onClick={() => onSelectTab('queue')}
        className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
      >
        Pickyourtrail
      </button>

      <nav className="flex items-center gap-6 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                isActive
                  ? 'border-teal-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          Export Report
        </button>
      </div>
    </header>
  );
}
