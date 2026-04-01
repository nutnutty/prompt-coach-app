import { Locale } from '@/lib/i18n'

export type GuideTab =
  | 'calculator'
  | 'analyzer'
  | 'studio'
  | 'history'
  | 'team'
  | 'shared'
  | 'library'
  | 'reference'

export interface FeatureGuide {
  purpose: string
  inputs: string[]
  processing: string[]
  outputs: string[]
  nextActions: string[]
}

export const GUIDE_TABS: GuideTab[] = ['calculator', 'analyzer', 'studio', 'history', 'team', 'shared', 'library', 'reference']

const FEATURE_GUIDES: Record<Locale, Record<GuideTab, FeatureGuide>> = {
  th: {
    calculator: {
      purpose: 'ประเมินต้นทุนโทเคนต่อคำขอและต่อชุดคำขอ เพื่อใช้วางงบประมาณก่อนรันจริง',
      inputs: [
        'Provider + Model ที่จะใช้',
        'ข้อความ prompt ฝั่ง input',
        'จำนวน output tokens โดยประมาณ',
        'อัตราราคา input/output (ปรับเองได้)',
        'จำนวน request, ตัวเลือก caching และ batch',
      ],
      processing: [
        'คำนวณ input token โดยประมาณจากความยาวข้อความ',
        'อ่าน pricing จาก model catalog หรือค่าที่ผู้ใช้ปรับเอง',
        'นำพารามิเตอร์ request/caching/batch มาคำนวณต้นทุนรวม',
      ],
      outputs: ['Input tokens', 'Output tokens', 'Input cost', 'Output cost', 'Total cost'],
      nextActions: ['ยืนยัน model และงบประมาณ', 'คัดลอก prompt ไปแท็บ Analyzer หรือ Studio เพื่อปรับคุณภาพก่อนใช้งานจริง'],
    },
    analyzer: {
      purpose: 'ตรวจคุณภาพ prompt และเสนอฉบับปรับปรุงที่ชัดเจนขึ้นตามกรอบ PREP',
      inputs: ['ข้อความ prompt ที่ต้องการวิเคราะห์', 'ชื่อเรื่อง (ถ้าต้องการบันทึก)', 'Workspace ปลายทางที่ต้องการเก็บ'],
      processing: ['วิเคราะห์จุดเสี่ยงเชิงความกำกวมและความไม่ครบของคำสั่ง', 'คำนวณคะแนน PREP และสร้างคำแนะนำเชิงปฏิบัติ', 'สร้าง prompt เวอร์ชันปรับปรุง'],
      outputs: ['คะแนน PREP', 'รายการ warnings', 'รายการ suggestions', 'Improved prompt'],
      nextActions: ['บันทึกลง Prompt History', 'เปิด Share Modal เพื่อกำหนด visibility และแชร์ให้ทีม'],
    },
    studio: {
      purpose: 'แปลงคำสั่งเดียวให้สอดคล้องรูปแบบของแต่ละ provider พร้อมตรวจ contract เบื้องต้น',
      inputs: ['Provider เป้าหมาย (OpenAI/Anthropic/Google/Meta)', 'Intent, Context, Constraints, Examples', 'รูปแบบ output ที่ต้องการ'],
      processing: ['ประกอบ prompt ตามรูปแบบ provider ที่เลือก', 'แยกโครงสร้างข้อมูลให้ลดความกำกวม', 'ตรวจผลลัพธ์ด้วย provider contract validator'],
      outputs: ['Transpiled prompt', 'สถานะ contract check (pass/fail)', 'รายการ failure reasons'],
      nextActions: ['นำผลไปทดสอบกับโมเดลจริง', 'นำ prompt ที่ผ่านแล้วกลับไปบันทึกใน Analyzer/History'],
    },
    history: {
      purpose: 'จัดการ prompt ที่บันทึกไว้ทั้งหมดของผู้ใช้ใน workspace ปัจจุบัน',
      inputs: ['Workspace ที่เลือก', 'คำสั่งที่เคยบันทึกจาก Analyzer/Studio', 'การกด favorite / delete / share ต่อรายการ'],
      processing: ['โหลด prompt ของเจ้าของรายการตามสิทธิ์', 'รองรับ soft-delete และ restore ในช่วงเวลาที่กำหนด', 'อัปเดตสถานะ favorite และ visibility'],
      outputs: ['รายการ prompt ล่าสุด', 'สถานะ favorite', 'สถานะลบ/กู้คืน', 'สถานะการแชร์ต่อ prompt'],
      nextActions: ['เปิด Share Modal เพื่อสร้างลิงก์แชร์', 'กู้คืนรายการที่ลบผิดด้วยปุ่ม Undo'],
    },
    team: {
      purpose: 'ดู prompt ที่เปิดระดับ workspace และติดตามงานร่วมกับทีม',
      inputs: ['Workspace ปัจจุบัน', 'สิทธิ์ role ของผู้ใช้ใน workspace'],
      processing: ['โหลด prompt ที่ visibility = workspace จากสมาชิกคนอื่น', 'แสดงผลตาม role และ access policy'],
      outputs: ['รายการ Team Prompts ที่มองเห็นได้', 'Badge ระดับการเข้าถึงของแต่ละ prompt'],
      nextActions: ['เลือก prompt ที่ต้องการนำไปต่อยอด', 'หากต้องการแก้ไขสิทธิ์ ให้ไป Share Modal ของ prompt ต้นทาง'],
    },
    shared: {
      purpose: 'รวม prompt ที่ผู้ใช้ได้รับสิทธิ์แชร์แบบเฉพาะบุคคลหรือผ่าน workspace grant',
      inputs: ['สิทธิ์แชร์ที่ได้รับ (view/comment/edit)', 'Workspace membership ที่เกี่ยวข้อง'],
      processing: ['ดึง prompt จากตาราง prompt_permissions ตาม user/workspace subject', 'กรองเฉพาะรายการที่ยังไม่ revoke และไม่ถูกลบ'],
      outputs: ['รายการ Shared With Me', 'ระดับสิทธิ์ที่ผูกกับรายการ'],
      nextActions: ['เปิด prompt เพื่อต่อยอดงาน', 'แจ้งเจ้าของ prompt หากต้องการเพิ่มสิทธิ์เป็น comment/edit'],
    },
    library: {
      purpose: 'เข้าถึงคลัง prompt จากแหล่งวิจัยภายนอกพร้อมข้อมูลที่มาและ license',
      inputs: ['ข้อมูลที่ ingest ผ่าน admin routes', 'สถานะ moderation (safe/review/blocked)'],
      processing: ['โหลดเฉพาะรายการที่ moderation = safe ให้ผู้ใช้ทั่วไป', 'แสดง source/license/last verified เพื่อความน่าเชื่อถือ'],
      outputs: ['รายการ prompt library ที่ใช้งานได้', 'Trust strip ของแต่ละรายการ'],
      nextActions: ['คัดลอก prompt ไปปรับต่อใน Analyzer/Studio', 'สำหรับแอดมิน: รัน ingest หรือ refresh provider rules เพิ่มเติม'],
    },
    reference: {
      purpose: 'แสดงค่าคงที่เชิงระบบและ policy ที่กระทบพฤติกรรมแอป',
      inputs: ['ค่า feature flags จาก environment', 'ค่ากำหนด default visibility และ share expiry'],
      processing: ['อ่านค่า config runtime และสรุปให้ตรวจสอบง่าย'],
      outputs: ['รายการ policy ปัจจุบันของระบบ', 'สถานะ feature flags ที่เปิดใช้งาน'],
      nextActions: ['ตรวจให้ตรงกับสภาพแวดล้อมจริงก่อน release', 'ใช้ข้อมูลหน้านี้ประกอบการ debug เมื่อ behavior ไม่ตรงคาด'],
    },
  },
  en: {
    calculator: {
      purpose: 'Estimate token and cost budgets before running real model calls.',
      inputs: ['Provider + model selection', 'Prompt text input', 'Estimated output tokens', 'Input/output pricing (editable)', 'Request count, caching, and batch toggles'],
      processing: ['Estimate input tokens from prompt text', 'Resolve effective pricing from catalog or overrides', 'Compute aggregate costs with request modifiers'],
      outputs: ['Input tokens', 'Output tokens', 'Input cost', 'Output cost', 'Total cost'],
      nextActions: ['Lock budget assumptions', 'Send the prompt to Analyzer or Studio for quality refinement'],
    },
    analyzer: {
      purpose: 'Evaluate prompt quality and produce an improved version with actionable feedback.',
      inputs: ['Prompt text to analyze', 'Optional title for saving', 'Target workspace for storage'],
      processing: ['Detect ambiguity and missing instruction signals', 'Score PREP dimensions and build suggestions', 'Generate improved prompt text'],
      outputs: ['PREP score', 'Warnings', 'Suggestions', 'Improved prompt'],
      nextActions: ['Save to history', 'Open Share Modal to set visibility and distribute to team members'],
    },
    studio: {
      purpose: 'Transpile one intent into provider-specific prompt formats with contract checks.',
      inputs: ['Target provider (OpenAI/Anthropic/Google/Meta)', 'Intent, context, constraints, examples', 'Desired output format'],
      processing: ['Compose provider-specific prompt structures', 'Separate instruction and data blocks for clarity', 'Validate output against provider contract rules'],
      outputs: ['Transpiled prompt', 'Contract check status (pass/fail)', 'Validation failure reasons'],
      nextActions: ['Run the prompt against real APIs', 'Store the validated version in Analyzer/History'],
    },
    history: {
      purpose: 'Manage saved prompts owned by the current user inside the selected workspace.',
      inputs: ['Selected workspace', 'Saved prompts from Analyzer/Studio', 'Favorite/delete/share actions per item'],
      processing: ['Load owner-only prompt list for scope=mine', 'Apply soft-delete + restore window', 'Update favorite and visibility states'],
      outputs: ['Saved prompt list', 'Favorite state', 'Delete/restore state', 'Sharing state'],
      nextActions: ['Open Share Modal to create/revoke links', 'Use Undo restore for accidental deletes'],
    },
    team: {
      purpose: 'Surface workspace-level prompts shared for team collaboration.',
      inputs: ['Current workspace context', 'User role in workspace'],
      processing: ['Load prompts where visibility=workspace from other owners', 'Enforce role-aware access rendering'],
      outputs: ['Team prompt list', 'Access badges per prompt'],
      nextActions: ['Pick prompts for reuse', 'Adjust sharing rules via owner Share Modal when needed'],
    },
    shared: {
      purpose: 'Show prompts shared to the user directly or through workspace permissions.',
      inputs: ['Permission grants (view/comment/edit)', 'Workspace membership context'],
      processing: ['Resolve prompt_permissions for user and workspace subjects', 'Filter revoked or deleted records'],
      outputs: ['Shared With Me list', 'Effective permission context'],
      nextActions: ['Continue work from granted prompts', 'Request stronger permissions from prompt owner when needed'],
    },
    library: {
      purpose: 'Provide curated prompts from external research sources with provenance metadata.',
      inputs: ['Admin ingest outputs', 'Moderation status (safe/review/blocked)'],
      processing: ['Serve only moderation-safe items to general users', 'Render source/license/last verified trust details'],
      outputs: ['Usable library prompt entries', 'Trust strip per item'],
      nextActions: ['Copy and adapt entries in Analyzer/Studio', 'Admins can trigger ingest and provider rule refresh'],
    },
    reference: {
      purpose: 'Expose runtime policies and feature controls for operational clarity.',
      inputs: ['Environment feature flags', 'Default prompt visibility and link expiry values'],
      processing: ['Read and summarize active runtime config'],
      outputs: ['Current policy snapshot', 'Enabled feature flags'],
      nextActions: ['Verify config parity before release', 'Use this panel for faster behavior debugging'],
    },
  },
}

export function getFeatureGuide(locale: Locale, tab: GuideTab): FeatureGuide {
  return FEATURE_GUIDES[locale][tab]
}
