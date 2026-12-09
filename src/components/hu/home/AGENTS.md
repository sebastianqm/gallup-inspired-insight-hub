# Home presentation
- Home sections share HomeFilters and timeframe.rules; tested home-analysis.rules handles shared full-survey windows, supplemental pulse plot points, heatmap bands, and cycle presentation so selection stays independent of focus and never changes agent behavior.
- Home analyst uses tested home-analyst.rules templates over existing data; provenance labels equivalent SQL as unexecuted, and shared chooser/chart state makes actions real without agent changes.
- Home is the only manager analytics page; /insights redirects and MERGED_INTO_HOME hides it, for one clear view.
- Home owns the analyst panel's expansion state, initially collapsed, so its header shortcut opens and focuses the input while hiding content preserves questions and answers.
- Home time frames: pure timeframe.rules.ts (full surveys for every headline metric in all-12 and single-item views, pulses only as supplemental item plot points, Latest/3/6/12 windows, Previous/Last year/Baseline compares, Company/Same function benchmark with a 3-team privacy floor); Home reads them through one shared HomeFilters context.
- Gallup priority is pyramidPriority (lowest of Q01-Q06, tie lower item; all six 4.0+ means lowest of 12); analyze() uses it on the default Last 6 full-survey window so Home, builder and recommender agree.
