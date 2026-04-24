const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors()); // Allow all origins
app.use(express.json());
app.use(express.static(path.join(__dirname, "public"))); // Serve frontend

// ─── Identity constants (hardcoded as per spec) ──────────────────────────────
const USER_ID = "anuj_24042004";
const EMAIL_ID = "anuj@srm.edu";
const COLLEGE_ROLL_NUMBER = "RA2211003010000";

// ═══════════════════════════════════════════════════════════════════════════════
// POST /bfhl — Main endpoint
// ═══════════════════════════════════════════════════════════════════════════════
app.post("/bfhl", (req, res) => {
  try {
    const { data } = req.body;

    if (!data || !Array.isArray(data)) {
      return res.status(400).json({ error: "Request body must contain a 'data' array." });
    }

    // ── Step 1: Validate entries ────────────────────────────────────────────
    const validEdges = [];        // { parent, child, raw }
    const invalidEntries = [];
    const seenEdges = new Set();
    const duplicateEdgesSet = new Set();

    for (const raw of data) {
      // Trim whitespace first, then validate
      const trimmed = typeof raw === "string" ? raw.trim() : String(raw).trim();

      // Check valid format: exactly X->Y where X,Y are single uppercase A-Z
      const match = trimmed.match(/^([A-Z])->([A-Z])$/);

      if (!match) {
        // Invalid entry — push the original (trimmed) value
        invalidEntries.push(trimmed);
        continue;
      }

      const parent = match[1];
      const child = match[2];

      // Self-loop is invalid
      if (parent === child) {
        invalidEntries.push(trimmed);
        continue;
      }

      const edgeKey = `${parent}->${child}`;

      // ── Step 2: Detect duplicate edges ──────────────────────────────────
      if (seenEdges.has(edgeKey)) {
        duplicateEdgesSet.add(edgeKey);
        continue;
      }

      seenEdges.add(edgeKey);
      validEdges.push({ parent, child, raw: edgeKey });
    }

    // ── Step 3: Handle multi-parent (diamond) case ──────────────────────────
    // If a child already has a parent from an earlier edge, discard silently.
    const childToParent = new Map(); // child → first parent
    const effectiveEdges = [];

    for (const edge of validEdges) {
      if (childToParent.has(edge.child)) {
        // This child already has a parent — silently discard
        continue;
      }
      childToParent.set(edge.child, edge.parent);
      effectiveEdges.push(edge);
    }

    // ── Step 4: Build adjacency list & find connected components ────────────
    const adjList = new Map();   // parent → [children]
    const allNodes = new Set();

    for (const edge of effectiveEdges) {
      if (!adjList.has(edge.parent)) adjList.set(edge.parent, []);
      adjList.get(edge.parent).push(edge.child);
      allNodes.add(edge.parent);
      allNodes.add(edge.child);
    }

    // Find connected components using Union-Find
    const parentMap = new Map();
    const find = (x) => {
      if (!parentMap.has(x)) parentMap.set(x, x);
      if (parentMap.get(x) !== x) parentMap.set(x, find(parentMap.get(x)));
      return parentMap.get(x);
    };
    const union = (a, b) => {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parentMap.set(ra, rb);
    };

    for (const edge of effectiveEdges) {
      union(edge.parent, edge.child);
    }

    // Group nodes into components
    const components = new Map(); // representative → Set of nodes
    for (const node of allNodes) {
      const rep = find(node);
      if (!components.has(rep)) components.set(rep, new Set());
      components.get(rep).add(node);
    }

    // ── Step 5: Process each connected component ────────────────────────────
    const hierarchies = [];
    const childSet = new Set(childToParent.keys()); // all nodes that are children

    for (const [, compNodes] of components) {
      // Find root: a node in this component that never appears as a child
      let roots = [...compNodes].filter((n) => !childSet.has(n));

      // ── Step 5a: Cycle detection ────────────────────────────────────────
      // Use DFS to detect cycles within this component
      const hasCycle = detectCycle(compNodes, adjList);

      if (hasCycle) {
        // Pure cycle or cycle exists: use lexicographically smallest node if no root
        const root = roots.length > 0
          ? roots.sort().at(0)
          : [...compNodes].sort().at(0);

        hierarchies.push({
          root,
          tree: {},
          has_cycle: true,
        });
      } else {
        // Valid tree(s) — there should be exactly one root per component
        const root = roots.sort().at(0);
        const tree = buildTree(root, adjList);
        const depth = calcDepth(tree);

        const hierarchy = { root, tree, depth };
        // Do NOT include has_cycle for non-cyclic trees
        hierarchies.push(hierarchy);
      }
    }

    // ── Step 6: Build summary ───────────────────────────────────────────────
    const nonCyclicTrees = hierarchies.filter((h) => !h.has_cycle);
    const cyclicGroups = hierarchies.filter((h) => h.has_cycle);

    let largestTreeRoot = "";
    let maxDepth = 0;
    for (const t of nonCyclicTrees) {
      if (
        t.depth > maxDepth ||
        (t.depth === maxDepth && t.root < largestTreeRoot)
      ) {
        maxDepth = t.depth;
        largestTreeRoot = t.root;
      }
    }

    const summary = {
      total_trees: nonCyclicTrees.length,
      total_cycles: cyclicGroups.length,
      largest_tree_root: largestTreeRoot,
    };

    // ── Step 7: Respond ─────────────────────────────────────────────────────
    res.json({
      user_id: USER_ID,
      email_id: EMAIL_ID,
      college_roll_number: COLLEGE_ROLL_NUMBER,
      hierarchies,
      invalid_entries: invalidEntries,
      duplicate_edges: [...duplicateEdgesSet],
      summary,
    });
  } catch (err) {
    console.error("Error processing /bfhl:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// Helper: Detect cycle using DFS (white/gray/black coloring)
// ═══════════════════════════════════════════════════════════════════════════════
function detectCycle(compNodes, adjList) {
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map();
  for (const n of compNodes) color.set(n, WHITE);

  function dfs(node) {
    color.set(node, GRAY);
    const children = adjList.get(node) || [];
    for (const child of children) {
      if (!compNodes.has(child)) continue; // not in this component
      if (color.get(child) === GRAY) return true;  // back edge → cycle
      if (color.get(child) === WHITE && dfs(child)) return true;
    }
    color.set(node, BLACK);
    return false;
  }

  for (const node of compNodes) {
    if (color.get(node) === WHITE) {
      if (dfs(node)) return true;
    }
  }
  return false;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Helper: Build nested tree object from root using adjacency list
// ═══════════════════════════════════════════════════════════════════════════════
function buildTree(root, adjList) {
  const tree = {};
  const children = adjList.get(root) || [];
  const subtree = {};
  for (const child of children) {
    const childTree = buildTree(child, adjList);
    Object.assign(subtree, childTree);
  }
  tree[root] = subtree;
  return tree;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Helper: Calculate depth (number of nodes on longest root-to-leaf path)
// ═══════════════════════════════════════════════════════════════════════════════
function calcDepth(tree) {
  const keys = Object.keys(tree);
  if (keys.length === 0) return 0;
  // tree has one key (the root), whose value is its children subtree
  const root = keys[0];
  const children = tree[root];
  const childKeys = Object.keys(children);
  if (childKeys.length === 0) return 1; // leaf
  let maxChildDepth = 0;
  for (const ck of childKeys) {
    const d = calcDepth({ [ck]: children[ck] });
    if (d > maxChildDepth) maxChildDepth = d;
  }
  return 1 + maxChildDepth;
}

// ─── Fallback: serve frontend for any other route ────────────────────────────
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ─── Start server ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
