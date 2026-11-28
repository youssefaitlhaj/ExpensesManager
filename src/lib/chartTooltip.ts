/**
 * Recharts' default tooltip is a white box with a grey border, which reads
 * as a browser artifact next to the app's themed surfaces; it takes the theme's ink and surface. Used
 * by every Recharts chart in the app (the category donut, and now the
 * savings/forecast line charts).
 */
export const CHART_TOOLTIP_STYLE = {
  backgroundColor: 'rgb(var(--ink))',
  border: 'none',
  borderRadius: '0.5rem',
  padding: '0.5rem 0.75rem',
  fontSize: '0.8125rem',
  boxShadow: '0 8px 24px -8px rgb(0 0 0 / 0.4)',
}

export const CHART_TOOLTIP_ITEM_STYLE = { color: 'rgb(var(--surface))' }
