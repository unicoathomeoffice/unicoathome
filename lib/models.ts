import mongoose, { Schema, Types, type Model } from 'mongoose'
import {
  AVAILABILITY,
  PAYMENT_METHODS,
  PRIORITIES,
  REQUEST_SOURCES,
  ROLES,
  SHIFTS,
  STATUSES,
  TRANSPORT_MODES,
  NOTE_TYPES,
  NOTE_VISIBILITY,
  APPROVAL_TYPES,
  VEHICLE_STATUSES,
} from './constants'

const { ObjectId, Mixed } = Schema.Types
const opts = { timestamps: true, minimize: false }

// Deliberately untyped (Model<any>): mongoose 9 generic inference over these schemas exhausts tsc memory.
function model(name: string, schema: Schema<any>, collection: string): Model<any> {
  return (mongoose.models[name] as Model<any>) || mongoose.model(name, schema, collection)
}

// ---------------------------------------------------------------- master data
const DepartmentSchema = new Schema<any>(
  {
    code: String,
    name: { type: String, required: true },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
    /** heads of department: they assign this department's staff to its services' requests */
    headIds: [{ type: ObjectId, ref: 'User' }],
    /** ServiceType codes this department covers */
    serviceCodes: [String],
  },
  opts,
)
export const Department = model('Department', DepartmentSchema, 'departments')

const DesignationSchema = new Schema<any>(
  { title: { type: String, required: true }, departmentId: { type: ObjectId, ref: 'Department' }, grade: String, isActive: { type: Boolean, default: true }, sortOrder: { type: Number, default: 0 } },
  opts,
)
export const Designation = model('Designation', DesignationSchema, 'designations')

const ZoneSchema = new Schema<any>(
  { name: { type: String, required: true }, travelBufferMin: { type: Number, default: 45 }, isActive: { type: Boolean, default: true }, sortOrder: { type: Number, default: 0 } },
  opts,
)
export const Zone = model('Zone', ZoneSchema, 'zones')

const ServiceTypeSchema = new Schema<any>(
  {
    code: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    category: String, // Doctor · Nursing · Lab · Physio · Other
    requiredSkills: [String],
    defaultDurationMin: { type: Number, default: 45 },
    fee: { type: Number, default: 0 },
    /** the H360 billing item for this service's home care charge (e.g. 26903829 Home Lab Sample Collection): the live
     *  bill takes its price and discount from H360; unset = the fee above */
    h360Code: String,
    requiresPrescription: { type: Boolean, default: false }, // public booking must attach a prescription (e.g. injections)
    checklist: [{ _id: false, key: String, label: String, mandatory: { type: Boolean, default: true }, sortOrder: Number }],
    // after the team is back at the hospital (e.g. samples handed to the lab). Left unset until an admin saves it,
    // so the built-in defaults apply (lib/services/after-checklist.ts); an empty list means "none".
    afterChecklist: {
      type: [{ _id: false, key: String, label: String, mandatory: { type: Boolean, default: true }, sortOrder: Number, withNote: Boolean, notePrompt: String }],
      default: undefined,
    },
    // bag for this service (Settings → Services): recommended to take, the minimum that must be packed before the
    // journey (0 = optional), and the usual consumption per visit (pre-fills "Consumables used")
    kit: [{ _id: false, itemId: { type: ObjectId, ref: 'Equipment' }, recommendedQty: { type: Number, default: 1 }, minQty: { type: Number, default: 0 }, usualUse: Number }],
    vitalsRequired: [String],
    staffMix: [{ _id: false, role: String, count: Number }],
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  opts,
)
export const ServiceType = model('ServiceType', ServiceTypeSchema, 'service_types')

/** Instruments and consumables a home visit can take (Settings → Equipment & consumables). */
const EquipmentSchema = new Schema<any>(
  {
    name: { type: String, required: true },
    type: { type: String, enum: ['EQUIPMENT', 'CONSUMABLE'], default: 'CONSUMABLE' }, // equipment comes back · consumables are used up
    unit: { type: String, default: 'pcs' },
    imageId: { type: ObjectId, ref: 'Attachment' },
    notes: String,
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
    createdBy: { type: ObjectId, ref: 'User' },
    // the store: how many are in stock now (lib/services/stock.ts keeps it, every change is a StockMove)
    stock: { type: Number, default: 0 },
    alertBelow: { type: Number, default: 0 }, // low-stock level (0 = no alert)
    // smart grouping (lib/store-groups.ts): "IV cannula" · "22G" · "B Braun" — siblings share the family
    family: String,
    variant: String,
    brand: String,
    // more pictures (front, back, label, box…); imageId above is the cover (lib/services/item-images.ts)
    images: [{ _id: false, attachmentId: { type: ObjectId, ref: 'Attachment' }, caption: String, at: Date }],
    h360Code: { type: String, index: true }, // item code in H360 (Nursing Services - Family Medicine sub-store)
    // H360 match (lib/services/store-sync.ts): both stores agreed on h360LastStock at h360SyncedAt
    h360SyncedAt: Date,
    h360LastStock: Number,
    tolerance: { type: Number, default: 0 }, // a gap this small counts as matched (e.g. loose stationery)
  },
  opts,
)
export const Equipment = model('Equipment', EquipmentSchema, 'equipment_items')

/** Store ledger, append-only: every change of an item's stock and why (opening, received, used on a visit, count). */
const StockMoveSchema = new Schema<any>(
  {
    itemId: { type: ObjectId, ref: 'Equipment', required: true },
    delta: { type: Number, required: true }, // + in, − out
    balance: Number, // stock after this move
    // LOAN_IN: borrowed (taken) · LOAN_OUT: lent (given) · LOAN_RETURN_OUT: we gave a borrowed item back · LOAN_RETURN_IN: a lent item came back
    reason: { type: String, enum: ['OPENING', 'RECEIVED', 'VISIT', 'ADJUST', 'MANUAL', 'LOAN_IN', 'LOAN_OUT', 'LOAN_RETURN_IN', 'LOAN_RETURN_OUT'], required: true },
    loanId: { type: ObjectId, ref: 'StoreLoan' },
    requestId: { type: ObjectId, ref: 'HomecareRequest' }, // VISIT: the visit the consumables were used on
    consumptionId: { type: ObjectId, ref: 'StoreConsumption' }, // MANUAL: the admin's consumption entry
    // corrections (lib/services/stock.ts correctMove): the original keeps its delta; a new ADJUST move (fixOf) puts the
    // stock right, and the original records what it should have been (fixedTo) and why
    fixOf: { type: ObjectId, ref: 'StockMove' },
    fixedTo: Number,
    fixes: [{ _id: false, at: Date, by: { type: ObjectId, ref: 'User' }, why: String, from: Number, to: Number }],
    note: String,
    by: { type: ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
  },
  { timestamps: false },
)
StockMoveSchema.index({ itemId: 1, at: -1 })
StockMoveSchema.index({ requestId: 1, itemId: 1 }, { partialFilterExpression: { requestId: { $exists: true } } })
export const StockMove = model('StockMove', StockMoveSchema, 'stock_moves')

/** Consumption entered by hand by a store admin (used in clinic, wastage, expired…) — like H360's Department Consumption. */
const StoreConsumptionSchema = new Schema<any>(
  {
    no: { type: String, required: true, unique: true }, // SC-261111-01
    items: [{ _id: false, itemId: { type: ObjectId, ref: 'Equipment' }, name: String, unit: String, qty: Number }],
    reason: { type: String, enum: ['CLINIC', 'PATIENT', 'WASTAGE', 'EXPIRED', 'TRANSFER', 'OTHER'], required: true },
    requestId: { type: ObjectId, ref: 'HomecareRequest' },
    patientName: String,
    note: String,
    at: { type: Date, default: Date.now }, // when it was used
    by: { type: ObjectId, ref: 'User' },
    voidedAt: Date,
    voidedBy: { type: ObjectId, ref: 'User' },
    voidReason: String,
    // corrections: who changed what and why (the stock was put right with correction moves)
    edits: [{ _id: false, at: Date, by: { type: ObjectId, ref: 'User' }, why: String, before: Schema.Types.Mixed, after: Schema.Types.Mixed }],
  },
  { timestamps: true },
)
StoreConsumptionSchema.index({ at: -1 })
export const StoreConsumption = model('StoreConsumption', StoreConsumptionSchema, 'store_consumptions')

/** Loans of store items: TAKEN (we borrowed — stock up, we owe it back) or GIVEN (we lent — stock down, they owe us). */
const StoreLoanSchema = new Schema<any>(
  {
    no: { type: String, required: true, unique: true }, // LT-261111-01 (taken) · LG-261111-01 (given)
    direction: { type: String, enum: ['TAKEN', 'GIVEN'], required: true },
    partner: {
      kind: { type: String, enum: ['DEPARTMENT', 'STAFF', 'OUTSIDE'], required: true },
      name: { type: String, required: true }, // typed by hand ("Emergency", "MICU L-7", a person, another hospital)
      phone: String,
      userId: { type: ObjectId, ref: 'User' },
    },
    items: [{ _id: false, itemId: { type: ObjectId, ref: 'Equipment' }, name: String, unit: String, qty: Number, returnedQty: { type: Number, default: 0 } }],
    status: { type: String, enum: ['OPEN', 'PARTLY_RETURNED', 'RETURNED', 'WRITTEN_OFF'], default: 'OPEN' },
    at: { type: Date, default: Date.now },
    dueAt: Date,
    note: String,
    requestId: { type: ObjectId, ref: 'HomecareRequest' },
    by: { type: ObjectId, ref: 'User' },
    returns: [{ _id: false, at: Date, by: { type: ObjectId, ref: 'User' }, items: [{ _id: false, itemId: { type: ObjectId, ref: 'Equipment' }, qty: Number }], note: String, undoneAt: Date, undoneBy: { type: ObjectId, ref: 'User' }, undoReason: String }],
    closedAt: Date,
    writeOffReason: String,
    remindedAt: Date, // last overdue reminder
    // corrections: who changed what and why (the stock was put right with correction moves)
    edits: [{ _id: false, at: Date, by: { type: ObjectId, ref: 'User' }, why: String, before: Schema.Types.Mixed, after: Schema.Types.Mixed }],
  },
  { timestamps: true },
)
StoreLoanSchema.index({ status: 1, dueAt: 1 })
StoreLoanSchema.index({ 'partner.name': 1 })
export const StoreLoan = model('StoreLoan', StoreLoanSchema, 'store_loans')

/** A store item that does not match H360 — followed up until resolved (or accepted for a while, with a reason). */
const StoreIssueSchema = new Schema<any>(
  {
    itemId: { type: ObjectId, ref: 'Equipment' },
    code: String, // H360 code (also for items only in H360)
    name: String,
    status: { type: String, enum: ['OPEN', 'IN_PROGRESS', 'ACCEPTED', 'RESOLVED'], default: 'OPEN' },
    kind: String, // TO_CONSUME · H360_LOWER · H360_HIGHER · ONLY_H360 · ONLY_LOCAL
    since: { type: Date, default: Date.now }, // first seen
    lastDiff: Number,
    lastValue: Number, // ৳
    assignedTo: { type: ObjectId, ref: 'User' },
    acceptedReason: String,
    acceptedUntil: Date,
    resolvedHow: String, // matched · consumed in H360 · received · added · accepted · cleared
    resolvedAt: Date,
    resolvedBy: { type: ObjectId, ref: 'User' },
    log: [{ _id: false, at: Date, by: { type: ObjectId, ref: 'User' }, byName: String, text: String }],
  },
  { timestamps: true },
)
StoreIssueSchema.index({ status: 1, code: 1 })
export const StoreIssue = model('StoreIssue', StoreIssueSchema, 'store_issues')

/** Every comparison with H360, for the trend (differences and ৳ out of balance over time). */
const StoreSnapshotSchema = new Schema<any>(
  {
    at: { type: Date, default: Date.now },
    h360Total: Number,
    localTotal: Number,
    items: Number,
    matched: Number,
    differences: Number,
    toConsume: Number,
    unexplained: Number,
    value: Number, // ৳ out of balance (|difference| × H360 purchase price)
    by: { type: ObjectId, ref: 'User' }, // empty = background check
  },
  { timestamps: false },
)
StoreSnapshotSchema.index({ at: -1 })
export const StoreSnapshot = model('StoreSnapshot', StoreSnapshotSchema, 'store_snapshots')

// ---------------------------------------------------------------- users
const UserSchema = new Schema<any>(
  {
    employeeId: { type: String, required: true, unique: true },
    username: String,
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true },
    whatsapp: String,
    email: { type: String, lowercase: true, trim: true },
    gender: { type: String, enum: ['M', 'F', 'O'] }, // "Respected Sir / Madam" in messages (empty: the H360 roster's)
    passwordHash: { type: String, select: false },
    role: { type: String, enum: ROLES, required: true },
    roles: [{ type: String, enum: ROLES }], // extra roles the person also acts as (e.g. NURSE + HC_ADMIN); permissions are the union
    customRoleId: { type: ObjectId, ref: 'CustomRole' }, // optional A2 custom role: overrides the base role's permissions
    grants: [String], // permissions given to this one person on top of their role (e.g. hospital WhatsApp); super admin only
    departmentId: { type: ObjectId, ref: 'Department' },
    designationId: { type: ObjectId, ref: 'Designation' },
    // e-signature (Account page): stamped on forms only for actions this person performs
    signatureId: { type: ObjectId, ref: 'Attachment' },
    /** this person (a dept. head) lets their signature be stamped as approver on car requisitions */
    autoSignApprover: Boolean,
    skills: [String],
    zones: [String],
    platformAccess: [{ type: String, enum: ['web', 'app'] }],
    shift: { type: String, enum: SHIFTS, default: 'MORNING' },
    availability: { type: String, enum: AVAILABILITY, default: 'ON_DUTY' },
    status: { type: String, enum: ['ACTIVE', 'SUSPENDED', 'PENDING'], default: 'ACTIVE' },
    photoUrl: String,
    notificationPrefs: {
      push: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: true },
      quietHours: { from: { type: String, default: '22:00' }, to: { type: String, default: '07:00' } },
    },
    // drivers
    vehicleId: { type: ObjectId, ref: 'Vehicle' },
    supervisorId: { type: ObjectId, ref: 'User' },
    licenceNo: String,
    licenceExpiry: Date,
    stats: { visitsMonth: { type: Number, default: 0 }, onTimePct: { type: Number, default: 0 }, avgRating: { type: Number, default: 0 } },
    mustChangePassword: { type: Boolean, default: false },
    lastLoginAt: Date,
    createdBy: { type: ObjectId, ref: 'User' },
    deletedAt: Date,
    // outside staff: hospital employees picked from the HIS roster (lib/h360-staff.ts) — on a care team, no login
    external: Boolean,
    source: String, // 'H360'
    hisDesignation: String,
    hisDepartment: String,
  },
  opts,
)
UserSchema.index({ email: 1 }, { unique: true, sparse: true })
UserSchema.index({ role: 1, availability: 1 })
export const User = model('User', UserSchema, 'users')

const SessionSchema = new Schema<any>(
  {
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    jti: { type: String, required: true, unique: true },
    client: { type: String, enum: ['web', 'app'] },
    userAgent: String,
    ip: String,
    lastSeenAt: Date,
    expiresAt: Date,
    revokedAt: Date,
  },
  opts,
)
export const Session = model('Session', SessionSchema, 'sessions')

/**
 * A phone running the native Android app (POST /api/v1/devices). installId is a random id the app makes once per
 * install; jti ties the device to the session that registered it, so signing out also stops its push messages.
 */
const DeviceSchema = new Schema<any>(
  {
    installId: { type: String, required: true, unique: true },
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    jti: { type: String, index: true },
    platform: { type: String, default: 'android' },
    model: String,
    osVersion: String,
    appVersion: String,
    appBuild: Number,
    pushToken: { type: String, index: true },
    pushUpdatedAt: Date,
    /** this phone holds the WhatsApp connection (one at a time, lib/wa host mode) */
    waHost: { type: Boolean, default: false },
    lastSeenAt: Date,
    revokedAt: Date,
  },
  opts,
)
export const Device = model('Device', DeviceSchema, 'devices')

// ---------------------------------------------------------------- patients
const PatientSchema = new Schema<any>(
  {
    uhid: { type: String, index: { sparse: true } }, // hospital MRN / UHID
    name: { type: String, required: true },
    phone: { type: String, required: true, index: true },
    photoUrl: String, // profile photo (/api/v1/avatars/<id>, lib/avatars.ts)
    altPhone: String,
    gender: { type: String, enum: ['M', 'F', 'O'] },
    dob: Date,
    ageYears: Number,
    bloodGroup: String,
    address: { area: String, thana: String, district: { type: String, default: 'Dhaka' }, full: String, house: String, flat: String, landmark: String, lat: Number, lng: Number },
    addressHistory: [{ _id: false, full: String, area: String, from: Date, to: Date }],
    guardian: { name: String, relation: String, phone: String }, // emergency contact
    // profile as in H360 (lib/h360-patient.ts keeps it in step; staff can edit it here too)
    category: String, // H360 patient type: GENERAL, CORPORATE, STUDENT… (constants PATIENT_CATEGORIES)
    company: String, // corporate client
    payer: { type: { type: String }, name: String },
    religion: String,
    maritalStatus: String,
    nationality: String,
    nid: String,
    passport: String,
    occupation: String,
    permanentAddress: String,
    family: { father: String, mother: String, spouse: String, guardianName: String },
    flags: { vip: Boolean, nameMasking: Boolean, handleWithCare: Boolean, fallRisk: Boolean },
    // addressSeen: H360's address when staff last saved ours (lib/services/visit-address.ts) — the "H360 has a different
    // address" note stays away until H360's address changes again
    h360: { patientNo: String, syncedAt: Date, ageText: String, remarks: String, addressSeen: String },
    allergies: [String],
    conditions: [String],
    consent: { whatsapp: { type: Boolean, default: true }, email: { type: Boolean, default: true }, at: Date, by: { type: ObjectId, ref: 'User' } },
    email: String,
    // patient portal account (/my): phone is the login id; passwordVersion invalidates old sessions
    whatsapp: String,
    passwordHash: { type: String, select: false },
    passwordVersion: Number,
    googleSub: { type: String, index: { sparse: true } }, // "Continue with Google" accounts (may have no password)
    // h360LoginAt: signed in with UHID + registered mobile, as on the hospital patient portal (no password needed)
    account: { createdAt: Date, lastLoginAt: Date, h360LoginAt: Date },
    tags: [String],
    notes: String,
    balance: { type: Number, default: 0 },
    source: String,
    createdBy: { type: ObjectId, ref: 'User' },
    deletedAt: Date,
  },
  opts,
)
PatientSchema.index({ name: 'text', phone: 'text', uhid: 'text' })
// address learning: every saved address with a pin teaches "this house + road + area is here" (lib/services/address-learn.ts)
// (the "modified" flags are cleared before post-save runs, so pre-save notes whether the address changed)
PatientSchema.pre('save', function (this: any) {
  this.$locals.addressChanged = this.isNew || this.isModified('address')
})
PatientSchema.post('save', function (doc: any) {
  const a = doc?.address
  if (!a?.area || a.lat == null || a.lng == null || !doc.$locals?.addressChanged) return
  import('./services/address-learn').then((m) => m.learnPlace({ house: a.house, road: a.full, area: a.area, landmark: a.landmark, lat: a.lat, lng: a.lng })).catch(() => {})
})
export const Patient = model('Patient', PatientSchema, 'patients')

// ---------------------------------------------------------------- address learning
/** a place staff / patients pinned: house + road + area → the pin, how often, and its landmark */
const AddressPlaceSchema = new Schema<any>(
  { key: { type: String, unique: true }, house: String, road: String, area: { type: String, index: true }, landmark: String, lat: Number, lng: Number, n: { type: Number, default: 1 }, lastAt: Date },
  opts,
)
export const AddressPlace = model('AddressPlace', AddressPlaceSchema, 'address_places')
/** an area as people write it ("Dhanmondi 27", "Mirpur10") → the area name the form uses — learned from corrections */
const AddressAliasSchema = new Schema<any>({ alias: { type: String, unique: true }, area: String, n: { type: Number, default: 1 }, lastAt: Date, by: { type: ObjectId, ref: 'User' } }, opts)
export const AddressAlias = model('AddressAlias', AddressAliasSchema, 'address_aliases')

// ---------------------------------------------------------------- home care requests
const stamp = { _id: false, at: Date, lat: Number, lng: Number, accuracyM: Number, deviceAt: Date, offline: Boolean }

const RequestSchema = new Schema<any>(
  {
    requestNo: { type: String, required: true, unique: true },
    patientId: { type: ObjectId, ref: 'Patient', required: true, index: true },
    // whatsapp: the patient's own WhatsApp number when it differs from the phone (send with waOf in lib/format.ts)
    patientSnapshot: { name: String, phone: String, whatsapp: String, ageYears: Number, gender: String, uhid: String, area: String, address: String, photoUrl: String },
    requester: { type: { type: String, enum: ['SELF', 'RELATIVE', 'STAFF'], default: 'SELF' }, name: String, relation: String, phone: String, place: String }, // place: where the person asking is
    services: [{ _id: false, serviceTypeId: { type: ObjectId, ref: 'ServiceType' }, code: String, name: String }],
    tests: [String], // Test / procedure details (Google Form)
    // H360 catalog picks (lib/h360-items.ts); added* = added during the visit (lib/services/add-tests.ts)
    testItems: [{ _id: false, code: String, name: String, price: Number, dept: String, addedAt: Date, addedBy: { type: ObjectId, ref: 'User' }, addedByName: String }],
    // typed test names added during the visit (no H360 code)
    testsAdded: [{ _id: false, name: String, at: Date, by: { type: ObjectId, ref: 'User' }, byName: String }],
    priority: { type: String, enum: PRIORITIES, default: 'ROUTINE' },
    status: { type: String, enum: STATUSES, default: 'NEW', index: true },
    preferred: { date: String, slot: String, time: String },
    scheduledAt: Date,
    slot: String,
    expectedDurationMin: { type: Number, default: 45 },
    clinical: { complaint: String, notes: String, referringDoctor: String, allergies: [String] },
    assignment: {
      teamSize: { type: Number, default: 1 },
      primaryStaffId: { type: ObjectId, ref: 'User' },
      secondaryStaffIds: [{ type: ObjectId, ref: 'User' }],
      /** of the members (also in secondaryStaffIds): supporting staff added from the HIS, labelled "Supporting" */
      supportStaffIds: [{ type: ObjectId, ref: 'User' }],
      /** someone on the team is outside staff from the HIS (no app): coordinators do their visit steps */
      hasExternal: Boolean,
      assignedBy: { type: ObjectId, ref: 'User' },
      assignedAt: Date,
      acceptedAt: Date,
      respondBy: Date,
      /** the acceptance window passed without an answer: the coordinator decides (keep waiting / accept for them / reassign) */
      timedOutAt: Date,
      instructions: String,
      declines: [{ _id: false, staffId: { type: ObjectId, ref: 'User' }, reason: String, note: String, at: Date }],
    },
    timeline: {
      requestedAt: Date,
      verifiedAt: Date,
      confirmedAt: Date,
      assignedAt: Date,
      acceptedAt: Date,
      enRouteAt: Date,
      checkInAt: Date,
      checkOutAt: Date,
      completedAt: Date,
      closedAt: Date,
      rescheduledAt: Date,
      cancelledAt: Date,
    },
    deviceStamps: [{ _id: false, event: String, deviceAt: Date, offline: Boolean, by: { type: ObjectId, ref: 'User' } }],
    visit: {
      checkIn: stamp,
      checkOut: stamp,
      checklist: [
        {
          _id: false,
          key: String,
          label: String,
          mandatory: Boolean,
          adHoc: Boolean,
          done: { type: Boolean, default: false },
          doneAt: Date,
          doneBy: { type: ObjectId, ref: 'User' },
          note: String,
          untickReason: String,
        },
      ],
      /** after-return checklist, copied from the services (afterSet: built — older visits are built on first use) */
      /** the bag: what to take (from the services) and what was packed before the journey */
      kitSet: Boolean,
      kit: [
        {
          _id: false,
          itemId: { type: ObjectId, ref: 'Equipment' },
          name: String,
          type: { type: String }, // EQUIPMENT | CONSUMABLE — written this way: a bare `type: String` makes Mongoose read the whole item as a string
          unit: String,
          imageId: { type: ObjectId, ref: 'Attachment' },
          recommendedQty: Number,
          minQty: Number,
          usualUse: Number,
          packedQty: { type: Number, default: 0 },
          packedAt: Date,
          packedBy: { type: ObjectId, ref: 'User' },
        },
      ],
      afterSet: Boolean,
      // sample collection: each tube / container ticked as collected (lib/tubes.ts, PATCH /requests/:id/tubes)
      tubes: [{ _id: false, key: String, name: String, count: Number, done: Boolean, doneAt: Date, doneBy: { type: ObjectId, ref: 'User' }, doneByName: String }],
      afterChecklist: [
        {
          _id: false,
          key: String,
          label: String,
          mandatory: Boolean,
          withNote: Boolean,
          notePrompt: String,
          done: { type: Boolean, default: false },
          doneAt: Date,
          doneBy: { type: ObjectId, ref: 'User' },
          note: String,
          reopenReason: String,
        },
      ],
      vitals: {
        bpSys: Number,
        bpDia: Number,
        pulse: Number,
        tempC: Number,
        spo2: Number,
        rbs: Number,
        weightKg: Number,
        painScore: Number,
        recordedAt: Date,
        recordedBy: { type: ObjectId, ref: 'User' },
        abnormal: [String],
        flagged: Boolean,
      },
      medications: [{ drug: String, dose: String, route: String, time: String, by: { type: ObjectId, ref: 'User' }, at: Date }],
      // consumables used on the visit: catalog items (itemId, Settings → Equipment & consumables) or free text (item only)
      consumables: [{ _id: false, item: String, qty: Number, itemId: { type: ObjectId, ref: 'Equipment' }, unit: String, at: Date, by: { type: ObjectId, ref: 'User' } }],
      notes: { clinical: String, nursing: String, updatedAt: Date, updatedBy: { type: ObjectId, ref: 'User' } },
      photoIds: [{ type: ObjectId, ref: 'Attachment' }],
      confirmation: { type: { type: String, enum: ['PAD', 'OTP', 'VERBAL'] }, at: Date, relation: String, name: String, attachmentId: { type: ObjectId, ref: 'Attachment' } },
      durationMin: Number,
      lateMin: Number,
      overtimeMin: Number,
      remarks: String,
      reportAt: Date,
      updateSentAt: Date, // automatic visit update (WhatsApp) went out — sent once
    },
    transport: {
      needed: { type: Boolean, default: false },
      mode: { type: String, enum: TRANSPORT_MODES },
      status: { type: String, enum: ['REQUESTED', 'ASSIGNED', 'OWN', 'IN_TRIP', 'DONE'], default: undefined },
      vehicleId: { type: ObjectId, ref: 'Vehicle' },
      driverId: { type: ObjectId, ref: 'User' },
      pickupAt: Date,
      returnAt: Date,
      // the admin set the pick-up / return time (no automatic times): the requisition waits for this
      timesSetBy: { type: ObjectId, ref: 'User' },
      timesSetAt: Date,
      assignedBy: { type: ObjectId, ref: 'User' },
      assignedAt: Date,
      requestedBy: { type: ObjectId, ref: 'User' }, // who asked for the Unico car (requisition "Requester")
      // sent by hand before the team is assigned: Section A names the sender as they chose (e.g. Home Care Coordinator)
      requestedAs: { name: String, designation: String },
      requisitionSentAt: Date, // Vehicle Requisition Form sent to the on-call security supervisor
      requisitionId: { type: ObjectId, ref: 'Attachment' },
      gatePassId: { type: ObjectId, ref: 'Attachment' },
      legs: [{ _id: false, key: String, label: String, at: Date, plannedAt: Date }],
    },
    pettyCash: [
      {
        amount: Number,
        purpose: String,
        note: String,
        requestedBy: { type: ObjectId, ref: 'User' },
        requestedAt: Date,
        status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
        decidedBy: { type: ObjectId, ref: 'User' },
        decidedAt: Date,
        // given by a coordinator when no hospital car is free (lib/services/pettycash.ts): own transport + voucher
        mode: String,
        voucherNo: String,
        voucherId: { type: ObjectId, ref: 'Attachment' },
      },
    ],
    billing: {
      estimatedFee: Number,
      billAmount: Number, // Total amount of the patient's bill (staff at check-out)
      status: { type: String, enum: ['PAID', 'PARTIAL', 'DUE', 'WAIVED'] },
      /** set when a coordinator fixes the status by hand (e.g. WAIVED) — not recalculated from the invoices */
      statusOverride: { type: String, enum: ['PAID', 'PARTIAL', 'DUE', 'WAIVED'] },
      method: { type: String, enum: PAYMENT_METHODS },
      // Invoice tab: hospital bills for this visit — uploaded in the admin panel or fetched from H360
      invoices: [
        {
          invoiceNo: String,
          date: Date,
          total: Number,
          discount: Number,
          payable: Number,
          paid: Number,
          due: Number,
          attachmentId: { type: ObjectId, ref: 'Attachment' },
          source: { type: String, enum: ['UPLOAD', 'H360'], default: 'UPLOAD' },
          note: String,
          trxId: String,
          /** bill lines read from the bill (H360 PDF text or a photo) */
          /** code / dept: the H360 catalog item found by the line's name; kind 'service' = the home care charge of one
           *  of the visit's services, 'test' = everything else (lib/services/bill-sync.ts) */
          items: [{ _id: false, name: String, rate: Number, qty: Number, discount: Number, amount: Number, code: String, dept: String, kind: String }],
          /** the bill file was saved before its invoice no / amounts were filled in */
          needsDetails: Boolean,
          /** last time paid / due were refreshed from H360 */
          h360SyncedAt: Date,
          /** the counter re-billed: replaced by another H360 bill (kept for history, left out of totals) */
          replacedBy: String,
          replacedAt: Date,
          replacedByUser: { type: ObjectId, ref: 'User' },
          /** paid at the counter, marked by hand (receipt / MR no) — a later H360 refresh never lowers it */
          manualPayment: { amount: Number, receiptNo: String, note: String, by: { type: ObjectId, ref: 'User' }, at: Date },
          /** still due in H360, but this patient has a paid bill billed close to it — most likely the re-bill */
          h360Hint: { invoiceNo: String, at: Date, total: Number, payable: Number, paid: Number, due: Number, minutes: Number },
          addedBy: { type: ObjectId, ref: 'User' },
          addedAt: Date,
          updatedAt: Date,
        },
      ],
      /** the visit's tests were replaced by the bill's lines (lib/services/bill-sync.ts); `before` = the list to undo to */
      match: {
        at: Date,
        by: { type: ObjectId, ref: 'User' },
        auto: Boolean,
        invoiceNos: [String],
        before: { testItems: [{ _id: false, code: String, name: String, price: Number, dept: String }], tests: [String], other: [String] },
      },
      /** "Undo" was pressed: the automatic match leaves this visit alone until someone presses the button */
      matchOff: Boolean,
      paidAmount: Number,
      dueAmount: Number,
      collectedBy: { type: ObjectId, ref: 'User' },
      collectedAt: Date,
      invoiceNo: String,
      invoiceAmount: Number,
      invoicePrinted: Boolean,
      reconciledBy: { type: ObjectId, ref: 'User' },
      reconciledAt: Date,
    },
    cancellation: { reason: String, by: { type: ObjectId, ref: 'User' }, at: Date },
    reschedules: [{ _id: false, from: Date, to: Date, slot: String, reason: String, by: { type: ObjectId, ref: 'User' }, at: Date }],
    // "Notify on WhatsApp" decisions (lib/services/notify.ts): who was ticked and who was offered but left out
    notifyLog: [
      {
        _id: false,
        event: String,
        at: Date,
        by: { type: ObjectId, ref: 'User' },
        sent: [String],
        left: [{ _id: false, key: String, name: String, role: String, kind: String, group: String, note: String }],
      },
    ],
    // patient feedback (lib/feedback.ts): token = the visit's own public link /feedback/:token (shows the patient's name)
    feedback: {
      rating: Number,
      comment: String,
      tags: [String],
      at: Date,
      token: String,
      // Reviews page: the office's follow-up (missing = NEW) and "show on the booking page" (first name only)
      followUp: { status: { type: String, enum: ['NEW', 'CONTACTED', 'RESOLVED'] }, note: String, byId: { type: ObjectId, ref: 'User' }, byName: String, at: Date },
      public: Boolean,
      publicAt: Date,
      publicById: { type: ObjectId, ref: 'User' },
      publicName: String,
    },
    // visit automation (lib/services/reminders.ts): reminders to each person before the visit. Only the choices are
    // kept; who is on the visit is worked out fresh. A person's unset fields follow the template / built-in plan.
    automation: {
      on: Boolean,
      onAt: Date,
      onBy: { type: ObjectId, ref: 'User' },
      offAt: Date,
      autoChecked: Boolean, // auto-start looked at this visit (or a person decided): never started by itself again
      templateId: { type: ObjectId, ref: 'AutomationTemplate' },
      templateName: String,
      directOk: Boolean, // the template was applied by someone who may approve WhatsApp: its "send directly" counts
      people: [
        {
          _id: false,
          key: String, // PATIENT · STAFF:<id> · DRIVER:<id> · CARSUP:<id> · SEC:<number> · COORD:<id> · CUSTOM:<number>
          on: Boolean,
          direct: Boolean,
          app: Boolean,
          wa: Boolean,
          text: String,
          times: { type: [Number], default: undefined },
          sent: [{ _id: false, t: Number, forAt: Date, at: Date, state: String, note: String, logId: { type: ObjectId, ref: 'MessageLog' } }],
        },
      ],
      extra: [{ _id: false, key: String, name: String, phone: String, role: String }],
    },
    carePlanId: { type: ObjectId, ref: 'CarePlan' },
    scheduleSlot: String, // YYYY-MM-DDTHH:mm: which planned visit of the schedule this is (kept when it is rescheduled)
    scheduleReleased: Boolean, // cancelled by pausing / changing the schedule: that planned visit may be made again
    // the visit report as edited in the report editor (lib/report-blocks.ts) — none = the automatic layout
    // the visit checklist filled on screen (lib/checklist-forms.ts answers; lib/services/checklist-answers.ts):
    // answers by "form.section.item", labels = a copy of each answered item so answers survive form edits
    checklistAnswers: { answers: Mixed, labels: Mixed, savedBy: { type: ObjectId, ref: 'User' }, savedByName: String, savedAt: Date, filledBy: [{ _id: false, userId: { type: ObjectId, ref: 'User' }, name: String, at: Date }], version: Number },
    report: { blocks: Mixed, status: { type: String, enum: ['DRAFT', 'FINAL'] }, templateId: String, savedBy: { type: ObjectId, ref: 'User' }, savedAt: Date, finalBy: { type: ObjectId, ref: 'User' }, finalAt: Date, version: Number },
    // household visit: 2–4 patients at one address, one trip (same time, team and car); the lead carries the car requisition
    household: { _id: false, key: String, lead: Boolean },
    source: { type: String, enum: REQUEST_SOURCES, default: 'PHONE' },
    // entered after the visit (lib/services/past-visit.ts): a visit done outside the system, recorded later by an admin
    entry: { _id: false, kind: { type: String, enum: ['PAST'] }, reason: String, by: { type: ObjectId, ref: 'User' }, byName: String, at: Date },
    // public booking form: how the address/location was given (GPS, map search, hand-placed pin or typed)
    intake: { _id: false, locationSource: { type: String, enum: ['gps', 'search', 'pin', 'typed'] }, accuracyM: Number, autoFields: [String] },
    remarks: String,
    // live location while the team travels: phase OUT (start journey → check-in) and RETURN (check-out → hospital)
    tracking: {
      _id: false,
      active: Boolean,
      phase: { type: String, enum: ['OUT', 'RETURN'] },
      userId: { type: ObjectId, ref: 'User' },
      lat: Number,
      lng: Number,
      accuracyM: Number,
      heading: Number,
      speed: Number, // m/s from the device
      at: Date,
      startedAt: Date,
      shareToken: { type: String, select: false }, // public tracking link /t/:token (patient)
      lostNotifiedAt: Date,
      /** the phone's app left the screen (locked / another app): location pauses until it is back */
      pausedAt: Date,
      /** last ping too rough to place (> 500 m): the phone is alive, the pin isn't moved */
      roughAt: Date,
      /** cached road route + drive time to the destination (lib/services/routes.ts) */
      route: Mixed,
    },
    // the way back after check-out (Settings → General → hospital location)
    returnTrip: { _id: false, startedAt: Date, reachedAt: Date, reachedBy: { type: String, enum: ['geofence', 'button', 'next_visit', 'timeout', 'manual'] }, recordedBy: { type: ObjectId, ref: 'User' }, distanceKm: Number, durationMin: Number },
    // own rides (Uber / Pathao / CNG / rickshaw…) with screenshots — sent to security with the requisition form and
    // added to the payer's conveyance claim (lib/services/rides.ts); can be added any time after the visit
    rides: [
      {
        userId: { type: ObjectId, ref: 'User' }, // who paid
        leg: { type: String, enum: ['OUT', 'BACK', 'BOTH', 'OTHER'], default: 'OUT' }, // BOTH: one fare for the round trip
        mode: String,
        amount: Number,
        at: Date,
        attachmentIds: [{ type: ObjectId, ref: 'Attachment' }],
        note: String,
        claimId: { type: ObjectId, ref: 'ExpenseClaim' },
        claimLineId: { type: ObjectId },
        requisitionId: { type: ObjectId, ref: 'Attachment' },
        sentAt: Date,
        addedBy: { type: ObjectId, ref: 'User' },
        addedAt: Date,
      },
    ],
    createdBy: { type: ObjectId, ref: 'User' },
    version: { type: Number, default: 0 },
    deletedAt: Date,
    deletedBy: { type: ObjectId, ref: 'User' },
    deleteReason: String,
  },
  opts,
)
// Deleted requests (soft delete: deletedAt) are hidden from every read — board, reports, live map, jobs — unless the
// query names deletedAt itself (e.g. an audit lookup with { deletedAt: { $ne: null } }).
function hideDeleted(this: any) {
  if (!('deletedAt' in (this.getFilter?.() ?? {}))) this.where({ deletedAt: null })
}
RequestSchema.pre(['find', 'findOne', 'countDocuments', 'distinct', 'findOneAndUpdate'], hideDeleted)
RequestSchema.pre('aggregate', function (this: any) {
  const first = this.pipeline()[0]
  if (!(first?.$match && 'deletedAt' in first.$match)) this.pipeline().unshift({ $match: { deletedAt: null } })
})
RequestSchema.index({ status: 1, scheduledAt: 1 })
RequestSchema.index({ 'tracking.active': 1, 'tracking.userId': 1 }, { partialFilterExpression: { 'tracking.active': true } })
RequestSchema.index({ 'tracking.shareToken': 1 }, { sparse: true })
RequestSchema.index({ 'feedback.token': 1 }, { sparse: true })
RequestSchema.index({ 'feedback.at': -1 }, { sparse: true })
RequestSchema.index({ 'feedback.public': 1, 'feedback.at': -1 }, { sparse: true })
RequestSchema.index({ 'automation.on': 1, scheduledAt: 1 }, { sparse: true })
RequestSchema.index({ 'assignment.primaryStaffId': 1, status: 1, scheduledAt: 1 })
RequestSchema.index({ 'assignment.secondaryStaffIds': 1, scheduledAt: 1 })
RequestSchema.index({ patientId: 1, createdAt: -1 })
RequestSchema.index({ 'household.key': 1 }, { sparse: true })
RequestSchema.index({ priority: 1, status: 1 })
RequestSchema.index({ 'transport.driverId': 1, scheduledAt: 1 })
// dashboard / board / reports date filters and the board sort (were collection scans)
RequestSchema.index({ deletedAt: 1, 'timeline.requestedAt': -1 })
RequestSchema.index({ 'timeline.completedAt': -1 })
RequestSchema.index({ 'timeline.checkInAt': -1 })
RequestSchema.index({ 'timeline.closedAt': -1 })
RequestSchema.index({ 'timeline.cancelledAt': -1 })
RequestSchema.index({ scheduledAt: 1, createdAt: -1 })
RequestSchema.index({ carePlanId: 1, scheduledAt: 1 }, { partialFilterExpression: { carePlanId: { $exists: true } } }) // schedules: their visits
export const HomecareRequest = model('HomecareRequest', RequestSchema, 'homecare_requests')

const AssignmentLogSchema = new Schema<any>(
  {
    requestId: { type: ObjectId, ref: 'HomecareRequest', index: true },
    fromStaffId: { type: ObjectId, ref: 'User' },
    toStaffId: { type: ObjectId, ref: 'User' },
    action: { type: String, enum: ['ASSIGN', 'REASSIGN', 'ACCEPT', 'ACCEPT_BY_OVERRIDE', 'DECLINE', 'TIMEOUT', 'HANDOVER', 'PAST_ENTRY'] },
    reason: String,
    by: { type: ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
  },
  { timestamps: false },
)
export const AssignmentLog = model('AssignmentLog', AssignmentLogSchema, 'assignment_logs')

// ---------------------------------------------------------------- files
const AttachmentSchema = new Schema<any>(
  {
    ownerType: { type: String, enum: ['REQUEST', 'PATIENT', 'USER', 'CHAT'] },
    ownerId: { type: ObjectId, index: true },
    requestId: { type: ObjectId, ref: 'HomecareRequest', index: true },
    kind: { type: String, enum: ['PRESCRIPTION', 'REPORT', 'WOUND_PHOTO', 'DRESSING_PHOTO', 'SAMPLE_LABEL', 'SIGNATURE', 'VISIT_REPORT', 'PHOTO', 'INVOICE', 'REQUISITION', 'GATE_PASS', 'CLAIM', 'RECEIPT', 'AVATAR', 'VOUCHER', 'EQUIPMENT', 'WHATSAPP', 'OTHER'] },
    filename: String,
    mime: String,
    size: Number,
    storage: { type: String, enum: ['mongo', 'blob'], default: 'mongo' },
    blobUrl: { type: String, select: false }, // private Vercel Blob URL (never sent to clients)
    data: { type: Buffer, select: false }, // inline fallback when Blob is not configured
    caption: String,
    uploadedBy: { type: ObjectId, ref: 'User' },
    // public booking form: uploaded before the request exists; the token links it on submit, the sweep deletes leftovers
    pending: { _id: false, token: { type: String, select: false }, ip: String, at: Date },
    at: { type: Date, default: Date.now },
    deletedAt: Date,
  },
  { timestamps: false },
)
export const Attachment = model('Attachment', AttachmentSchema, 'attachments')

// ---------------------------------------------------------------- notifications & messages
const NotificationSchema = new Schema<any>(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    type: String, // REQUEST_CREATED · ASSIGNED · ACCEPTED · DECLINED · ESCALATION · ABNORMAL_VITALS · COMPLETED · OVERDUE · RESCHEDULED · CANCELLED · CHAT · APPROVAL · TRANSPORT · SYSTEM
    title: String,
    body: String,
    priority: { type: String, enum: ['normal', 'high'], default: 'normal' },
    data: { requestId: { type: ObjectId, ref: 'HomecareRequest' }, url: String },
    channels: [String],
    readAt: Date,
  },
  opts,
)
NotificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 })
export const Notification = model('Notification', NotificationSchema, 'notifications')

/** An announcement on everyone's home screen (or some roles' / people's), until it ends; also sent as a notification. */
const AnnouncementSchema = new Schema<any>(
  {
    title: { type: String, required: true },
    body: String,
    /** INFO · SUCCESS · WARNING · URGENT — the card's colour and how loud the notification is */
    style: { type: String, enum: ['INFO', 'SUCCESS', 'WARNING', 'URGENT'], default: 'INFO' },
    /** the card's look in the app: BANNER (wide strip), CARD (with picture), TICKER (one moving line) */
    view: { type: String, enum: ['BANNER', 'CARD', 'TICKER'], default: 'CARD' },
    emoji: String,
    imageAttachmentId: { type: ObjectId, ref: 'Attachment' },
    link: String,
    /** empty = everyone */
    roles: [String],
    userIds: [{ type: ObjectId, ref: 'User' }],
    pinned: { type: Boolean, default: false },
    startAt: Date,
    endAt: Date,
    active: { type: Boolean, default: true },
    createdBy: { type: ObjectId, ref: 'User' },
    createdByName: String,
    seenBy: [{ type: ObjectId, ref: 'User' }],
    deletedAt: Date,
  },
  opts,
)
AnnouncementSchema.index({ active: 1, endAt: 1, createdAt: -1 })
export const Announcement = model('Announcement', AnnouncementSchema, 'announcements')

const MessageLogSchema = new Schema<any>(
  {
    channel: { type: String, enum: ['EMAIL', 'WHATSAPP', 'PUSH', 'SMS'], required: true },
    provider: String, // gmail_smtp · wa_deeplink · wa_cloud · inapp
    to: String,
    toName: String,
    subject: String,
    templateKey: String,
        renderedText: String,
    renderedHtml: String,
    requestId: { type: ObjectId, ref: 'HomecareRequest' },
    patientId: { type: ObjectId, ref: 'Patient' },
    initiatedBy: { type: ObjectId, ref: 'User' },
    // PENDING = waiting in the Outbox for an admin to approve (Settings → WhatsApp → "Send only after approval")
    status: { type: String, enum: ['PENDING', 'PREPARED', 'QUEUED', 'SENT', 'SENT_CONFIRMED', 'DELIVERED', 'OPENED', 'FAILED', 'SKIPPED', 'RECEIVED'], default: 'QUEUED' },
    // WhatsApp inbox (lib/wa/inbound.ts): IN = a message someone sent us; missing = OUT (everything we send)
    direction: { type: String, enum: ['IN', 'OUT'] },
    origin: { type: String, enum: ['APP', 'PHONE'] }, // PHONE = typed on the linked phone itself
    kind: String, // text · image · document · voice · video · sticker · location · contact · other
    mime: String,
    isGroup: Boolean,
    from: String, // group: who wrote it (chat key)
    fromName: String, // their WhatsApp name
    seenAt: Date, // an admin opened it in our inbox (no read receipt is sent to them)
    reactions: [{ _id: false, by: String, emoji: String, at: Date }],
    deletedAt: Date, // "This message was deleted"
    events: [{ _id: false, status: String, at: Date, note: String }],
    batch: String, // the click it came from (lib/wa/context.ts) — the review window shows one action's messages
    approvedBy: { type: ObjectId, ref: 'User' },
    approvedAt: Date,
    editedBy: { type: ObjectId, ref: 'User' },
    originalText: String, // the generated text, kept when an admin edits it before sending
    providerId: String,
    // WhatsApp file message: the Attachment sent as a document / image, renderedText is its caption
    attachmentId: { type: ObjectId, ref: 'Attachment' },
    // WhatsApp sending safety (lib/wa/guard.ts): higher goes first; sentAt drives the rate limits
    priority: { type: Number, default: 0 },
    force: Boolean, // "Send now" by an admin: first in line, past quiet hours / per-person / hourly limits (not the ban pause)
    sentAt: Date,
    deliveredAt: Date, // WhatsApp ✓✓ (lib/wa/receipts.ts)
    readAt: Date, // WhatsApp blue ✓✓
    fileName: String,
    error: String,
    attempts: { type: Number, default: 0 },
    at: { type: Date, default: Date.now },
  },
  { timestamps: false },
)
MessageLogSchema.index({ requestId: 1, at: -1 })
MessageLogSchema.index({ requestId: 1, channel: 1, templateKey: 1, at: -1 }) // request page: confirmation / bills / requisition lookups
MessageLogSchema.index({ channel: 1, at: -1 })
MessageLogSchema.index({ status: 1, at: 1 })
MessageLogSchema.index({ batch: 1 }, { partialFilterExpression: { batch: { $exists: true } } })
MessageLogSchema.index({ channel: 1, to: 1, at: -1 }) // WhatsApp inbox: one chat per number (lib/wa/history.ts)
MessageLogSchema.index({ providerId: 1 }, { partialFilterExpression: { providerId: { $exists: true } } }) // receipts, reactions, dedupe
MessageLogSchema.index({ channel: 1, provider: 1, sentAt: -1, to: 1 }, { partialFilterExpression: { sentAt: { $exists: true } } }) // WhatsApp rate limits
export const MessageLog = model('MessageLog', MessageLogSchema, 'message_logs')

const TemplateSchema = new Schema<any>(
  {
    key: { type: String, required: true, unique: true },
    name: String,
    channel: [String],
    audience: String,
    subject: String,
    body: String,
    isActive: { type: Boolean, default: true },
    version: { type: Number, default: 1 },
    history: [{ _id: false, version: Number, subject: String, body: String, by: { type: ObjectId, ref: 'User' }, at: Date }],
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  opts,
)
export const Template = model('Template', TemplateSchema, 'templates')

// Automation templates (lib/services/reminders.ts): a named reminder setup per role (who, when, how, the message),
// applied to any visit; `services` + autoStart = new visits of those services start reminders by themselves.
const roleSetup = { _id: false, on: Boolean, times: [Number], app: Boolean, wa: Boolean, direct: Boolean, text: String }
const AutomationTemplateSchema = new Schema<any>(
  {
    name: { type: String, required: true },
    note: String,
    isDefault: { type: Boolean, default: false },
    services: [String], // ServiceType.code
    autoStart: { type: Boolean, default: false },
    roles: { PATIENT: roleSetup, STAFF: roleSetup, DRIVER: roleSetup, CAR_SUPERVISOR: roleSetup, SECURITY: roleSetup, COORDINATOR: roleSetup },
    createdBy: { type: ObjectId, ref: 'User' },
    updatedBy: { type: ObjectId, ref: 'User' },
    updatedByName: String,
    deletedAt: Date,
  },
  opts,
)
export const AutomationTemplate = model('AutomationTemplate', AutomationTemplateSchema, 'automation_templates')

// ---------------------------------------------------------------- audit (append-only)
const AuditLogSchema = new Schema<any>(
  {
    actorId: { type: ObjectId, ref: 'User' },
    actorName: String,
    actorRole: String,
    action: { type: String, required: true },
    entity: String,
    entityId: String,
    entityLabel: String,
    before: Mixed,
    after: Mixed,
    ip: String,
    userAgent: String,
    client: String,
    serverAt: { type: Date, default: Date.now },
  },
  { timestamps: false },
)
AuditLogSchema.index({ entity: 1, entityId: 1, serverAt: -1 })
AuditLogSchema.index({ actorId: 1, serverAt: -1 })
AuditLogSchema.index({ serverAt: -1 })
export const AuditLog = model('AuditLog', AuditLogSchema, 'audit_logs')

// ---------------------------------------------------------------- settings & counters
const SettingSchema = new Schema<any>({ key: { type: String, unique: true }, value: Mixed, updatedBy: { type: ObjectId, ref: 'User' } }, opts)
export const Setting = model('Setting', SettingSchema, 'settings')

const CounterSchema = new Schema<any>({ key: { type: String, unique: true }, seq: { type: Number, default: 0 } })
export const Counter = model('Counter', CounterSchema, 'counters')

// ---------------------------------------------------------------- fleet
const VehicleSchema = new Schema<any>(
  {
    name: String, // "Car 1"
    plate: { type: String, required: true },
    model: String,
    seats: Number,
    status: { type: String, enum: VEHICLE_STATUSES, default: 'FREE' },
    statusNote: String,
    driverId: { type: ObjectId, ref: 'User' },
    supervisorId: { type: ObjectId, ref: 'User' },
    odometerKm: Number,
    fuelPct: Number,
    nextServiceKm: Number,
    serviceNote: String,
    isActive: { type: Boolean, default: true },
  },
  opts,
)
export const Vehicle = model('Vehicle', VehicleSchema, 'vehicles')

// ---------------------------------------------------------------- collaboration
const NoteSchema = new Schema<any>(
  {
    authorId: { type: ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTE_TYPES, default: 'GENERAL' },
    text: { type: String, required: true },
    patientId: { type: ObjectId, ref: 'Patient' },
    requestId: { type: ObjectId, ref: 'HomecareRequest' },
    tags: [String],
    visibility: { type: String, enum: NOTE_VISIBILITY, default: 'TEAM' },
    deletedAt: Date,
  },
  opts,
)
NoteSchema.index({ createdAt: -1 })
export const Note = model('Note', NoteSchema, 'notes')

const ChatMessageSchema = new Schema<any>(
  {
    requestId: { type: ObjectId, ref: 'HomecareRequest', required: true, index: true },
    senderId: { type: ObjectId, ref: 'User' },
    kind: { type: String, enum: ['TEXT', 'SYSTEM', 'PHOTO'], default: 'TEXT' },
    text: String,
    attachmentId: { type: ObjectId, ref: 'Attachment' },
    readBy: [{ type: ObjectId, ref: 'User' }],
  },
  opts,
)
export const ChatMessage = model('ChatMessage', ChatMessageSchema, 'chat_messages')

const CarePlanSchema = new Schema<any>(
  {
    patientId: { type: ObjectId, ref: 'Patient', required: true },
    title: String,
    groupText: String, // the group message of every visit of this schedule (placeholders); empty = the standard template
    serviceTypeId: { type: ObjectId, ref: 'ServiceType' },
    daysOfWeek: [Number], // 0 = Sun
    slot: String,
    time: String, // "15:00"
    startDate: Date,
    weeks: Number,
    orderedBy: String,
    status: { type: String, enum: ['ACTIVE', 'PAUSED', 'ENDED'], default: 'ACTIVE' },
    requestIds: [{ type: ObjectId, ref: 'HomecareRequest' }],
    createdBy: { type: ObjectId, ref: 'User' },
    // ---- repeating schedule (lib/services/schedules.ts; plans with `pattern` roll forward automatically) ----
    services: [{ _id: false, serviceTypeId: { type: ObjectId, ref: 'ServiceType' }, code: String, name: String }],
    tests: [String],
    testItems: [{ _id: false, code: String, name: String, price: Number, dept: String }],
    // times (2 or more) = several visits on each of those days; everyHours = they came from "every N hours"
    pattern: { kind: { type: String, enum: ['DAILY', 'WEEKDAYS', 'EVERY_N'] }, daysOfWeek: [Number], everyDays: Number, times: { type: [String], default: undefined }, everyHours: Number },
    end: { kind: { type: String, enum: ['COUNT', 'UNTIL', 'ONGOING'] }, count: Number, until: String },
    durationMin: Number,
    instructions: String,
    complaint: String,
    fee: Number,
    priority: String,
    /** the team every generated visit is assigned to (set from the Assign drawer: "every visit in this schedule") */
    team: { primaryStaffId: { type: ObjectId, ref: 'User' }, secondaryStaffIds: [{ type: ObjectId, ref: 'User' }], supportStaffIds: [{ type: ObjectId, ref: 'User' }] },
    car: { needed: Boolean, pickupTime: String, returnTime: String, forTime: String }, // forTime: the visit time these car times belong to (others shift with their own)
    /** several visits a day: the team of one visit time ("every 2:00 AM visit"), before the schedule's own team */
    teams: [
      {
        _id: false,
        time: String,
        primaryStaffId: { type: ObjectId, ref: 'User' },
        secondaryStaffIds: [{ type: ObjectId, ref: 'User' }],
        supportStaffIds: [{ type: ObjectId, ref: 'User' }],
        instructions: String,
        pickupTime: String,
        returnTime: String,
      },
    ],
    ruleFrom: String, // YYYY-MM-DDTHH:mm: the rule counts from here (the first visit; moved to "now" when the rule is changed)
    countBase: Number, // visits made under an earlier rule (a counted schedule's progress after a change)
    generatedUntil: String, // YYYY-MM-DD: visits exist up to here
    skipDates: [String],
    householdKey: String,
    rollingAt: Date, // one generator run per schedule at a time
    // deleted from the Schedules page (soft: kept for history, hidden everywhere)
    deletedAt: { type: Date, default: null },
    deletedBy: { type: ObjectId, ref: 'User' },
  },
  opts,
)
CarePlanSchema.index({ status: 1 })
CarePlanSchema.index({ patientId: 1, createdAt: -1 })
export const CarePlan = model('CarePlan', CarePlanSchema, 'care_plans')

const PrescriptionSchema = new Schema<any>(
  {
    requestId: { type: ObjectId, ref: 'HomecareRequest', index: true },
    patientId: { type: ObjectId, ref: 'Patient' },
    doctorId: { type: ObjectId, ref: 'User' },
    dx: String,
    items: [{ _id: false, drug: String, dose: String, duration: String, note: String }],
    advice: String,
    status: { type: String, enum: ['DRAFT', 'SIGNED'], default: 'DRAFT' },
    signedAt: Date,
    sentAt: Date,
  },
  opts,
)
export const Prescription = model('Prescription', PrescriptionSchema, 'prescriptions')

const LabResultSchema = new Schema<any>(
  {
    requestId: { type: ObjectId, ref: 'HomecareRequest', index: true },
    patientId: { type: ObjectId, ref: 'Patient', index: true },
    test: String,
    value: String,
    unit: String,
    refRange: String,
    flag: { type: String, enum: ['NORMAL', 'HIGH', 'LOW', 'ABNORMAL'] },
    summary: String,
    status: { type: String, enum: ['PENDING', 'RESULTED'], default: 'PENDING' },
    eta: Date,
    resultedAt: Date,
    by: { type: ObjectId, ref: 'User' },
  },
  opts,
)
export const LabResult = model('LabResult', LabResultSchema, 'lab_results')

const ApprovalSchema = new Schema<any>(
  {
    type: { type: String, enum: APPROVAL_TYPES, required: true },
    requestId: { type: ObjectId, ref: 'HomecareRequest' },
    userId: { type: ObjectId, ref: 'User' },
    payload: Mixed,
    reason: String,
    note: String,
    requestedBy: { type: ObjectId, ref: 'User' },
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
    decidedBy: { type: ObjectId, ref: 'User' },
    decidedAt: Date,
    decisionNote: String,
  },
  opts,
)
export const Approval = model('Approval', ApprovalSchema, 'approvals')

/** Custom roles (A2): a copy of a fixed role with a different permission set. Users keep their base role. */
const CustomRoleSchema = new Schema<any>(
  { code: { type: String, unique: true }, name: String, baseRole: { type: String, enum: ROLES }, permissions: [String], description: String, createdBy: { type: ObjectId, ref: 'User' } },
  opts,
)
export const CustomRole = model('CustomRole', CustomRoleSchema, 'custom_roles')

// Separate from ordinary settings: only ciphertext is persisted here.
const IntegrationSecretSchema = new Schema<any>({
  _id: String, encrypted: { type: String, required: true, select: false }, updatedBy: { type: ObjectId, ref: 'User' },
}, opts)
export const IntegrationSecret = model('IntegrationSecret', IntegrationSecretSchema, 'integration_secrets')

// ---------------------------------------------------------------- expense claims (Bill Submission / Conveyance / Food)
// One open DRAFT per staff member collects lines any time (e.g. after getting back); Submit makes the hospital's
// Bill Submission workbook + PDF and sends them to the on-call security supervisor.
const ClaimLineSchema = new Schema<any>({
  kind: { type: String, enum: ['CONVEYANCE', 'FOOD', 'OTHER'], required: true },
  requestId: { type: ObjectId, ref: 'HomecareRequest' },
  leg: { type: String, enum: ['OUT', 'BACK', 'BOTH'] }, // conveyance suggested from a visit; BOTH = an own round-trip ride
  at: Date,
  uhid: String,
  patientName: String,
  invoiceNo: String,
  from: String,
  to: String,
  mode: String, // Rickshaw · Uber · Pathao · CNG · Bus · Other (conveyance) / food type (food) / expense head (other)
  amount: { type: Number, required: true },
  receiptIds: [{ type: ObjectId, ref: 'Attachment' }],
  note: String,
})
const ExpenseClaimSchema = new Schema<any>(
  {
    claimNo: { type: String, required: true, unique: true }, // CL-11432-2611-01
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    status: { type: String, enum: ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAID'], default: 'DRAFT' },
    lines: [ClaimLineSchema],
    total: { type: Number, default: 0 },
    submittedAt: Date,
    decidedBy: { type: ObjectId, ref: 'User' },
    decidedAt: Date,
    decisionNote: String,
    paidAt: Date,
    paidBy: { type: ObjectId, ref: 'User' },
    xlsxId: { type: ObjectId, ref: 'Attachment' },
    pdfId: { type: ObjectId, ref: 'Attachment' },
    sentAt: Date,
  },
  opts,
)
ExpenseClaimSchema.index({ status: 1, submittedAt: -1 })
export const ExpenseClaim = model('ExpenseClaim', ExpenseClaimSchema, 'expense_claims')

// ---------------------------------------------------------------- WhatsApp numbers seen by the sender (lib/wa/guard.ts)
// exists: the number is on WhatsApp (checked before the first message, cached 30 days); optOut: replied STOP.
const WaContactSchema = new Schema<any>({ _id: String, exists: Boolean, checkedAt: Date, optOut: Boolean, optOutAt: Date }, { versionKey: false })
export const WaContact = model('WaContact', WaContactSchema, 'wa_contacts')

// ---------------------------------------------------------------- short links (/s/<code>, lib/links.ts)
// _id is the public code; target is an app-relative path. Expired links are removed by the TTL index.
const ShortLinkSchema = new Schema<any>(
  {
    _id: String,
    target: { type: String, required: true },
    kind: { type: String, default: 'OTHER' },
    requestId: { type: ObjectId, ref: 'HomecareRequest' },
    clicks: { type: Number, default: 0 },
    lastAt: Date,
    expiresAt: Date,
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
)
ShortLinkSchema.index({ target: 1 })
ShortLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, partialFilterExpression: { expiresAt: { $exists: true } } })
export const ShortLink = model('ShortLink', ShortLinkSchema, 'short_links')

/** Hospital employees from the HIS (read-only copy of its Employee Search, refreshed daily) — lets the Assign
 *  screens search by designation too, which the HIS search itself does not do (lib/h360-staff.ts). */
const HisEmployeeSchema = new Schema<any>(
  {
    _id: String, // HIS employee ID (person_code)
    name: String,
    designation: String,
    department: String,
    gender: String,
    phone: String,
    phoneDigits: String, // last 10 digits, for phone search
    syncedAt: Date,
  },
  { timestamps: false },
)
HisEmployeeSchema.index({ name: 1 })
export const HisEmployee = model('HisEmployee', HisEmployeeSchema, 'his_employees')

// ---------------------------------------------------------------- live location pings (tracking trail)
const LocationPingSchema = new Schema<any>(
  {
    requestId: { type: ObjectId, ref: 'HomecareRequest', required: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    phase: { type: String, enum: ['OUT', 'RETURN'] },
    lat: Number,
    lng: Number,
    accuracyM: Number,
    heading: Number,
    speed: Number,
    at: { type: Date, default: Date.now },
  },
  { versionKey: false },
)
LocationPingSchema.index({ requestId: 1, at: 1 })
LocationPingSchema.index({ at: 1 }, { expireAfterSeconds: 30 * 86400 }) // trails are kept 30 days
export const LocationPing = model('LocationPing', LocationPingSchema, 'location_pings')

// map / geocoding provider call ledger (lib/maps-usage.ts): one row per day × provider × kind
const ApiUsageSchema = new Schema<any>({ day: { type: String, required: true }, provider: { type: String, required: true }, kind: { type: String, required: true }, n: { type: Number, default: 0 } }, opts)
ApiUsageSchema.index({ day: 1, provider: 1, kind: 1 }, { unique: true })
export const ApiUsage = model('ApiUsage', ApiUsageSchema, 'api_usage')

// AI writing help (lib/ai): one row per AI button press — who, which tool, tokens and cost; never the text itself
const AiCallSchema = new Schema<any>(
  {
    at: { type: Date, default: Date.now, index: true },
    userId: { type: ObjectId, ref: 'User', index: true },
    userName: String,
    action: String,
    context: String,
    requestId: { type: ObjectId, ref: 'HomecareRequest' },
    /** ai = DeepSeek · memory / dictionary = answered from what was learned (free) */
    source: { type: String, enum: ['ai', 'memory', 'dictionary'], default: 'ai' },
    promptTokens: { type: Number, default: 0 },
    completionTokens: { type: Number, default: 0 },
    cacheHitTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    /** what a DeepSeek call would have cost (for "saved" when answered from memory) */
    savedUsd: { type: Number, default: 0 },
    ms: Number,
    ok: { type: Boolean, default: true },
    error: String,
    /** what the person did with the answer: accepted (Replace / Insert) · edited · retried · cancelled */
    outcome: { type: String, enum: ['accepted', 'edited', 'retried', 'cancelled', 'liked', 'disliked', 'unchanged'] },
    memoryId: { type: ObjectId, ref: 'AiMemory' },
  },
  opts,
)
export const AiCall = model('AiCall', AiCallSchema, 'ai_calls')

// AI learning memory: accepted answers (patient data masked) so the same request is answered free next time
const AiMemorySchema = new Schema<any>(
  {
    context: String,
    action: String,
    inHash: { type: String, index: true },
    inMasked: String,
    outMasked: String,
    grams: [String],
    accepted: { type: Number, default: 1 },
    rejected: { type: Number, default: 0 },
    uses: { type: Number, default: 0 },
    lastAt: Date,
    retired: { type: Boolean, default: false },
  },
  opts,
)
AiMemorySchema.index({ context: 1, action: 1, retired: 1, lastAt: -1 })
export const AiMemory = model('AiMemory', AiMemorySchema, 'ai_memory')

// AI learned words: spelling / Banglish → English pairs accepted by staff (Settings → AI → Learned words)
const AiWordSchema = new Schema<any>({ wrong: { type: String, index: true, unique: true }, right: String, n: { type: Number, default: 1 }, lastAt: Date }, opts)
export const AiWord = model('AiWord', AiWordSchema, 'ai_words')

// WhatsApp (Baileys) session + lease + meta, see lib/wa (strict off: creds/keys/lock rows have different shapes)
/**
 * No-login link for an assigned staff member (lib/services/staff-links.ts): the visit's bag + checklist. Only a hash of
 * the token is used to find it; the token itself is kept encrypted (JWT_SECRET) so the request page can show it again.
 * A phone is let in after the staff member types their employee ID once (deviceHashes); wrong IDs lock it for a while.
 */
const StaffLinkSchema = new Schema<any>(
  {
    tokenHash: { type: String, required: true, unique: true },
    tokenEnc: { type: String, required: true },
    requestId: { type: ObjectId, ref: 'HomecareRequest', required: true, index: true },
    userId: { type: ObjectId, ref: 'User', required: true },
    purpose: { type: String, default: 'VISIT' },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    deviceHashes: [String],
    failCount: { type: Number, default: 0 },
    lockedUntil: Date,
    uses: { type: Number, default: 0 },
    lastUsedAt: Date,
    createdBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true },
)
StaffLinkSchema.index({ requestId: 1, userId: 1, revokedAt: 1 })
export const StaffLink = model('StaffLink', StaffLinkSchema, 'staff_links')

const WaAuthSchema = new Schema<any>({ _id: String, value: String, owner: String, until: Date }, { strict: false, timestamps: true })
export const WaAuth = model('WaAuth', WaAuthSchema, 'wa_auth')

export { Types }
export const oid = (id: string | Types.ObjectId) => (typeof id === 'string' ? new Types.ObjectId(id) : id)
export const isOid = (id: unknown): id is string => typeof id === 'string' && Types.ObjectId.isValid(id) && /^[a-f0-9]{24}$/i.test(id)
