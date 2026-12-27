// Message templates (plan §10, English only). DB overrides in the `templates` collection take precedence.
export type TemplateDef = {
  key: string
  name: string
  channel: ('EMAIL' | 'WHATSAPP' | 'PUSH')[]
  audience: 'Patient' | 'Staff' | 'Admin' | 'Department'
  subject: string
  body: string
}

export const PLACEHOLDERS = [
  'patientName',
  'patientGreetName', // patient messages: the name we greet them with ("Akhtarunnesa", no Mr/Mst) — nothing when unknown
  'ratingStars', // feedback thank-you: "⭐⭐⭐⭐ (4/5)"
  'uhid', // the patient's hospital UHID — a line with an empty {uhid} is left out
  'uhidTag', // " · UHID 1234567" after a name, or nothing
  'tests', // the tests on the request (H360 picks + typed) — a line with empty {tests} is left out
  'tubes', // sample visits: the coloured tubes to bring, one line each (lib/tubes.ts) — empty for other visits
  'visitLink', // staff: their no-login bag & checklist link (lib/services/staff-links.ts) — line left out when empty
  'requestNo',
  'serviceType',
  'schedule', // a visit of a repeating schedule: the plan ("Daily · every 12 hours (…) · until 28 Dec")
  'visitOf', // "Visit 2 of 4" (no total when the schedule is ongoing)
  'nextVisit', // the schedule's next visit after this one: "Mon 28 Dec · 11:30 AM"
  'date',
  'slot',
  'staffName',
  'designation',
  'address',
  'patientPhone',
  'age',
  'gender',
  'notes',
  'feedbackLink',
  'hospitalPhone',
  'minutes',
  'reason',
  'nextStaff',
  'checkInAt',
  'checkOutAt',
  'durationMin',
  'doneCount',
  'totalCount',
  'code',
  'loginLink',
  'priority',
  'requestLink',
  'trackLink',
  'summary',
  'invoiceNo',
  'total',
  'paid',
  'due',
  'vehicle',
  'driverName',
  'driverPhone',
  'pickupTime',
  'returnTime',
  'eventTime',
  'transportMode',
  'amount',
  'bkashNumber',
  'cashCounter',
  'update',
  'team',
  'area',
  'headline', // group message status: "New home visit request", "Team assigned", … (by status)
  'ageSex',
  'guardian',
  'transport',
  'senderName', // "Send a message": the person sending it
  'billItems', // "Send a message": one line per test with its H360 code
  // visit reminders (lib/services/reminders.ts)
  'personName',
  'timeLeft', // "in 2 hours" · "tomorrow" ("2 ঘণ্টা পর" for the patient)
  'dayGreeting', // "Good morning" · "Good afternoon" · "Good evening" by the Dhaka clock when it goes ("শুভ সকাল" … for the patient)
  'visitTime',
  'teamNames', // a line with an empty {teamNames} / {vehicle} / {mapLink} is left out
  'mapLink',
  'billSummary', // the bill: each line with its price, Total · Discount · Payable, Paid · Due, bKash line
] as const

export const DEFAULT_TEMPLATES: TemplateDef[] = [
  {
    key: 'patient_received',
    name: 'Request received (website)',
    channel: ['EMAIL', 'WHATSAPP'],
    audience: 'Patient',
    subject: 'আপনার হোম কেয়ার অনুরোধ পেয়েছি · {requestNo}',
    body: 'সম্মানিত স্যার/ম্যাডাম, ধন্যবাদ — আপনার হোম কেয়ার অনুরোধটি আমরা পেয়েছি।\nসেবা: {serviceType}\nপছন্দের সময়: {date}, {slot}\nঠিকানা: {address}\nআমাদের হোম কেয়ার কো-অর্ডিনেটর শিগগিরই ফোন করে নিশ্চিত করবেন। জরুরি প্রয়োজনে কল করুন {hospitalPhone}।\n— Unico Hospitals, Family Medicine',
  },
  {
    key: 'staff_approved',
    name: 'Staff account approved',
    channel: ['EMAIL'],
    audience: 'Staff',
    subject: 'Your Unico HomeCare account is approved',
    body: 'Respected Sir/Madam, your Unico HomeCare account has been approved ({designation}).\nSign in with your Google account at {loginLink}\nWelcome to the Home Care team.\n— Unico Hospitals, Family Medicine',
  },
  {
    key: 'patient_confirmed',
    name: 'Request confirmed',
    channel: ['WHATSAPP', 'EMAIL'],
    audience: 'Patient',
    subject: 'আপনার হোম কেয়ার ভিজিট নিশ্চিত হয়েছে · {requestNo}',
    body: 'সম্মানিত স্যার/ম্যাডাম, আপনার হোম কেয়ার ভিজিট নিশ্চিত করা হয়েছে।\nসেবা: {serviceType}\nটেস্ট: {tests}\nসময়: {date}, {slot}\nআমাদের টিম নির্ধারিত সময়ে পৌঁছাবে। প্রয়োজনে কল করুন {hospitalPhone}।\n— Unico Hospitals, Family Medicine',
  },
  {
    key: 'patient_assigned',
    name: 'Team assigned (patient)',
    channel: ['WHATSAPP', 'EMAIL'],
    audience: 'Patient',
    subject: 'আপনার কেয়ার টিম · {requestNo}',
    body: 'সম্মানিত স্যার/ম্যাডাম, আপনার ভিজিটের জন্য {staffName} ({designation}) কে দায়িত্ব দেওয়া হয়েছে।\nসময়: {date}, {slot}\n— Unico Hospitals, Family Medicine',
  },
  {
    key: 'staff_assigned',
    name: 'Assignment notice (staff)',
    channel: ['WHATSAPP', 'PUSH', 'EMAIL'],
    audience: 'Staff',
    subject: 'New home care assignment · {requestNo}',
    body: 'New home care assignment\nPatient: {patientName} ({age}/{gender})\nUHID: {uhid}\nService: {serviceType}\nTests: {tests}\nAddress: {address}\nTime: {date}, {slot}\nPhone: {patientPhone}\nNotes: {notes}\nYour bag & checklist: {visitLink}\nPlease Accept in the app.',
  },
  {
    key: 'staff_rescheduled',
    name: 'Visit rescheduled (staff)',
    channel: ['WHATSAPP'],
    audience: 'Staff',
    subject: 'Visit rescheduled · {requestNo}',
    body: 'Respected Sir/Madam, the home visit for {patientName} ({serviceType}) has moved to {date}, {slot}.\nUHID: {uhid}\nReason: {reason}\nIt will be assigned again — watch the app.\n— Unico HomeCare',
  },
  {
    key: 'staff_cancelled',
    name: 'Visit cancelled (staff / driver)',
    channel: ['WHATSAPP'],
    audience: 'Staff',
    subject: 'Visit cancelled · {requestNo}',
    body: 'Respected Sir/Madam, the home visit for {patientName} on {date}, {slot} is cancelled.\nUHID: {uhid}\nReason: {reason}\n— Unico HomeCare',
  },
  {
    key: 'patient_en_route',
    name: 'Staff on the way',
    channel: ['WHATSAPP'],
    audience: 'Patient',
    subject: 'আপনার কেয়ার টিম পথে আছে',
    body: '{staffName} ({designation}) আপনার বাসার পথে রওনা দিয়েছেন।\nলাইভ লোকেশন দেখুন: {trackLink}\n— Unico Hospitals',
  },
  {
    key: 'patient_arrived',
    name: 'Staff arrived',
    channel: ['WHATSAPP'],
    audience: 'Patient',
    subject: 'আপনার কেয়ার টিম পৌঁছেছে',
    body: '{staffName} ({designation}) আপনার বাসায় পৌঁছেছেন। — Unico Hospitals',
  },
  {
    key: 'patient_completed',
    name: 'Visit completed · thank you',
    channel: ['WHATSAPP', 'EMAIL'],
    audience: 'Patient',
    subject: 'ধন্যবাদ · আপনার হোম কেয়ার ভিজিট সম্পন্ন হয়েছে',
    body: 'সম্মানিত স্যার/ম্যাডাম {patientGreetName},\nআপনার হোম কেয়ার ভিজিট সফলভাবে সম্পন্ন হয়েছে ✅\nUnico Hospitals-এর উপর আস্থা রাখার জন্য আন্তরিক ধন্যবাদ 🙏\n\n⭐ আপনার অভিজ্ঞতা কেমন ছিল? মাত্র 1 মিনিটে জানান:\n{feedbackLink}\n\nআপনার মতামত আমাদের সেবা আরও উন্নত করতে সাহায্য করবে।\nযেকোনো প্রয়োজনে কল করুন: {hospitalPhone}\n— Unico Hospitals, Family Medicine',
  },
  {
    key: 'patient_feedback_thanks',
    name: 'Feedback received · thank you',
    channel: ['WHATSAPP', 'EMAIL'],
    audience: 'Patient',
    subject: 'আপনার মতামতের জন্য ধন্যবাদ · Unico Hospitals',
    body: 'সম্মানিত স্যার/ম্যাডাম {patientGreetName},\nআপনার মূল্যবান মতামতের জন্য আন্তরিক ধন্যবাদ 🙏\nআপনার রেটিং: {ratingStars}\n\nআপনার মতামত আমরা গুরুত্বের সাথে দেখব এবং সেবা আরও ভালো করতে কাজ করব।\nআবার প্রয়োজনে কল করুন: {hospitalPhone}\n— Unico Hospitals, Family Medicine',
  },
  {
    key: 'patient_rescheduled',
    name: 'Visit rescheduled',
    channel: ['WHATSAPP', 'EMAIL'],
    audience: 'Patient',
    subject: 'আপনার ভিজিটের সময় পরিবর্তন হয়েছে · {requestNo}',
    body: 'সম্মানিত স্যার/ম্যাডাম, আপনার হোম কেয়ার ভিজিটের সময় পরিবর্তন করে {date}, {slot} করা হয়েছে। এই সময় সুবিধাজনক না হলে কল করুন {hospitalPhone}।',
  },
  {
    key: 'patient_cancelled',
    name: 'Request cancelled',
    channel: ['WHATSAPP', 'EMAIL'],
    audience: 'Patient',
    subject: 'আপনার হোম কেয়ার অনুরোধ বাতিল হয়েছে · {requestNo}',
    body: 'সম্মানিত স্যার/ম্যাডাম, আপনার হোম কেয়ার অনুরোধটি বাতিল করা হয়েছে। কোনো সহায়তা লাগলে কল করুন {hospitalPhone}।',
  },
  {
    key: 'dept_visit_report',
    name: 'Visit report (department)',
    channel: ['EMAIL'],
    audience: 'Department',
    subject: 'Visit report {requestNo} · {patientName} · {serviceType}',
    body: 'Visit report {requestNo}\nPatient: {patientName}\nUHID: {uhid}\nService: {serviceType}\nTests: {tests}\nStaff: {staffName}\nCheck-in {checkInAt} · Check-out {checkOutAt} · Duration {durationMin} min\nChecklist {doneCount}/{totalCount}\nNotes: {notes}',
  },
  {
    key: 'admin_escalation',
    name: 'Escalation alert',
    channel: ['PUSH', 'EMAIL'],
    audience: 'Admin',
    subject: 'Escalation · {requestNo} still unaccepted',
    body: '{requestNo} still unaccepted after {minutes} min ({staffName} declined: {reason}). Next candidate: {nextStaff}.',
  },
  {
    key: 'admin_daily_digest',
    name: 'Daily digest',
    channel: ['EMAIL'],
    audience: 'Admin',
    subject: 'Home care daily digest · {date}',
    body: '{notes}',
  },
  {
    key: 'hod_new_request',
    name: 'New request → head of department',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'New home care request · {requestNo}',
    body: 'Respected Sir/Madam, a new home care request needs assignment.\nPriority: {priority}\nService: {serviceType}\nTests: {tests}\nPatient: {patientName} ({age}/{gender}) · {patientPhone}\nUHID: {uhid}\nAddress: {address}\nPreferred: {date}, {slot}\nOpen: {requestLink}\n— Unico HomeCare',
  },
  {
    key: 'car_requested',
    name: 'Car requested → Security / Transport',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'Unico car requested · {requestNo}',
    body: 'Unico car requested · {patientName}{uhidTag}\nVisit: {date}, {slot}\nTo: {address}\nService: {serviceType}\nTests: {tests}\nOpen: {requestLink}\n— Unico HomeCare',
  },
  {
    key: 'car_allotted',
    name: 'Car allotted → Security / Transport',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'Car allotted · {requestNo}',
    body: 'Car allotted · {patientName}{uhidTag}\nVehicle: {vehicle}\nDriver: {driverName} {driverPhone}\nPick-up at hospital {pickupTime} · back about {returnTime}\nVisit: {date}, {slot}\nTo: {address}\n— Unico HomeCare',
  },
  {
    key: 'car_changed',
    name: 'Trip time changed → Security / Transport',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'Trip time changed · {requestNo}',
    body: 'UPDATED trip time · {patientName}{uhidTag}\nNew visit time: {date}, {slot}\nVehicle: {vehicle} · driver {driverName}\nTo: {address}\n— Unico HomeCare',
  },
  {
    key: 'car_cancelled',
    name: 'Trip cancelled → Security / Transport',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'Trip cancelled · {requestNo}',
    body: 'Trip CANCELLED · {patientName}{uhidTag}\nThe home visit on {date} ({slot}) is cancelled — the car is not needed.\nVehicle: {vehicle} · driver {driverName}\nReason: {reason}\n— Unico HomeCare',
  },
  {
    key: 'car_own',
    name: 'No car · own transport → Security / Transport',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'No hospital car · {requestNo}',
    body: 'No hospital car for the visit to {patientName}{uhidTag} — the team goes by {transportMode}.\nVisit: {date}, {slot}\nTo: {address}\nPetty cash: {amount} given\n— Unico HomeCare',
  },
  {
    key: 'petty_cash',
    name: 'Petty cash given → staff',
    channel: ['WHATSAPP'],
    audience: 'Staff',
    subject: 'Petty cash {amount} · {requestNo}',
    body: 'Respected Sir/Madam, petty cash {amount} is approved for your transport ({transportMode}) to the home visit on {date}, {slot}.\nTo: {address}\nCollect it from {cashCounter} with the voucher attached.\n— Unico HomeCare',
  },
  {
    key: 'car_out',
    name: 'Car left hospital → Security / Transport',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'Car left the hospital · {requestNo}',
    body: 'Car left the hospital at {eventTime} · {patientName}{uhidTag}\nVehicle: {vehicle} · driver {driverName}\nTo: {address}\nExpected back about {returnTime}\n— Unico HomeCare',
  },
  {
    key: 'car_back',
    name: 'Car back at hospital → Security / Transport',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'Car back at the hospital · {requestNo}',
    body: 'Car back at the hospital at {eventTime} · {patientName}{uhidTag}\nVehicle: {vehicle} · driver {driverName}\n— Unico HomeCare',
  },
  {
    key: 'visit_live',
    name: 'Live update at every step → Live updates group',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: '{requestNo} · live update',
    body: '{update}\nPatient: {patientName}{uhidTag} · {area}\nService: {serviceType}\nTests: {tests}\nTeam: {team}\nOpen: {requestLink}\n— Unico HomeCare',
  },
  {
    key: 'visit_update',
    name: 'Visit update (short summary)',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'Visit update · {requestNo}',
    body: '{summary}\n— Unico HomeCare',
  },
  {
    key: 'group_message',
    name: 'Group message (copy for the team group)',
    channel: ['WHATSAPP'],
    audience: 'Department',
    subject: 'Group message · {requestNo}',
    body: '*Unico Home Care Request*\n*Status:* {headline}\n\n*Patient:* {patientName}{uhidTag}\n*Phone:* {patientPhone}\n*Guardian:* {guardian}\n*Age / Sex:* {ageSex}\n*Area:* {area}\n*Address:* {address}\n\n*Service:* {serviceType}\n*Tests:* {tests}\n*Date & time:* {date} · {slot}\n*Priority:* {priority}\n\n*Team:* {team}\n*Transport:* {transport}\n*Note:* {notes}\n\n— Unico HomeCare',
  },
  {
    key: 'patient_visit_summary',
    name: 'Visit summary for the patient',
    channel: ['WHATSAPP'],
    audience: 'Patient',
    subject: 'আপনার হোম ভিজিটের সারসংক্ষেপ · {requestNo}',
    body: '{summary}\nকোনো প্রশ্ন থাকলে কল করুন {hospitalPhone}।\n— Unico Hospitals, Family Medicine',
  },
  {
    key: 'daily_summary',
    name: 'Daily WhatsApp summary',
    channel: ['WHATSAPP'],
    audience: 'Admin',
    subject: 'Home care · daily summary',
    body: '{summary}',
  },
  {
    key: 'patient_bill',
    name: 'Bill copy to patient',
    channel: ['WHATSAPP'],
    audience: 'Patient',
    subject: 'আপনার বিল · {invoiceNo}',
    body: 'সম্মানিত স্যার/ম্যাডাম, আপনার হোম কেয়ার ভিজিটের বিল সংযুক্ত করা হলো (বিল নং {invoiceNo})।\nUHID: {uhid}\nমোট {total} · পরিশোধিত {paid} · বাকি {due}\nকোনো প্রশ্ন থাকলে কল করুন {hospitalPhone}।\n— Unico Hospitals',
  },
  {
    key: 'patient_bill_details',
    name: 'Bill details to patient',
    channel: ['WHATSAPP', 'EMAIL'],
    audience: 'Patient',
    subject: 'আপনার হোম কেয়ার বিল · {patientName}',
    body: 'সম্মানিত স্যার/ম্যাডাম, আপনার হোম কেয়ার ভিজিটের বিলের বিবরণ নিচে দেওয়া হলো।\nরোগী: {patientName}{uhidTag}\n{billSummary}\nকোনো প্রশ্ন থাকলে কল করুন {hospitalPhone}।\n— Unico Hospitals',
  },
  {
    key: 'patient_bkash',
    name: 'Pay with bKash (QR picture)',
    channel: ['WHATSAPP'],
    audience: 'Patient',
    subject: 'বিকাশে পরিশোধ · {due}',
    body: 'সম্মানিত স্যার/ম্যাডাম, আপনি বিকাশে হোম কেয়ার বিল পরিশোধ করতে পারেন।\nরোগী: {patientName}{uhidTag}\nপরিশোধের পরিমাণ: {due}\nবিল নং: {invoiceNo}\nছবির QR কোডটি বিকাশ অ্যাপ (বা যেকোনো ব্যাংক অ্যাপ) দিয়ে স্ক্যান করুন, অথবা মার্চেন্ট নম্বর {bkashNumber} (Unico Hospitals PLC)-এ Make Payment করুন। রেফারেন্সে {invoiceNo} লিখুন।\nপরিশোধের পর পেমেন্টের স্ক্রিনশট বা TrxID এই হোয়াটসঅ্যাপে পাঠান।\nকোনো প্রশ্ন থাকলে কল করুন {hospitalPhone}।\n— Unico Hospitals',
  },
  {
    key: 'staff_bill',
    name: 'Bill copy to care team',
    channel: ['WHATSAPP'],
    audience: 'Staff',
    subject: 'Bill copy · {requestNo}',
    body: 'Bill copy · {patientName}{uhidTag}\nInvoice {invoiceNo} · Total {total} · Paid {paid} · Due {due}\n— Unico HomeCare',
  },
  // ---- visit automation (lib/services/reminders.ts): a soft (gentle) reminder to each person before the visit.
  //      {timeLeft} = "in 2 hours" / "tomorrow" — for the patient in Bangla: "2 ঘণ্টা পর" / "আগামীকাল"
  {
    key: 'reminder_patient',
    name: 'Soft reminder before the visit (patient)',
    channel: ['WHATSAPP'],
    audience: 'Patient',
    subject: 'হোম কেয়ার ভিজিটের রিমাইন্ডার',
    body: '{dayGreeting}, সম্মানিত স্যার/ম্যাডাম {patientGreetName},\nএটি একটি সৌজন্যমূলক রিমাইন্ডার 🌸\nআপনার হোম কেয়ার ভিজিট {timeLeft} — {date}, {visitTime}।\nসেবা: {serviceType}\nআমাদের টিম: {teamNames}\nঠিকানা: {address}\n\nঅনুগ্রহ করে প্রস্তুত থাকবেন। সময় পরিবর্তন বা যেকোনো প্রয়োজনে কল করুন: {hospitalPhone}\nধন্যবাদ 🙏\n— Unico Hospitals, Family Medicine',
  },
  {
    key: 'reminder_staff',
    name: 'Soft reminder before the visit (care team)',
    channel: ['WHATSAPP', 'PUSH'],
    audience: 'Staff',
    subject: 'Visit {timeLeft} · {patientName}',
    body: '{dayGreeting}, respected Sir/Madam 🌸\nA gentle reminder: your home visit is {timeLeft}.\nPatient: {patientName}{uhidTag}\nService: {serviceType}\nTests: {tests}\nTime: {date}, {visitTime}\nAddress: {address}\nMap: {mapLink}\nPatient phone: {patientPhone}\nCar: {vehicle} · pick-up {pickupTime}\nKindly be ready on time. Thank you 🙏\n— Unico HomeCare',
  },
  {
    key: 'reminder_driver',
    name: 'Soft reminder before the visit (driver)',
    channel: ['WHATSAPP', 'PUSH'],
    audience: 'Staff',
    subject: 'Pick-up {timeLeft} · {patientName}',
    body: '{dayGreeting}, respected Sir/Madam 🌸\nA gentle reminder: the car pick-up is {timeLeft} ({pickupTime}).\nCar: {vehicle}\nTeam: {teamNames}\nGoing to: {address}\nMap: {mapLink}\nVisit time: {date}, {visitTime}\nKindly have the car ready. Thank you 🙏\n— Unico HomeCare',
  },
  {
    key: 'reminder_supervisor',
    name: 'Soft reminder before the visit (supervisors / coordinators)',
    channel: ['WHATSAPP', 'PUSH'],
    audience: 'Admin',
    subject: 'Visit {timeLeft} · {patientName}',
    body: '{dayGreeting}, respected Sir/Madam 🌸\nA gentle reminder: a home visit is {timeLeft}.\nPatient: {patientName} · {serviceType}\nTime: {date}, {visitTime}\nTeam: {teamNames}\nCar: {vehicle} · driver {driverName} · pick-up {pickupTime}\nAddress: {address}\nThank you 🙏\n— Unico HomeCare',
  },
  {
    key: 'auth_code',
    name: 'Sign-in / reset code',
    channel: ['EMAIL'],
    audience: 'Staff',
    subject: 'Your Unico HomeCare code: {code}',
    body: 'Your one-time code is {code}. It expires in 10 minutes. If you did not request it, ignore this email.',
  },
]

const empty = (v: unknown) => v == null || v === ''
/** Fill {placeholders}. Optional ones: a line with an empty {uhid} / {tests} is left out; an empty {uhidTag} / {patientGreetName} is nothing. */
const LINE_OPTIONAL = ['uhid', 'tests', 'visitLink', 'ratingStars', 'vehicle', 'teamNames', 'mapLink']
export function renderText(tpl: string, vars: Record<string, unknown>) {
  return tpl
    .split('\n')
    .filter((line) => !LINE_OPTIONAL.some((k) => line.includes(`{${k}}`) && empty(vars[k])))
    .join('\n')
    .replace(/\{(\w+)\}/g, (m, k) => (empty(vars[k]) ? (k === 'notes' ? '—' : k === 'uhidTag' || k === 'patientGreetName' ? '' : m) : String(vars[k])))
    .replace(/ +([,।])/g, '$1') // "স্যার/ম্যাডাম ," when the name is not known
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Branded email shell (E1). Inline styles only, for email clients. */
export function emailShell(opts: { title: string; bodyText: string; cta?: { label: string; url: string }; footer?: string; preheader?: string }) {
  // same origin rule as lib/links.ts baseUrl() (this module is also used by client components, so no server import)
  const base = (process.env.APP_BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).replace(/\/+$/, '')
  const paragraphs = esc(opts.bodyText)
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:24px;color:#334155">${p.replace(/~([^~\n]+)~/g, '<s style="color:#94A3B8">$1</s>').replace(/\n/g, '<br>')}</p>`)
    .join('')
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#F1F5F9;font-family:'DM Sans',Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader ?? '')}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F5F9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(15,23,42,.08)">
<tr><td style="padding:20px 28px;border-bottom:3px solid #0090CA"><img src="${base}/logo.svg" alt="Unico Hospitals" height="36" style="display:block;height:36px"></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:20px;line-height:28px;color:#0F172A">${esc(opts.title)}</h1>
${paragraphs}
${opts.cta ? `<a href="${opts.cta.url}" style="display:inline-block;background:#0090CA;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:10px;margin-top:6px">${esc(opts.cta.label)}</a>` : ''}
</td></tr>
<tr><td style="padding:18px 28px;background:#F8FAFC;font-size:12px;line-height:18px;color:#64748B">${esc(opts.footer ?? 'Unico Hospitals PLC · Family Medicine · Home Care · Dhaka')}<br>This is an automated message from Unico HomeCare.</td></tr>
</table></td></tr></table></body></html>`
}
