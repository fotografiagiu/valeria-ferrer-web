import React, { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import {
  STAFF_HOURS_NOTICE_ENDS_AT,
  STAFF_HOURS_NOTICE_STORAGE_KEY,
  isStaffHoursNoticeLive,
} from '../lib/staffHoursNotice'

function wasDismissed(): boolean {
  try {
    return sessionStorage.getItem(STAFF_HOURS_NOTICE_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

const StaffHoursNotice: React.FC = () => {
  const [live, setLive] = useState(() => isStaffHoursNoticeLive())
  const [open, setOpen] = useState(() => isStaffHoursNoticeLive() && !wasDismissed())

  useEffect(() => {
    if (!live) return
    const remaining = Date.parse(STAFF_HOURS_NOTICE_ENDS_AT) - Date.now()
    if (remaining <= 0) {
      setLive(false)
      setOpen(false)
      return
    }
    const timer = window.setTimeout(() => {
      setLive(false)
      setOpen(false)
    }, remaining)
    return () => window.clearTimeout(timer)
  }, [live])

  const close = useCallback(() => {
    setOpen(false)
    try {
      sessionStorage.setItem(STAFF_HOURS_NOTICE_STORAGE_KEY, '1')
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [close, open])

  if (!live) return null

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed left-0 right-0 top-[5.75rem] z-[70] border-b border-[#e6b774]/35 bg-[#160711]/95 px-3 py-2 text-center text-[11px] tracking-[0.12em] text-[#f7e4d2] backdrop-blur-md md:top-[7.25rem] md:text-xs"
      >
        Por descanso de personal · Atención a partir de las 14:00 H
      </button>
    )
  }

  return (
    <div
      className="fixed inset-0 z-[140] flex items-center justify-center overflow-y-auto bg-black/80 p-3 pt-20 sm:p-6 md:p-4 md:pt-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-hours-notice-title"
    >
      <button
        type="button"
        className="absolute inset-0"
        aria-label="Cerrar aviso de horario"
        onClick={close}
      />
      <div className="relative z-10 w-full max-w-[420px] sm:max-w-[520px] md:max-w-[min(88vw,920px)]">
        <p id="staff-hours-notice-title" className="sr-only">
          Por descanso de personal, recibimos atención a partir de las 14:00 H
        </p>
        <picture>
          <source
            media="(max-width: 767px)"
            srcSet="/avisos/cartel-atencion-desde-14h-story.webp"
            type="image/webp"
          />
          <img
            src="/avisos/cartel-atencion-desde-14h.webp"
            alt="Por descanso de personal, recibimos atención a partir de las 14:00 H"
            width={1080}
            height={1080}
            className="mx-auto max-h-[82vh] w-auto max-w-full rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,.55)] md:max-h-[86vh] md:w-full md:object-contain"
          />
        </picture>
        <button
          type="button"
          onClick={close}
          className="mx-auto mt-4 flex min-h-[48px] items-center gap-2 rounded-full border border-[#e6b774]/50 bg-[#160711] px-5 py-2 text-sm tracking-[0.14em] text-[#f7e4d2] md:mt-5 md:px-6 md:text-base"
        >
          <X size={18} aria-hidden="true" />
          Cerrar aviso
        </button>
      </div>
    </div>
  )
}

export default StaffHoursNotice
