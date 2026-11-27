// Centralised write-permission gate.
//
//  - Editors (admin / direction)  : everything.
//  - Manager                      : create & modify anything EXCEPT deleting
//                                   data and EXCEPT changing stock targets.
//  - Staff                        : only the stock-counting tables.
//  - anyone else                  : read-only.

const EDITOR_ROLES = ["admin", "direction"]
const STAFF_WRITE_TABLES = ["count_sessions", "count_lines"]
// Product columns that represent the "stock cible" (targets) — managers can't touch these.
const TARGET_FIELDS = ["target_stock", "target_high"]

// Individual users granted the right to edit stock targets, regardless of their
// role (and nothing else — no delete, no other elevated rights). Emails lowercased.
const TARGET_EDITOR_EMAILS = ["sokaina.goumna@nikito.com"]

let currentRole: string | null = null
let currentEmail: string | null = null

export function setCurrentRole(role: string | null) {
  currentRole = role
  try { if (role) localStorage.setItem("role", role); else localStorage.removeItem("role") } catch { /* ignore */ }
}

export function setCurrentEmail(email: string | null) {
  currentEmail = email ? email.toLowerCase() : null
  try { if (currentEmail) localStorage.setItem("email", currentEmail); else localStorage.removeItem("email") } catch { /* ignore */ }
}

function getCurrentRole(): string | null {
  if (currentRole) return currentRole
  try { return localStorage.getItem("role") } catch { return null }
}

function getCurrentEmail(): string | null {
  if (currentEmail) return currentEmail
  try { return localStorage.getItem("email") } catch { return null }
}

// Whether this specific user is on the per-user target-editor allowlist.
export function isTargetEditorEmail(email: string | null | undefined): boolean {
  return !!email && TARGET_EDITOR_EMAILS.includes(email.toLowerCase())
}

export function canEditRole(role: string | null | undefined): boolean {
  return !!role && EDITOR_ROLES.includes(role)
}
// General management (create/modify products, reorder, sub-pages…). Editors + manager.
export function canManageRole(role: string | null | undefined): boolean {
  return canEditRole(role) || role === "manager"
}
// Deleting data — editors only.
export function canDeleteRole(role: string | null | undefined): boolean {
  return canEditRole(role)
}
// Editing stock targets — editors by role, plus any individually-granted user.
export function canEditTargetsRole(role: string | null | undefined, email?: string | null): boolean {
  return canEditRole(role) || isTargetEditorEmail(email)
}

function touchesTargets(payload: unknown): boolean {
  const rows = Array.isArray(payload) ? payload : [payload]
  return rows.some(r => r && typeof r === "object" && TARGET_FIELDS.some(f => f in (r as Record<string, unknown>)))
}

// True when every key of the payload is within `allowed` (used to let staff
// recalibrate only products.stock when a count is validated).
function payloadOnly(payload: unknown, allowed: string[]): boolean {
  const rows = Array.isArray(payload) ? payload : [payload]
  return rows.every(r => r && typeof r === "object" && Object.keys(r as Record<string, unknown>).every(k => allowed.includes(k)))
}

type Op = "insert" | "update" | "upsert" | "delete"

// Whether the current user may perform this write.
export function canWrite(op: Op, table: string, payload?: unknown): boolean {
  const r = getCurrentRole()
  if (r == null) return true // role not loaded yet — fail open (avoids blocking editors on first paint)
  if (EDITOR_ROLES.includes(r)) return true
  // Per-user grant: this user may edit stock targets, in addition to their role.
  const targetGrant = isTargetEditorEmail(getCurrentEmail())
  // Target-only writes (the dedicated "Stock cible" / Commandes inputs) — any role.
  if (
    targetGrant && table === "products" && (op === "update" || op === "upsert") &&
    touchesTargets(payload) && payloadOnly(payload, TARGET_FIELDS)
  ) return true
  if (r === "staff") {
    if (STAFF_WRITE_TABLES.includes(table)) return true
    // Recalibrate the theoretical stock when validating a count.
    if (table === "products" && op === "update" && payloadOnly(payload, ["stock"])) return true
    return false
  }
  if (r === "manager") {
    if (op === "delete") return false
    // Managers can't touch targets, unless individually granted the right.
    if (table === "products" && touchesTargets(payload) && !targetGrant) return false
    return true
  }
  return false
}
