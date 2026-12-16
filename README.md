# Listen to the End

**OpenUI Burn The Chat · Application track**

Listen to the End turns a pasted festival schedule into selectable cards. Each card gives the session name, time, and room. You can compare choices with the keyboard, select one, and confirm it without scrolling through a chat transcript. The app exposes a batch-ready status message; the measured runs below recorded one ready cue per batch.

## Try it locally

With Node.js and npm installed, run these commands from the application directory:

```sh
npm ci
npm run dev -- --port 4372
```

For live generation, put your own OpenUI Gateway key in the app's server-side `.env` as `THESYS_API_KEY` before starting the server. Keep that file out of version control. Open [the local app](http://127.0.0.1:4372/). Paste a fictional schedule with a title, time, and room for each session. Press **Enter** in the input or activate **Generate choices**. Use **Shift+Enter** for a new line. Tab through the cards, press **Space** or **Enter** to select a session, then activate **Confirm selection**. The confirmation repeats the selected title, time, and room.

## What OpenUI does

The server makes one streaming request per generation to OpenUI Gateway using `google/gemini-4-hydrogen-free`. The model returns OpenUI Lang. The OpenUI parser and React renderer turn that stream into a `ChoiceList` and `ChoiceCard` components. Card titles, times, and rooms come from the model output; none are embedded in the application. The automated Chromium runs observed complete cards in the DOM before the stream ended. That observation does not establish what VoiceOver reads during streaming. Card content stays outside the single polite status region; selecting a card and confirming it are separate actions.

An AI coding agent (OpenAI Codex) helped develop this application; the measured results below come from separate browser runs.

## How the app was measured

An AI test agent used the same fictional three-session schedule in fresh headless Chromium contexts. The automated runs compared the unchanged OpenUI CLI starter (`255465825dd8bbeee6ecf5ee61cb1375ce46d713`) with the application (`6d7b969d829f1046b0ddbe62c7c96564f8568e67`). Each live measurement set used the same free Gateway model. Transport chunks are network-read units, not token counts, card counts, or spoken announcements.

- **Baseline A — focus in the composer.** Submit the schedule and leave focus in the input. Capture the active element, node removal and live-region mutations during the stream.
- **Baseline B — focus on the first card.** As soon as a visible card control appears, call `focus()` once, then leave it in place. Compare the original DOM node with the final one, check `isConnected` and `document.activeElement`, and count drops to `body`. This includes controls marked `aria-disabled` that still accept programmatic focus. A separate preliminary run that waited for an enabled control is excluded from the numbers below.
- **Baseline C — status semantics.** Inspect `role="status"`, `aria-live`, and `aria-busy` before submission, while streaming, and after the UI settles. This observes DOM state, not speech.
- **Application.** Repeat the live input three times. Observe whether another card arrives while the first card has focus, then use real Tab, Space and Enter events to select **Tactile Maps**, 11:20, Birch Room and reach confirmation. Run axe on the initial, results and confirmation states. A separate set of three synthetic SSE runs deliberately adds later cards while an existing card is focused; it does not call the provider and is not evidence of live generation.

## Raw counts, in run order

| Measurement | Run 1 | Run 2 | Run 3 |
| --- | ---: | ---: | ---: |
| Baseline A: SSE chunks | 32 | 20 | 20 |
| Baseline A: focus changes / focused-node removals / live-region changes during SSE | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| Baseline B: SSE chunks | 18 | 18 | 20 |
| Baseline B: chunk when the first card received focus | 9 | 9 | 9 |
| Baseline B: visible card controls already present at first focus | 3 | 3 | 3 |
| Baseline B: focused-node removals / drops to `body` | 0 / 0 | 0 / 0 | 0 / 0 |
| Application, live: SSE chunks / Gateway calls | 5 / 1 | 5 / 1 | 5 / 1 |
| Application, live: chunks when card counts rose to 1, 2 and 3 | 2, 3, 5 | 2, 3, 5 | 2, 4, 5 |
| Application, live: focused-node removals / drops to `body` | 0 / 0 | 0 / 0 | 0 / 0 |
| Application, live: non-empty status updates / keyboard confirmation | 1 / pass | 1 / pass | 1 / pass |

The baseline input kept focus in all three A runs. In B, the same card node stayed connected and active in all three runs, but all three controls appeared together. **The baseline did not establish a focus defect or exercise a later card arriving after focus landed.** In C, the starter exposed a `Working` status during generation, removed it on completion, and showed no new non-empty completion message in the status/live regions inspected. The reply area's `aria-busy` stayed `false` when present. None of this establishes silence in a screen reader.

The application showed a second card before stream completion in all live runs and retained focus on the first card. All three runs exposed the status text `3 choices are ready to compare.` and reached keyboard confirmation. Axe-core 4.14.1 reported zero violations across seven scans in each mode: one initial scan, three results scans, and three confirmation scans. These results apply to the measured states and commit, not every schedule or accessibility requirement.

## VoiceOver on macOS Safari

An AI test agent used the same fictional three-session schedule in Safari with macOS VoiceOver. In two runs of the unchanged starter on a local origin, all three cards appeared. The 10-second speech logs recorded no ready cue while VoiceOver stayed in place. Navigating to the cards read their titles, times, and rooms. Selecting Tactile Maps changed the selection on the same screen; there was no separate confirmation step.

In two runs of the first application build (`6d7b969`), pressing Enter in the input inserted a newline instead of starting generation. Both runs continued using **Generate choices**. In two retests of the Enter fix (`54fb3ad`), Enter alone started generation. Across those two builds, all four runs logged `3 choices are ready to compare.` once per run without VoiceOver navigation, then reached Tactile Maps selection and the **Selection confirmed** heading. The Enter-fix retests also captured the shortcut instructions, but VoiceOver described the untouched input as `required invalid data`.

In both checks of the frozen build (`3c167ff`), the untouched input was read as required without `invalid data`. Enter on the empty field produced `Enter a festival schedule before generating choices.` and `invalid data`; both cleared after typing. Enter alone then generated the cards. VoiceOver logged `3 choices are ready to compare.` once per run without navigation, and both runs reached Tactile Maps selection and the **Selection confirmed** heading.

VORunnerBridge logged VoiceOver's last-phrase text in 10-second windows, with gaps between windows. The output was muted and no audio was recorded. An AI agent mapped utterances to test steps, and a supervising AI agent checked the mapping against the raw JSONL. The absence of a completion message in the captured starter logs is not proof of complete silence.

## Evidence

The test bundle records `baseline.json`, `baseline_b.json`, `baseline_c.md`, `result.json`, and `result_synthetic.json`. The VoiceOver summary and utterance records are tracked separately from the headless runs.

The frozen candidate (`3c167ff4a931d30a19d5613c985352d7f9bbf689`) passed a new set of three live and three synthetic Chromium runs, including Enter submission and the valid → invalid → valid sequence after an empty submission and subsequent input. The runs recorded zero axe violations across eight scans in each mode. The 5px focus ring's lowest computed contrast against the tested adjacent surfaces was 9.86:1. The two separate VoiceOver checks of this build are described above.

In the local evaluation workspace, run `python3 -X utf8 measure_result.py --polish --live` from the parent directory with the app running to repeat this live case (`result_polish_live.json`); omit `--live` for the provider-free synthetic case (`result_polish_synthetic.json`). The live command uses three free-model requests on a completed run. No demo or hosted URL is included in this draft.
