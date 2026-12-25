/** Aviso de horario: visible hasta las 14:00 Europe/Madrid del 25 dic 2026. */
export const STAFF_HOURS_NOTICE_ENDS_AT = '2026-12-25T14:00:00+01:00'
export const STAFF_HOURS_NOTICE_STORAGE_KEY = 'vf-staff-hours-notice-2026-12-25'

export function isStaffHoursNoticeLive(now = Date.now()): boolean {
  const end = Date.parse(STAFF_HOURS_NOTICE_ENDS_AT)
  return Number.isFinite(end) && now < end
}
