/* ═══════════════════════════════════════════════════════════════════════════════
   BFHL Hierarchy Processor — Frontend Logic
   ═══════════════════════════════════════════════════════════════════════════════ */

// ─── DOM Elements ────────────────────────────────────────────────────────────
const dataInput = document.getElementById("data-input");
const submitBtn = document.getElementById("submit-btn");
const clearBtn = document.getElementById("clear-btn");
const exampleBtn = document.getElementById("example-btn");
const errorBanner = document.getElementById("error-banner");
const errorText = document.getElementById("error-text");
const resultsSection = document.getElementById("results-section");

// API base URL — uses same origin when served from Express,
// change this to your hosted URL if frontend is hosted separately.
const API_URL = window.location.origin;

// ─── Example Data ────────────────────────────────────────────────────────────
const EXAMPLE_DATA = `A->B, A->C, B->D, C->E, E->F,
X->Y, Y->Z, Z->X,
P->Q, Q->R,
G->H, G->H, G->I,
hello, 1->2, A->`;

// ─── Event Listeners ─────────────────────────────────────────────────────────
submitBtn.addEventListener("click", handleSubmit);
clearBtn.addEventListener("click", handleClear);
exampleBtn.addEventListener("click", () => {
  dataInput.value = EXAMPLE_DATA;
  dataInput.focus();
});

// Allow Ctrl+Enter / Cmd+Enter to submit
dataInput.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    handleSubmit();
  }
});

// ─── Submit Handler ──────────────────────────────────────────────────────────
async function handleSubmit() {
  hideError();
  const raw = dataInput.value.trim();

  if (!raw) {
    showError("Please enter at least one node pair (e.g. A->B).");
    return;
  }

  // Parse input: split by commas or newlines, filter blanks
  const entries = raw
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (entries.length === 0) {
    showError("No valid entries found. Enter node pairs like A->B separated by commas or newlines.");
    return;
  }

  // UI: show loading state
  setLoading(true);

  try {
    const response = await fetch(`${API_URL}/bfhl`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: entries }),
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      throw new Error(errBody.error || `Server responded with ${response.status}`);
    }

    const result = await response.json();
    renderResults(result);
  } catch (err) {
    showError(err.message || "Failed to connect to API. Is the server running?");
    resultsSection.hidden = true;
  } finally {
    setLoading(false);
  }
}

// ─── Render Results ──────────────────────────────────────────────────────────
function renderResults(data) {
  resultsSection.hidden = false;

  // Summary stats
  document.getElementById("val-trees").textContent = data.summary?.total_trees ?? 0;
  document.getElementById("val-cycles").textContent = data.summary?.total_cycles ?? 0;
  document.getElementById("val-largest").textContent = data.summary?.largest_tree_root || "—";
  document.getElementById("val-invalid").textContent = data.invalid_entries?.length ?? 0;

  // Identity
  document.getElementById("id-user").textContent = data.user_id || "—";
  document.getElementById("id-email").textContent = data.email_id || "—";
  document.getElementById("id-roll").textContent = data.college_roll_number || "—";

  // Hierarchies
  const container = document.getElementById("hierarchies-container");
  container.innerHTML = "";

  if (data.hierarchies && data.hierarchies.length > 0) {
    data.hierarchies.forEach((h, i) => {
      const item = document.createElement("div");
      item.className = "hierarchy-item";
      item.style.animationDelay = `${0.05 * i}s`;

      const isCycle = h.has_cycle === true;

      item.innerHTML = `
        <div class="hierarchy-header">
          <div class="hierarchy-header-left">
            <div class="root-badge ${isCycle ? "cycle" : ""}">${escapeHtml(h.root)}</div>
            <div class="hierarchy-meta">
              <span class="hierarchy-root-label">Root: ${escapeHtml(h.root)}</span>
              <span class="hierarchy-type ${isCycle ? "cycle-type" : "tree-type"}">
                ${isCycle ? "⚠ Cyclic Group" : "✓ Valid Tree"}
              </span>
            </div>
          </div>
          ${isCycle
            ? `<span class="cycle-badge">🔄 Cycle</span>`
            : `<span class="depth-badge">📏 Depth: ${h.depth}</span>`
          }
        </div>
        <div class="hierarchy-body">
          ${isCycle
            ? `<div class="cycle-message">🔄 Cycle detected — all nodes in this group form a circular dependency. Tree cannot be constructed.</div>`
            : renderTreeView(h.tree)
          }
        </div>
      `;
      container.appendChild(item);
    });
  } else {
    container.innerHTML = `<p style="color: var(--text-muted); font-style: italic;">No hierarchies to display.</p>`;
  }

  // Invalid entries
  const invalidContainer = document.getElementById("invalid-container");
  invalidContainer.innerHTML = renderTags(data.invalid_entries, "invalid");

  // Duplicate edges
  const dupContainer = document.getElementById("duplicate-container");
  dupContainer.innerHTML = renderTags(data.duplicate_edges, "duplicate");

  // Raw JSON
  document.getElementById("raw-json").textContent = JSON.stringify(data, null, 2);

  // Smooth scroll to results
  resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ─── Tree View Renderer (recursive) ──────────────────────────────────────────
function renderTreeView(tree) {
  if (!tree || Object.keys(tree).length === 0) {
    return `<p style="color: var(--text-muted); font-style: italic;">Empty tree</p>`;
  }

  function buildUl(obj, isRoot = false) {
    const keys = Object.keys(obj);
    if (keys.length === 0) return "";

    let html = "<ul>";
    for (const key of keys) {
      const children = obj[key];
      const hasChildren = children && Object.keys(children).length > 0;
      html += `<li>
        <span class="tree-node ${isRoot ? "root-node" : ""}">
          ${isRoot ? "🌳 " : ""}${escapeHtml(key)}
          ${hasChildren ? "" : ' <span style="opacity:0.4;font-size:0.7rem;">(leaf)</span>'}
        </span>
        ${hasChildren ? buildUl(children) : ""}
      </li>`;
    }
    html += "</ul>";
    return html;
  }

  return `<div class="tree-view">${buildUl(tree, true)}</div>`;
}

// ─── Tags Renderer ───────────────────────────────────────────────────────────
function renderTags(arr, type) {
  if (!arr || arr.length === 0) {
    return `<span class="tag tag-none">None</span>`;
  }
  return arr
    .map((item) => `<span class="tag tag-${type}">${escapeHtml(item)}</span>`)
    .join("");
}

// ─── Utility Functions ───────────────────────────────────────────────────────
function showError(msg) {
  errorText.textContent = msg;
  errorBanner.hidden = false;
}

function hideError() {
  errorBanner.hidden = true;
}

function handleClear() {
  dataInput.value = "";
  resultsSection.hidden = true;
  hideError();
  dataInput.focus();
}

function setLoading(loading) {
  const btnText = submitBtn.querySelector(".btn-text");
  const btnLoader = submitBtn.querySelector(".btn-loader");
  if (loading) {
    btnText.hidden = true;
    btnLoader.hidden = false;
    submitBtn.disabled = true;
  } else {
    btnText.hidden = false;
    btnLoader.hidden = true;
    submitBtn.disabled = false;
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}
