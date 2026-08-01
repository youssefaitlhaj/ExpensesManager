/**
 * Recharts' default tooltip is a white box with a grey border, which reads
 * as a browser artifact next to the app's own navy-and-white surfaces. Used
 * by every Recharts chart in the app (the category donut, and now the
 * savings/forecast line charts).
 */
export const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#0d1b2e',
  border: 'none',
  borderRadius: '0.5rem',
  padding: '0.5rem 0.75rem',
  fontSize: '0.8125rem',
  boxShadow: '0 8px 24px -8px rgb(13 27 46 / 0.5)',
}

export const CHART_TOOLTIP_ITEM_STYLE = { color: '#ffffff' }
