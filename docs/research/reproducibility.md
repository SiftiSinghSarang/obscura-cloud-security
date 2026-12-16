# Reproducibility Guide

Every OBSCURA experiment stores its exact configuration (`config.json`), deterministic random seed sequence, dataset SHA-256 checksums, Python/OS/CPU environment (`ENVIRONMENT.json`), and pinned dependency versions (`backend/requirements.txt`).

## Clean-Install Reproduction Steps

```bash
# 1. Install pinned Python backend dependencies
cd backend
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 2. Verify unit & optimality test suite
.venv/bin/pytest ../tests -v

# 3. Reproduce Quick Pilot (5 seeds)
cd ..
backend/.venv/bin/python experiments/scripts/run_experiments.py \
  --config experiments/config/quick_experiment.yaml

# 4. Reproduce Full 30-Seed Research Matrix
backend/.venv/bin/python experiments/scripts/run_experiments.py \
  --config experiments/config/full_research_matrix.yaml

# 5. Re-run Independent SciPy Statistical Analysis on Raw CSV
backend/.venv/bin/python experiments/scripts/analyze_results.py \
  --input experiments/results/quick_pilot/raw_trials.csv
```

## Verification Checks
- Re-running any configuration with identical `seed_start`, `num_seeds`, `scenarios`, and `dataset_sizes` must reproduce identical SHA-256 `dataset_checksums` and identical deterministic algorithm outcomes (excluding natural wall-clock `execution_time_ms` jitter).
