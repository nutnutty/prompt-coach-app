# Official Provider Source Map (Verified 2026-04-01)

This file is the source-of-truth for `provider_rules` seed links used by Prompt Coach v2.1.

## OpenAI

- Prompt engineering guide: https://developers.openai.com/api/docs/guides/prompt-engineering
- Structured outputs guide: https://developers.openai.com/api/docs/guides/structured-outputs
- Function calling guide: https://developers.openai.com/api/docs/guides/function-calling

Rules derived:
- Keep `instructions` and user `input` separated.
- Use structured outputs (`json_schema`) for machine-readable responses.
- Handle refusal paths explicitly in structured output flows.

## Anthropic

- Prompt engineering overview: https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview
- XML-tag structuring guidance: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices#structure-prompts-with-xml-tags
- Messages API reference: https://docs.anthropic.com/en/api/messages

Rules derived:
- Use top-level system instruction behavior.
- Use XML tags to separate instructions/context/input when needed.

## Google Gemini

- System instruction usage (text generation): https://ai.google.dev/gemini-api/docs/text-generation#system-instructions-and-other-configurations
- Structured output guide: https://ai.google.dev/gemini-api/docs/structured-output
- Token counting guide: https://ai.google.dev/gemini-api/docs/tokens

Rules derived:
- Use `systemInstruction` with explicit generation config.
- Use response JSON schema path for structured output.
- Use token counting/usage metadata for cost control.

## Meta Llama

- Llama models official utilities repo: https://github.com/meta-llama/llama-models
- Prompt format specification example: https://github.com/meta-llama/llama-models/blob/main/models/llama3_3/prompt_format.md

Rules derived:
- Follow model-specific prompt format templates.
- Preserve special role/header tokens where required by model family.
