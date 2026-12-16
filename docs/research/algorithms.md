# Prioritization Algorithms

All five algorithms operate on the same set of disjoint per-resource remediation bundles $\mathcal{B} = \{b_1, \dots, b_n\}$, where each bundle $b_i$ has engineering effort $h_i > 0$, simulated CAD cost $c_i = 145 \cdot h_i$, modeled risk reduction $\Delta R_i$, maximum severity rank $s_i \in \{1, 2, 3, 4\}$, and critical finding count $k_i$.

## Algorithm A — Severity-First Prioritization
- **Formulation:** Sort bundles descending by $(s_i, k_i, \Delta R_i, -h_i)$ and greedily select while budget $B$ and hour cap $H$ permit.
- **Complexity:** Time $O(n \log n)$, Space $O(n)$.
- **Assumptions:** Severity labels capture urgency uniformly across assets.
- **Advantages:** Simple, familiar to triage teams, rapidly lowers headline critical count.
- **Limitations:** Ignores asset context, data sensitivity, blast radius, and engineering cost.

## Algorithm B — Context-Aware Weighted Risk Prioritization
- **Formulation:** Sort bundles descending by $(\Delta R_i, \max_{f \in b_i} r_f, -h_i)$ and greedily select within $(B, H)$.
- **Complexity:** Time $O(n \log n)$, Space $O(n)$.
- **Assumptions:** Five normalized context factors accurately differentiate organizational risk.
- **Advantages:** Focuses remediation on production, high-sensitivity, exposed crown jewels.
- **Limitations:** Ignores implementation effort; sensitive to weight calibration.

## Algorithm C — Risk-Reduction-per-Effort Prioritization
- **Formulation:** Sort bundles descending by efficiency ratio $\rho_i = \Delta R_i / h_i$ and greedily select within $(B, H)$.
- **Complexity:** Time $O(n \log n)$, Space $O(n)$.
- **Assumptions:** Engineering hours are the primary binding constraint.
- **Advantages:** High modeled risk reduction per CAD/hour; fast $O(n \log n)$ runtime.
- **Limitations:** Greedy packing can leave unused budget gaps and may defer expensive critical assets.

## Algorithm D — 0/1 Knapsack Optimization
- **Formulation:** Discretize effective capacity $C = \lfloor \min(B / \text{rate}, H) \cdot 2 \rfloor$ in 0.5-hour units and solve:
  $$\max_{x_i \in \{0,1\}} \sum_{i=1}^n x_i \Delta R_i \quad \text{s.t.} \quad \sum_{i=1}^n x_i w_i \le C$$
  via exact dynamic programming with backtracking (Martello & Toth, 1990; Kellerer et al., 2004).
- **Complexity:** Time $O(n \cdot C)$, Space $O(n \cdot C)$ (pseudo-polynomial in capacity $C$).
- **Assumptions:** Disjoint bundles satisfy strict additivity; effort discretizes cleanly at 0.5h.
- **Advantages:** Provably globally optimal for total modeled risk reduction under capacity $C$ (verified in automated tests against $O(2^n)$ exhaustive enumeration).
- **Limitations:** Pseudo-polynomial scaling for very large budgets; optimizes aggregate risk rather than critical alert count.

## Baseline E — Reproducible Random Selection
- **Formulation:** Permute $\mathcal{B}$ using deterministic `Random(seed + 99991)` and greedily add feasible bundles until budget is exhausted.
- **Complexity:** Time $O(n)$, Space $O(n)$.
- **Purpose:** Controlled lower-bound benchmark verifying all prioritized algorithms outperform unguided remediation.
