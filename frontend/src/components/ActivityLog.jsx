import { useState } from "react";
import Pagination, { PAGE_SIZE } from "./Pagination";

export default function ActivityLog({ logs, onClear }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [pageState, setPageState] = useState({ source: logs, page: 1 });
  const currentPage = pageState.source === logs ? pageState.page : 1;
  const pageCount = Math.max(1, Math.ceil(logs.length / PAGE_SIZE));
  const page = Math.min(currentPage, pageCount);
  const pageStart = (page - 1) * PAGE_SIZE;
  const pageLogs = logs.slice(pageStart, pageStart + PAGE_SIZE);

  return (
    <section className="activity-card">
      <div className="activity-header">
        <div className="activity-intro">
          <h2>Activity Logs</h2>
          <p>Recent discount activation and deactivation history.</p>
        </div>
        <div className="activity-header-actions">
          {isExpanded && (
            <button className="clear-button" onClick={onClear} disabled={!logs.length}>
              Clear Log
            </button>
          )}
          <button
            className="activity-view-button"
            onClick={() => setIsExpanded((expanded) => !expanded)}
            aria-expanded={isExpanded}
          >
            {isExpanded ? "Hide history" : "View history"}
            <span className="activity-view-icon" aria-hidden="true">
              {isExpanded ? "↑" : "↓"}
            </span>
          </button>
        </div>
      </div>

      {isExpanded && (
        <>
          {!logs.length ? (
            <div className="activity-empty">
              <span>✓</span>
              <p>No activity yet.</p>
            </div>
          ) : (
            <ul className="activity-list">
              {pageLogs.map((item, idx) => (
                <li key={`${item.id}-${item.time}-${idx}`}>
                  <span className={`activity-icon ${item.success ? "success" : "failed"}`}>
                    {item.success ? "✓" : "×"}
                  </span>
                  <div className="activity-content">
                    <div>
                      <strong>{item.name}</strong>
                      <code>{item.code}</code>
                      <span className={item.success ? "log-success" : "log-failed"}>
                        {item.success ? "SUCCESS" : "FAILED"}
                      </span>
                    </div>
                    <p>{item.message}</p>
                  </div>
                  <time>{new Date(item.time).toLocaleString()}</time>
                </li>
              ))}
            </ul>
          )}
          <Pagination
            ariaLabel="Activity log pages"
            currentPage={page}
            onPageChange={(nextPage) => setPageState({ source: logs, page: nextPage })}
            totalItems={logs.length}
            totalPages={pageCount}
          />
        </>
      )}
    </section>
  );
}