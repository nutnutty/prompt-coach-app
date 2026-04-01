# Feasibility Study: Rename เป็น Prompt Coach + ขยายเป็น Multi-provider

## สรุปผู้บริหาร

- **ความเป็นไปได้:** สูง
- **ความเสี่ยงหลัก:** ความไม่สอดคล้องของชื่อเดิม, ข้อมูล history เดิม, ความคลาดเคลื่อนด้าน pricing, และความต่างของ API contract ระหว่างผู้ให้บริการ
- **แนวทาง:** ทำเป็น phase migration แบบ backward-compatible + ใช้ provider abstraction ตั้งแต่ชั้น data/model

## Baseline ปัจจุบัน (จาก repo เดิม)

- แอปเป็น Next.js + Clerk Auth + Neon Postgres
- โค้ดเดิมผูกกับ Anthropic/Claude ค่อนข้างมาก (ชื่อ, metadata, pricing, copy)
- ไม่มี abstraction สำหรับ provider/model ที่ขยายง่าย

## สิ่งที่ปรับแล้วในรอบนี้

1. รีเนม brand ในจุดหลักเป็น `Prompt Coach`
2. เพิ่มโครงสร้าง `Provider + Model catalog` ใน `lib/analyzer.ts`
3. หน้า Calculator รองรับเลือก provider/model และกำหนดราคาแบบ custom ได้
4. เพิ่ม localStorage migration จาก key เก่า `claude-coach-user-id` ไป key ใหม่ `prompt-coach-user-id`
5. ปรับ README ให้สะท้อนสถานะ multi-provider

## ความเสี่ยงและวิธีแก้

## 1) Brand/Name Migration Risk

### ความเสี่ยง
- ค่าชื่อเก่าค้างใน metadata, PWA manifest, social preview, analytics dashboard
- ผู้ใช้ที่มี session เดิมอาจหลุด state

### การแก้
- ทำ inventory ทุกจุดที่มีชื่อ (code + infra + docs + monitoring)
- ใช้ backward compatibility สำหรับ key เดิมอย่างน้อย 1 release
- ทำ release note แจ้งผู้ใช้และทีม support

## 2) Data Compatibility Risk

### ความเสี่ยง
- record เก่าเก็บ `model` แบบ single value (เช่น `sonnet`) แต่ระบบใหม่ใช้ `provider:model`

### การแก้
- parser แบบ tolerant: ถ้าไม่มี `:` ให้แสดงค่าดิบได้
- migration script (optional) เพื่อ normalize data เก่า:
  - `sonnet` -> `anthropic:sonnet`
  - `haiku` -> `anthropic:haiku`
  - `opus` -> `anthropic:opus`
- ไฟล์พร้อมใช้: `docs/migrations/2026-04-01-normalize-model-provider.sql`

## 3) Pricing Accuracy Risk

### ความเสี่ยง
- ราคา API เปลี่ยนได้ตามเวลา, region, tier, และ platform จัดจำหน่าย
- hard-code ราคาแล้วคลาดเคลื่อน ทำให้ estimate ผิด

### การแก้
- แยก `default catalog` ออกจาก `effective rate`
- รองรับ user override ใน UI (ทำแล้ว)
- ระบุชัดว่า model ที่ยังไม่ล็อกราคาเป็น `กำหนดเอง`
- roadmap ถัดไป: sync rate จาก config ภายนอก (admin-managed JSON)

## 4) Provider API Behavior Risk

### ความเสี่ยง
- โครงสร้าง prompt/instructions ต่างกัน
- structured output / tool calling / safety refusal ต่างกัน

### การแก้
- เพิ่ม `Prompt Transpiler` layer แยก per provider
- บังคับ schema validation ที่ชั้นแอปเสมอ
- สร้าง contract tests แยก provider
- เก็บ fallback path ถ้า provider ใดล่มหรือ timeout

## 5) UX Risk

### ความเสี่ยง
- ผู้ใช้สับสนเมื่อมี provider เยอะขึ้น

### การแก้
- default provider ให้ชัดเจน
- แสดง note ต่อรุ่นโมเดลว่า “ตั้งราคาเอง” หรือ “มีราคา default”
- ใช้ progressive disclosure: advanced settings ซ่อนไว้ได้

## ข้อกำหนดจาก Official Docs ที่ต้องยึด

> อ้างอิงลิงก์ที่ verify แล้ว: `docs/OFFICIAL_PROVIDER_SOURCE_MAP.md` (อัปเดตล่าสุด 2026-04-01)

## OpenAI
- แยก `instructions` และ `input` ให้ชัด
- ใช้ structured outputs (`json_schema`) เมื่อต้องการผลลัพธ์ parse ได้แน่นอน
- handle `refusal` path เสมอ

## Anthropic
- Messages API ใช้ top-level `system`
- prompt สามารถใช้ XML tags เพื่อแยกส่วนคำสั่ง/บริบท
- long context ควรวางข้อมูลยาวต้น prompt และ query ท้าย prompt ในหลายกรณี

## Google Gemini
- ใช้ `systemInstruction` ใน `GenerateContentConfig`
- ใช้ `responseJsonSchema` + validation ฝั่งแอป
- ตรวจ token ด้วย `countTokens` / `usageMetadata`

## Meta Llama
- ใช้ prompt format ตามรุ่นโมเดล ไม่ hard-code ข้ามรุ่น
- อ้างอิง template จากเครื่องมือ official (`llama-model prompt-format`)

## Roadmap ที่แนะนำเพื่อใช้งานเต็มประสิทธิภาพ

1. **Phase A (เสร็จบางส่วนแล้ว):** Multi-provider UI + rename + compatibility
2. **Phase B:** Prompt Transpiler ต่อ provider + structured output parser
3. **Phase C:** Evaluation loop + regression tests ต่อ provider
4. **Phase D:** Resilience (retry/circuit breaker/cache/checkpoint)
5. **Phase E:** Pricing sync automation + admin configuration

## Release Checklist ก่อนขึ้น Production

- [ ] ชื่อแอปและ metadata ทุกจุดเป็น Prompt Coach
- [ ] localStorage migration ใช้งานได้จริง
- [ ] อ่าน history เก่าได้ ไม่พัง
- [ ] มี fallback เมื่อ price เป็น 0 หรือไม่ได้ตั้งค่า
- [ ] มี smoke test ต่อ provider หลัก
- [ ] มี monitoring สำหรับ latency/error/cost ต่อ provider

## Rollback Plan

- เก็บ feature flag `ENABLE_MULTI_PROVIDER`
- ถ้ามีปัญหา ให้ปิด flag แล้ว revert ใช้ Anthropic-only path
- คง data format ใหม่ได้ เพราะ parser backward-compatible
