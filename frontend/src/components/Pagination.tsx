import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
  page: number;
  /** Items per page. */
  limit: number;
  /** Items in all the pages. */
  total: number;
  onPage: (page: number) => void;
}

/** "Showing 26–50 of 120" and buttons to go to the previous and the next page. */
export function Pagination({ page, limit, total, onPage }: Readonly<PaginationProps>) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const first = total === 0 ? 0 : (page - 1) * limit + 1;
  const last = Math.min(total, page * limit);
  const button =
    'flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm">
      <span className="text-slate-500">
        Showing {first}–{last} of {total}
      </span>
      {pages > 1 && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={button}
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
          >
            <ChevronLeft className="size-4" /> Previous
          </button>
          <span className="text-slate-500">
            Page {page} of {pages}
          </span>
          <button
            type="button"
            className={button}
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
          >
            Next <ChevronRight className="size-4" />
          </button>
        </div>
      )}
    </nav>
  );
}
