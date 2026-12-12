'use client'

import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Fingerprint, LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react'

type TokenData = { token: string; expiresAt: string }
type StudentIdentity = {
  fullName: string
  enrollmentNo: string
  department: string
  course: string
  semester: number
  photoUrl: string | null
}

export function StudentQr({ initial, student }: { initial: TokenData; student: StudentIdentity }) {
  const [tokenData, setTokenData] = useState(initial)
  const [seconds, setSeconds] = useState(
    Math.max(0, Math.ceil((new Date(initial.expiresAt).getTime() - Date.now()) / 1000)),
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const interval = window.setInterval(
      () => setSeconds(Math.max(0, Math.ceil((new Date(tokenData.expiresAt).getTime() - Date.now()) / 1000))),
      1000,
    )
    return () => window.clearInterval(interval)
  }, [tokenData.expiresAt])

  async function refresh() {
    setPending(true)
    setError('')
    const response = await fetch('/api/student/qr', { method: 'POST', cache: 'no-store' })
    const result = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(result.error ?? 'A new QR could not be generated.')
      return
    }
    setTokenData(result)
  }

  return (
    <main className="qr-page">
      <header className="qr-header">
        <a className="brand-lockup" href="/">
          <span className="brand-mark">
            <Fingerprint size={21} />
          </span>
          <span>onecampus</span>
        </a>
        <span className="qr-security">
          <ShieldCheck size={15} /> Secure student identity
        </span>
      </header>
      <section className="qr-content">
        <a className="qr-back" href="/">
          ← Back to your campus
        </a>
        <p className="eyebrow">YOUR DIGITAL ID</p>
        <h1>Tap into campus.</h1>
        <p className="qr-intro">
          {student.course} · Semester {student.semester}. Show this rotating QR to authorized campus
          staff to verify your identity and service access.
        </p>
        <div className="qr-card">
          <div className="qr-student-row">
            {student.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={student.fullName}
                className="student-photo-avatar qr-monogram"
              />
            ) : (
              <span className="student-monogram qr-monogram">
                {student.fullName
                  .split(' ')
                  .map((part) => part[0])
                  .join('')
                  .slice(0, 2)}
              </span>
            )}
            <div>
              <b>{student.fullName}</b>
              <small>
                {student.enrollmentNo} · {student.department}
              </small>
            </div>
            <span className="qr-live">
              <i />
              LIVE
            </span>
          </div>
          <div className="qr-code-wrap">
            {seconds > 0 ? (
              <QRCodeSVG
                value={tokenData.token}
                size={208}
                level="M"
                includeMargin
                fgColor="#17243D"
                bgColor="#FFFFFF"
                title="Short-lived OneCampus access QR"
              />
            ) : (
              <div className="qr-expired">
                <Fingerprint size={31} />
                <span>QR expired</span>
              </div>
            )}
          </div>
          <div className="qr-timer">
            <span className={seconds <= 8 ? 'timer-urgent' : ''}>
              {seconds > 0 ? `Refreshes in ${seconds}s` : 'Expired'}
            </span>
            <button
              className="qr-refresh"
              onClick={refresh}
              disabled={pending}
              aria-label="Refresh QR code"
            >
              {pending ? <LoaderCircle className="spin" size={15} /> : <RefreshCw size={15} />} Refresh
            </button>
          </div>
        </div>
        {error && (
          <p className="form-error qr-error" role="alert">
            {error}
          </p>
        )}
        <p className="qr-footnote">
          <ShieldCheck size={15} /> This code is single-use and valid for 30 seconds. A successful
          scan still requires staff to confirm your identity.
        </p>
      </section>
    </main>
  )
}
