import { PERMISSIONS, type Permission, type Role } from '@/lib/constants'

/** Human labels for the permission matrix (A2). Plain module: safe for server and client. */
export const PERMISSION_LABEL: Record<Permission, string> = {
  'users.manage': 'Manage users (create, suspend, reset passwords)',
  'users.read': 'See the staff directory',
  'master.manage': 'Designations, departments, zones, service types',
  'settings.manage': 'Settings & integrations',
  'templates.manage': 'Message templates',
  'ai.use': 'AI writing help (rewrite, remarks, complaint…)',
  'announcements.manage': 'Announcements on the home screen + push',
  'papers.update': 'Car papers: resend and upload gate pass / requisition copies',
  'requests.create': 'Create request',
  'requests.readAll': 'View all requests & patient board',
  'patients.edit': 'Edit patient registry',
  'requests.manage': 'Verify / confirm / reschedule / cancel / close',
  'requests.assign': 'Assign / reassign staff',
  'requests.delete': 'Delete unwanted / duplicate requests (kept in the audit log)',
  'requests.pastEntry': 'Enter a visit that already happened (past date) — saved Completed, nothing sent',
  'requests.override': 'Override: accept for staff, do visit steps for them, complete directly, pick car & any driver',
  'visit.execute': 'Accept, check-in, checklist, vitals, complete (own visits)',
  'billing.invoice': 'Issue invoice · print status',
  'transport.manage': 'Assign cars & drivers · manage fleet',
  'transport.drive': 'Drive: pick-up / drop / return stamps',
  'messages.send': 'Send email / WhatsApp from a record',
  'messages.approve': 'Approve WhatsApp (Outbox: preview, edit, send)',
  'store.manage': 'Store: receive, count, consume by hand, match with H360',
  'reports.view': 'Reports & export',
  'reviews.manage': 'Patient reviews: follow up, resend link, show on booking page',
  'audit.view': 'Audit log',
  'approvals.decide': 'Approvals (petty cash, reschedules, new users)',
}

export const PERM_KEYS = Object.keys(PERMISSIONS) as Permission[]
export const permsOf = (role: Role) => PERM_KEYS.filter((p) => (PERMISSIONS[p] as readonly string[]).includes(role))

