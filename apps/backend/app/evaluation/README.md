# Offline face-search evaluation

This package compares a baseline and a candidate face-search adapter against a
local, labeled dataset. Each role declares a fixed production distance threshold
or an F1 threshold selected on `calibration`. Both thresholds are frozen for
`test`. These evaluation policies do not change the production face-distance
thresholds in `app/services/event_face_store.py`.

## Run the CLI

From `apps/backend`, copy the example config and run:

```bash
cp evaluation.example.toml evaluation.toml
python -m app.evaluation --config evaluation.toml
```

The config paths are resolved relative to the config file:

```toml
manifest = "evaluation-manifest.toml"
output_dir = "evaluation-runs/example"

[baseline]
name = "dlib-production-baseline"
policy = "production_distance"
threshold = 0.6

[candidate]
name = "face-search-candidate"
policy = "calibrate_f1"
```

Policy settings belong inside `[baseline]` or `[candidate]`, independently:

- `policy = "calibrate_f1"` is the default when omitted. Do not provide
  `threshold` with this policy. Without `factory`, it selects the legacy
  `FaceSearchAdapter`, with `1 - distance` scores and a `>=` score comparator.
- `policy = "production_distance"` defaults to raw distance `threshold = 0.6`.
  Without `factory`, it selects `DlibProductionAdapter`, returning `-distance`
  scores. The evaluator applies `score > -threshold`, preserving the historical evaluator's
  strict `distance < 0.6` boundary. This adapter requires exactly one reference
  per identity, uses only its first encoded face, and compares it with all
  detected scan faces. Prepare references containing exactly one face.

The example compares historical decisions with a recalibrated policy using the
same underlying face model. This is a policy comparison, not a model
improvement; the adapters also differ in reference aggregation when multiple
faces or references are allowed. No real benchmark result is supplied.

To compare another implementation, set `factory = "module:attribute"`; the callable is
constructed with `name` and any values in `[candidate.options]`. An adapter must
return one finite, higher-is-better score per gallery identity and must not make
its own thresholded match decision. The optional local-only
`app.evaluation.yunet_auraface:YunetAuraFaceAdapter` uses YuNet detection and
alignment with AuraFace cosine embeddings. For the candidate comparison example,
install **both** `requirements.txt` and `requirements-candidate.txt` in the same
environment: its Dlib baseline needs the base `dlib`/`face_recognition`
dependencies. From `apps/backend`, in an activated separate environment:

```sh
python -m pip install -r requirements.txt -r requirements-candidate.txt
```

An existing backend development environment with working native baseline
dependencies can instead install the optional candidate requirements. Installing
only `requirements-candidate.txt` in a fresh environment supports candidate-only
smoke checks, not this baseline/candidate comparison. Provide explicit local
model paths; the adapter never downloads weights. The default image bound is
1000 pixels; only when YuNet detects zero faces, it retries larger images at a
320-pixel bound and maps landmarks back before alignment. Detector confidence
remains `0.9`; recognition similarity has no default decision threshold.
See the [candidate config](../../evaluation.candidate.example.toml)
and [calibration guide](../../../../docs/calibration-collection.md).

For the separate public calibration workflow, follow the
[LFW protocol](../../../../docs/lfw-calibration.md) and review the
[frozen calibration result](../../../../docs/lfw-calibration-result.md).
Public pairs select the threshold before the private comparison; carry that
unchanged value into `fixed_similarity` with
`threshold_source = "external_calibration"` and `mode = "test_only"`.
Private test labels then measure the fixed policy rather than selecting its
threshold. YuNet/AuraFace remains an evaluation-only adapter: the production
application has not migrated to this model or threshold.
The [private comparison result](../../../../docs/yunet-auraface-comparison.md)
records the aggregate tradeoffs and the decision to retain the production model.

For a complete six-file placeholder manifest and manual ground-truth workflow,
see [dataset preparation](../../../../docs/evaluation-dataset.md). The snippet
below illustrates the schema; its paths are placeholders.

## Dlib public calibration and score replay

Follow the [Dlib calibration protocol](../../../../docs/dlib-calibration.md)
and [frozen result](../../../../docs/dlib-calibration-result.md): verify the
local public LFW data and image hashes, freeze the protocol before inference,
then calibrate the historical encoder. The event API uses the selected distance
`0.5567551387797269` to separate primary photos from review photos.

The [threshold replay protocol](../../../../docs/dlib-threshold-replay.md) and
[replay result](../../../../docs/dlib-threshold-replay-result.md) apply the
approved calibration receipt to previously recorded scores. Replay does not
rerun inference or measure new latency. The independent
[public component profiling protocol](../../../../docs/component-profiling.md)
and [profiling result](../../../../docs/component-profiling-result.md) diagnose
encoder stages on a frozen public sample without selecting a threshold. These
250×250 public timings do not explain private 1000px multi-face workloads.

## Event search

To compare ADR-011 with the historical dlib pipeline, keep the example baseline
and replace its candidate table with the following configuration.

```toml
[candidate]
name = "event-search"
factory = "app.evaluation.event_search:EventSearchAdapter"
policy = "production_distance"
threshold = 0.6
```

Use one single-person selfie per identity and original event photos as scans.
The adapter caches reference vectors and scores the closest detected face per
identity using float32 vectors. The evaluator uses strict distance below 0.6,
where the API includes equality. Run a second comparison in a fresh output
directory at 0.5567551387797269 for primary results alone. Report false
negatives, false positives, no-face counts and errors for both cuts on new
identities across events. Avoid tuning on those test labels. Scan timings
include event encoding, which production performs during import.

## Local manifest

The manifest is TOML version 1. All media must be local files below
`media_root`; URLs and paths that escape that directory are rejected.

```toml
version = 1
media_root = "evaluation-media"

[[references]]
id = "alice-cal-reference"
identity = "alice"
path = "calibration/alice-reference.jpg"
split = "calibration"

[[references]]
id = "bob-test-reference"
identity = "bob"
path = "test/bob-reference.jpg"
split = "test"

[[scans]]
id = "alice-positive-calibration"
path = "calibration/alice-scan.jpg"
split = "calibration"
expected_identities = ["alice"]

[[scans]]
id = "bob-positive-test"
path = "test/bob-scan.jpg"
split = "test"
expected_identities = ["bob"]

[[scans]]
id = "negative-test"
path = "test/no-enrolled-identity.jpg"
split = "test"
expected_identities = []
```

Each expected identity needs a reference in the same split. Calibration and test
must contain disjoint identities, and the loader hashes media to reject the same
file content reused across the two splits. The manifest must include scans in
both splits. Keep evaluation photos private and outside source control; the CLI
only needs local paths and does not upload the dataset.

## Fixed-policy holdout without calibration identities

For a reviewed corpus with no separate calibration identities, explicitly set
`mode = "test_only"` at the config's top level and use
either `production_distance` (default distance threshold `0.6`) or
`fixed_similarity` for each role. `fixed_similarity` requires an explicit finite
cosine threshold in `[-1, 1]` and applies `score >= threshold`. An optional
`threshold_source` is `provided_fixed` or `external_calibration`; the latter
records a declaration rather than loading or verifying calibration evidence.
Every reference and scan in that manifest must use `split = "test"`;
calibration references/scans and `calibrate_f1` policies are rejected before
adapter factories run. Do not duplicate identities or manufacture a calibration
split. The manifest schema remains version 1.

Python callers use `load_manifest(path, mode="test_only")` and
`EvaluationPlan(..., mode="test_only", baseline=DecisionPolicy("production_distance"),
candidate=DecisionPolicy("production_distance"))`. The default mode,
`calibration_test`, continues to require identity-disjoint calibration and test
scans, including when policies have fixed thresholds.

Test-only evaluation applies the selected fixed distance or similarity boundary and uses labels
only to compute metrics. Artifacts identify `evaluation_mode = "test_only"`
and report no calibration source for fixed policies. These holdout results
describe the reviewed corpus; they do not establish generalization to other
identities or datasets. Once results guide model or threshold changes, retain a
new independent test corpus for evaluating those changes.

## Calibration and test

For each `calibrate_f1` role, the runner evaluates calibration scans and chooses the
higher-is-better score threshold with the best F1, breaking ties by fewer false
positives and then the higher threshold. It then freezes that threshold for the
test split. A `production_distance` role retains its fixed distance threshold;
calibration never tunes it. Precision, recall, FPIR, FNIR, TPIR, error/no-face counts, and p50,
p95, and p99 latency are computed from test decisions. Errors are excluded from
the confusion matrix; a no-face result is a false negative for a positive scan
and a true negative for a negative scan.

These are image-level metrics. A positive is a TP when any predicted identity
overlaps its expected identities; extra incorrect identities on that positive
are not separately counted as FP. Start with one target per search and inspect
per-scan output and excluded error counts.

## Artifacts

The output directory must not already exist. A successful run writes the bundle
atomically:

- `run.json` — run metadata, system names, split counts, and provenance
- `threshold.json` — each role's score threshold, policy, comparator, score
  semantics, raw distance threshold where applicable, and calibration source
- `decisions.ndjson` — per-scan scores, decisions, errors, and latency
- `metrics.json` — test metrics for baseline and candidate
- `timings.ndjson` — per-scan latency rows
- `report.md` — human-readable comparison table

Use a new `output_dir` for every run so prior evidence is never overwritten.

Provenance records dataset labels and SHA-256 hashes of reference/scan bytes,
adapter identities, decision policies, Python/platform and selected installed
package versions, Git commit, and dirty status when available. Adapters may
provide a public `describe()` method returning a finite JSON object; the runner
validates and snapshots all descriptions before any inference. The optional
YuNet/AuraFace adapter records model SHA-256 hashes, preprocessing version,
configured providers and runtime package versions through this method. Existing
adapters without it retain their identity/configuration provenance. The runner
does not inspect private adapter fields or capture the full uncommitted source diff. Retain exact code
and model environments separately for reproduction. Latencies are local
observations affected by hardware, caching, and run conditions, not a portable
performance benchmark. Keep artifacts private with the dataset.
