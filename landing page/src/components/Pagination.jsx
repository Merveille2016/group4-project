// Page numbers to show: all of them when there are few, otherwise the first,
// the last and the ones around the current page, with gaps in between
function pageNumbers(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const near = [page - 1, page, page + 1].filter((n) => n > 1 && n < pages)
  const list = [1]
  if (near[0] > 2) list.push('gap-start')
  list.push(...near)
  if (near.at(-1) < pages - 1) list.push('gap-end')
  list.push(pages)
  return list
}

function Pagination({ page, pages, onPage, label, disabled = false }) {
  if (pages <= 1) return null
  return (
    <nav className="pagination" aria-label={label}>
      <button type="button" onClick={() => onPage(page - 1)} disabled={disabled || page === 1}>‹ Previous</button>
      <ul>
        {pageNumbers(page, pages).map((n) => (typeof n === 'string' ? (
          <li key={n} className="pagination-gap" aria-hidden="true">…</li>
        ) : (
          <li key={n}>
            <button
              type="button"
              aria-label={`Page ${n}`}
              aria-current={n === page ? 'page' : undefined}
              onClick={() => onPage(n)}
              disabled={disabled}
            >
              {n}
            </button>
          </li>
        )))}
      </ul>
      <button type="button" onClick={() => onPage(page + 1)} disabled={disabled || page === pages}>Next ›</button>
    </nav>
  )
}

export default Pagination
