# Wealdmere people review - app

```bash
just dev 2026 12      # http://localhost:5173
```

- `/` interactive report. `/poster` the 2560x1440 image. The address holds the filters.
- `src/data.ts` rebuilds the monthly table from one record per colleague and computes every figure.
- `src/charts.tsx` draws the charts. Colour means reason for leaving and nothing else.
- `interact.mjs` checks filters, drill, keyboard and empty states against its own recomputation.
