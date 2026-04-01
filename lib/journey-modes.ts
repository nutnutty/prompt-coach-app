import { GuideTab } from '@/lib/feature-guides'
import { Locale } from '@/lib/i18n'

export type JourneyMode = 'beginner' | 'power_user' | 'team_admin'

export interface JourneyStep {
  id: string
  tab: GuideTab
  title: Record<Locale, string>
  description: Record<Locale, string>
}

export interface JourneyModeDefinition {
  mode: JourneyMode
  label: Record<Locale, string>
  summary: Record<Locale, string>
  steps: JourneyStep[]
}

export const JOURNEY_MODE_ORDER: JourneyMode[] = ['beginner', 'power_user', 'team_admin']
export const DEFAULT_JOURNEY_MODE: JourneyMode = 'beginner'

const DEFINITIONS: Record<JourneyMode, JourneyModeDefinition> = {
  beginner: {
    mode: 'beginner',
    label: { th: 'Beginner', en: 'Beginner' },
    summary: {
      th: 'เหมาะกับผู้ใช้ใหม่ที่ต้องการเข้าใจ flow ตั้งแต่คำนวณต้นทุนจนถึงบันทึก prompt แรก',
      en: 'For new users who need a guided flow from cost estimation to first saved prompt.',
    },
    steps: [
      {
        id: 'beginner-calc',
        tab: 'calculator',
        title: { th: 'ตั้งงบประมาณโมเดล', en: 'Set model budget' },
        description: {
          th: 'เลือก provider/model และประเมินต้นทุนให้เห็นภาพก่อนใช้งานจริง',
          en: 'Choose provider/model and estimate cost before real usage.',
        },
      },
      {
        id: 'beginner-analyze',
        tab: 'analyzer',
        title: { th: 'วิเคราะห์ prompt', en: 'Analyze prompt quality' },
        description: {
          th: 'ใส่ prompt ดิบ แล้วดู PREP score + คำแนะนำ',
          en: 'Submit a raw prompt and inspect PREP score plus suggestions.',
        },
      },
      {
        id: 'beginner-save',
        tab: 'history',
        title: { th: 'บันทึกและทบทวนผล', en: 'Save and review result' },
        description: {
          th: 'บันทึก prompt แล้วตรวจสถานะ favorite/แชร์ได้จากหน้า History',
          en: 'Save prompt and verify favorite/share actions in History.',
        },
      },
    ],
  },
  power_user: {
    mode: 'power_user',
    label: { th: 'Power User', en: 'Power User' },
    summary: {
      th: 'เหมาะกับผู้ใช้ที่ต้องทำ prompt ข้าม provider และต้องการตรวจ contract ให้ผ่านเร็ว',
      en: 'For advanced users who iterate across providers with fast contract validation.',
    },
    steps: [
      {
        id: 'power-studio',
        tab: 'studio',
        title: { th: 'Transpile ข้าม provider', en: 'Transpile across providers' },
        description: {
          th: 'ประกอบ prompt จาก intent/context/constraints แล้วตรวจ contract',
          en: 'Compose from intent/context/constraints and validate provider contract.',
        },
      },
      {
        id: 'power-history',
        tab: 'history',
        title: { th: 'จัดชุด prompt เวอร์ชันใช้งาน', en: 'Curate production-ready prompts' },
        description: {
          th: 'จัดการรายการที่ต้องใช้ซ้ำด้วย favorite และ delete/restore window',
          en: 'Manage reusable prompts with favorite and delete/restore controls.',
        },
      },
      {
        id: 'power-library',
        tab: 'library',
        title: { th: 'ดึงไอเดียจากคลังวิจัย', en: 'Pull ideas from research library' },
        description: {
          th: 'นำ prompt จากคลังไปปรับต่อใน studio/analyzer',
          en: 'Take curated library prompts and refine them in Studio/Analyzer.',
        },
      },
    ],
  },
  team_admin: {
    mode: 'team_admin',
    label: { th: 'Team Admin', en: 'Team Admin' },
    summary: {
      th: 'สำหรับเจ้าของทีมหรือแอดมินที่ดูแล workspace, sharing policy และการใช้งานร่วมกัน',
      en: 'For workspace owners/admins managing policy, visibility, and collaboration.',
    },
    steps: [
      {
        id: 'admin-workspace',
        tab: 'team',
        title: { th: 'ตรวจ prompt ระดับทีม', en: 'Review team-level prompts' },
        description: {
          th: 'ตรวจว่ารายการที่ visibility=workspace พร้อมใช้งานร่วมกัน',
          en: 'Review workspace-visible prompts for team collaboration readiness.',
        },
      },
      {
        id: 'admin-shared',
        tab: 'shared',
        title: { th: 'ตรวจสิทธิ์ prompt ที่แชร์เข้ามา', en: 'Audit incoming shared permissions' },
        description: {
          th: 'ทวนรายการที่แชร์มาถึงผู้ใช้และสิทธิ์ที่ได้รับจริง',
          en: 'Verify prompts shared to the user and effective permission levels.',
        },
      },
      {
        id: 'admin-reference',
        tab: 'reference',
        title: { th: 'ตรวจ policy และ feature flags', en: 'Verify runtime policy and feature flags' },
        description: {
          th: 'ทวนค่าระบบก่อน deploy/review เพื่อป้องกันพฤติกรรมผิดคาด',
          en: 'Check runtime policy before deploy/review to avoid behavior drift.',
        },
      },
    ],
  },
}

export function isJourneyMode(value: string): value is JourneyMode {
  return JOURNEY_MODE_ORDER.includes(value as JourneyMode)
}

export function getJourneyModeDefinition(mode: JourneyMode): JourneyModeDefinition {
  return DEFINITIONS[mode]
}

export function getJourneyModeOptions(locale: Locale): Array<{ mode: JourneyMode; label: string; summary: string }> {
  return JOURNEY_MODE_ORDER.map(mode => ({
    mode,
    label: DEFINITIONS[mode].label[locale],
    summary: DEFINITIONS[mode].summary[locale],
  }))
}
