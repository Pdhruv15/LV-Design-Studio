# Project Assistant, plan step 4: data built, training waits

Status 2026-12-20. Data side of step 4 is built (branch `claude/assistant-step4-data`); training and scoring are not done.

## What exists
- Nine new classes (see `tools/assistant-model/README.md`, section "Create and change commands"), 24 classes in all.
- Train 3,121, valid 346, test 479, unseen set `fresh5` 171 lines; relabel list of 29 old lines.
- The sentence wording was drafted by Gemini and checked by tests; only our own made-up names are used.

## What blocks training
1. The model environment is gone (`tools/assistant-model/.venv`) and the weights with it. The base model used so far was Qwen2.5-0.5B-Instruct (Apache-2.0), LoRA-trained with MLX; it needs a fresh download (about 1 GB) and an MLX install. Needs the user's go-ahead to download.
2. Plan decision 4: the provider's terms on training with AI-written sentences are unchecked. Nothing may ship before this is answered. If the answer is no, drop the three AI-drafted files and write the templates by hand.
3. `checks.py` guard needs a redesign for model-first reading (plan step 5).

## Next, in order
1. User answers 1 and 2 above.
2. Rebuild the environment, extend `train.py` and `prompt.txt`, train, score on the test set, then once on `fresh5`.
3. Step 5: model-first order and the new guard.
