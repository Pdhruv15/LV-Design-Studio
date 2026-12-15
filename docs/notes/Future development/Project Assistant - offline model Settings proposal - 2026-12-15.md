# Project Assistant — Offline Model Settings Proposal

**Date:** 2026-12-15  
**Mockup:** [assistant-model-settings-mockup.html](../../mockups/assistant-model-settings-mockup.html)

## What the user would see

A new Settings card titled **Project Assistant - offline language model** (off by default, nothing bundled in the app installer):

- **Status line:** `Not installed`, `Downloading 62%`, `Ready`, or `Off`.
- **Plain explanation:** reads loose wording; works offline; asks before applying anything; rules still validate and you can undo.
- **Controls:** an On/Off switch, a **Download model (280 MB)** button with a progress bar, a **Verified (hash matches)** line once installed, and a **Delete model** button.
- **Privacy note:** only unclear sentences go to the model; nothing leaves this computer; one download from the project's release page.

## Where the model file comes from

- Hosted as a versioned **GitHub Releases** asset (4-bit, merged weights: **280 MB** measured).
- Pinned to an exact release version and **SHA-256** hash in the app; licence files sit beside the model inside the package.
- After download, the app checks the SHA-256 hash; any mismatch is refused and the partial file is discarded.

## Evaluation results

| Check | Result |
|---|---|
| Round 4 + code checks on 950 test sentences | 96.7 % |
| Round 4 + code checks on 225 fresh sentences | 96 % |
| Minimum score across all 15 command classes | >= 90 % |
| Forbidden requests refused | 100 % |
| Speed on Apple M2 | 0.5 s per sentence |
| Hybrid (built-in rules first, then model) | 97.3 % |

## Windows packaging risk

All training and timing so far ran on Apple Silicon with MLX. Windows has no MLX backend, so shipping on Windows requires a separate local inference runtime (such as a CPU GGUF/llama.cpp or ONNX build), installer/antivirus verification, and speed testing on a standard Windows PC before enabling the download there.

## Decisions for you

1. **Approve the Settings mockup** ([assistant-model-settings-mockup.html](../../mockups/assistant-model-settings-mockup.html)).
2. **Training-pattern terms check:** the training sentence patterns were written by an AI assistant, so the provider's terms on training with its output need a check (or switch to human-written patterns) before any model ships.
3. **`review.md` (180 lines) is still unticked:** open, not blocking.
4. **Allow the 280 MB optional download size.**
5. **Run a Windows packaging and speed test on a PC** before enabling the feature on Windows.
