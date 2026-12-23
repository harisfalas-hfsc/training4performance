<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules

- Season plan, match benchmarks, return-to-play details and briefing notes live in one `ScPlan` object stored in `workspace_data.sc_plan` and travel with the workspace snapshot (`performance.ts` → `usage.ts`). Why: one sync path, offline cache and demo sandbox for everything.
- Planning rules are pure functions in `src/lib/periodization.ts` (unit-tested); anything that reads the stores goes in `src/data/sc.ts`. Why: rules stay testable without a browser.
- Planning code never computes training load; it reads `gpsRowLoad` / `loadSummary` results or raw GPS metres. Why: the load model is the single source of truth.
