-- Optional migration: normalize legacy model values to provider:model format
-- Safe to run multiple times (idempotent for current known legacy values)

BEGIN;

UPDATE saved_prompts
SET model = CASE model
  WHEN 'haiku' THEN 'anthropic:haiku'
  WHEN 'sonnet' THEN 'anthropic:sonnet'
  WHEN 'opus' THEN 'anthropic:opus'
  ELSE model
END
WHERE model IN ('haiku', 'sonnet', 'opus');

COMMIT;
