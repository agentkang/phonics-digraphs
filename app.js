/* digraphs — APP CONFIG ONLY (activity-only, no diagnostics).
 * All reusable behavior lives in harness.js (window.PG). This loads the
 * corpus-derived content, validates it, and starts the staged Sound Weld session
 * (L1 sh / L2 ch / L3 th / L4 mixed). Words are age-5 picturable; emoji are the
 * v1 placeholders — real art is a later gated pass. */

let CONTENT = null;

function startActivity() {
  const host = document.getElementById('app');
  const check = PG.validateContent(CONTENT, { minWords: 2 });
  if (!check.playable.length) {
    host.innerHTML = '<p class="act-sub">No playable targets — content needs words.</p>';
    return;
  }
  PG.runDigraphSession(host, { content: CONTENT, playable: check.playable, maxPerStage: 4 });
}
window.startActivity = startActivity;

// content is inlined (content.js -> window.PG_CONTENT); no fetch, works on file://
CONTENT = window.PG_CONTENT;
PG.stage.mount();
startActivity();
