// Patient feedback (the link in the "visit completed" message): quick-tap tags, rating words, the patient's name and
// greeting as shown to them. No server imports — used by the public form, the API and the staff screens.

export type FeedbackTag = { key: string; bn: string; en: string; good: boolean }

/** Quick-tap chips under the stars. Patients see Bangla, staff screens English; stored by key. */
export const FEEDBACK_TAGS: FeedbackTag[] = [
  { key: 'ON_TIME', bn: 'সময়মতো এসেছেন', en: 'On time', good: true },
  { key: 'KIND', bn: 'ভালো ব্যবহার', en: 'Kind & polite', good: true },
  { key: 'SKILLED', bn: 'দক্ষ ও যত্নশীল', en: 'Skilled & careful', good: true },
  { key: 'CLEAN', bn: 'পরিষ্কার-পরিচ্ছন্ন', en: 'Clean & hygienic', good: true },
  { key: 'EXPLAINED', bn: 'ভালোভাবে বুঝিয়েছেন', en: 'Explained well', good: true },
  { key: 'LATE', bn: 'দেরিতে এসেছেন', en: 'Came late', good: false },
  { key: 'CONTACT', bn: 'যোগাযোগে সমস্যা', en: 'Hard to reach', good: false },
  { key: 'PAIN', bn: 'ব্যথা / অস্বস্তি', en: 'Pain / discomfort', good: false },
  { key: 'BEHAVIOUR', bn: 'আচরণ ভালো ছিল না', en: 'Behaviour not good', good: false },
  { key: 'BILL', bn: 'বিল নিয়ে প্রশ্ন', en: 'Bill question', good: false },
]
export const FEEDBACK_TAG_KEYS = FEEDBACK_TAGS.map((t) => t.key) as [string, ...string[]]
export const tagLabel = (key: string, lang: 'bn' | 'en' = 'en') => FEEDBACK_TAGS.find((t) => t.key === key)?.[lang] ?? key

export const RATING_WORD_BN = ['', 'খারাপ', 'মোটামুটি', 'ভালো', 'খুব ভালো', 'চমৎকার']
export const RATING_EMOJI = ['', '😞', '😐', '🙂', '😊', '🤩']
export const RATING_WORD_EN = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent']

/** "⭐⭐⭐⭐ (4/5)" for the thank-you message. */
export const ratingStars = (n: number) => `${'⭐'.repeat(Math.max(0, Math.min(5, n)))} (${n}/5)`

/** The patient's name as we greet them: "MST. AKHTARUNNESA" → "Akhtarunnesa", "md. karim uddin" → "Karim Uddin". */
export function displayName(name?: string | null) {
  const words = String(name ?? '')
    .replace(/^\s*((mr|mrs|ms|miss|md|mst|mohd|dr|baby|master)\.?\s+)+/i, '')
    .replace(/[^\p{L}\p{M}\s.'-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
  return words.map((w) => (/^[A-Za-z]/.test(w) ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w)).join(' ')
}

/** "Male" / "F" … → 'M' | 'F' | null (same rule as lib/salutation.ts normGender, without its server imports). */
export function genderOf(v: unknown): 'M' | 'F' | null {
  const s = String(v ?? '').trim().toLowerCase()
  if (s === 'm' || s.startsWith('male')) return 'M'
  if (s === 'f' || s.startsWith('female')) return 'F'
  return null
}

/** Bangla greeting by gender: সম্মানিত স্যার / সম্মানিত ম্যাডাম / সম্মানিত স্যার/ম্যাডাম. */
export const greetingBn = (g: 'M' | 'F' | null) => `সম্মানিত ${g === 'M' ? 'স্যার' : g === 'F' ? 'ম্যাডাম' : 'স্যার/ম্যাডাম'}`

/** A new feedback link key: 16 characters, no look-alikes (never an ObjectId, which is 24 hex). */
export const isFeedbackToken = (s: string) => /^[2-9a-km-zA-HJ-NP-Z]{16}$/.test(s)
