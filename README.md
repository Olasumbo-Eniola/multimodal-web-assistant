# Web Access Assistant

Web Access Assistant is a Chrome extension for a final-year Software Engineering
project. It is intended to complement screen readers by helping blind and
low-vision users understand and interact with webpages through a conversational
interface.

## Current milestone

The extension currently provides an accessible React side-panel prototype with:

- typed conversation using mock assistant responses;
- explicit proposed-action confirmation;
- screen-reader announcements that are separate from the transcript;
- keyboard-accessible native controls and a message-input shortcut;
- responsive light, dark, reduced-motion, and forced-colour styles; and
- an icon-based placeholder for future speech input; and
- a full-page settings surface with session defaults and optional persistence.

Gemini, webpage understanding, speech, and browser action execution are not yet
connected. The prototype never changes the current webpage.

## Architecture

Feature code is organised by responsibility under `features/conversation`:

- `components/` contains small presentational and interaction components;
- `useConversation.ts` owns conversation state and orchestration;
- `mockAssistant.ts` provides the temporary interpretation boundary; and
- `types.ts` defines the shared conversation and proposed-action contracts.

The mock assistant will later be replaced by typed extension messaging without
coupling the UI to Gemini. Proposed actions will remain separate from execution:
the extension must obtain confirmation before a validated command can reach a
content script.

Settings live under `features/settings`. `schema.ts` is the single source of
truth for every numeric setting (range, step, default, spoken value text), and
is used by storage validation, the settings controls, and conversational
adjustments such as "speak faster". Speech rate, pitch and volume use the same
0–100 scale as Apple VoiceOver; `features/speech/voiceParameters.ts` converts
them to Web Speech API values (rate maps exponentially from 0.25× to 4×, with
50 as the voice's natural rate).

Settings use one shared state pathway. The settings page and interpreted text or
voice commands update the same session values. Settings remain session-only by
default; users can explicitly store them for future sessions from the settings
page. Opening settings leaves the conversation state mounted so future voice
input can continue operating while the page is displayed.

## Development

```sh
pnpm install
pnpm dev
```

Use the extension toolbar action to open the side panel.

Run the available verification commands with:

```sh
pnpm compile
pnpm build
```
