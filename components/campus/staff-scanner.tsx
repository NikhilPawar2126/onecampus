'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, Check, Fingerprint, LoaderCircle, ScanLine, ShieldCheck, X } from 'lucide-react'

type Service = { id: string; name: string }
type ScanResult = {
  requestId: string
  student: {
    id: string
    fullName: string
    enrollmentNo: string
    email: string
    department: string | null
    course: string
    semester: number
    photoUrl: string | null
  }
  service: string
  trackPresence: boolean
  currentPresence: 'INSIDE' | 'OUTSIDE' | null
  suggestedEventType: 'ENTRY' | 'EXIT'
}

export function StaffScanner({ services }: { services: Service[] }) {
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '')
  const [token, setToken] = useState('')
  const [result, setResult] = useState<ScanResult | null>(null)
  const [identityVerified, setIdentityVerified] = useState(false)
  const [eventType, setEventType] = useState<'ENTRY' | 'EXIT'>('ENTRY')
  const [pending, setPending] = useState(false)
  const [cameraOn, setCameraOn] = useState(false)
  const [message, setMessage] = useState('')
  const [messageOk, setMessageOk] = useState(false)
  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null)

  useEffect(() => () => {
    void scannerRef.current?.stop().catch(() => undefined)
  }, [])

  async function startCamera() {
    setMessage('')
    try {
      const { Html5Qrcode } = await import('html5-qrcode')
      const scanner = new Html5Qrcode('onecampus-reader')
      scannerRef.current = scanner
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 230, height: 230 } },
        async (decoded) => {
          setToken(decoded)
          await scanner.stop()
          scanner.clear()
          scannerRef.current = null
          setCameraOn(false)
        },
        () => undefined,
      )
      setCameraOn(true)
    } catch {
      setMessage('Camera access is unavailable. Allow camera permissions or enter a QR token manually.')
      setMessageOk(false)
    }
  }

  async function stopCamera() {
    if (scannerRef.current) {
      await scannerRef.current.stop().catch(() => undefined)
      scannerRef.current.clear()
      scannerRef.current = null
    }
    setCameraOn(false)
  }

  async function checkCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setMessage('')
    const response = await fetch('/api/staff/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: token.trim(), serviceId }),
    })
    const body = await response.json()
    setPending(false)
    if (!response.ok) {
      setMessage(body.error ?? 'This QR could not be verified.')
      setMessageOk(false)
      return
    }
    setResult(body)
    setEventType(body.suggestedEventType ?? 'ENTRY')
    setIdentityVerified(false)
  }

  async function confirmAccess() {
    if (!result || !identityVerified) return
    setPending(true)
    setMessage('')
    const response = await fetch('/api/staff/confirm', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requestId: result.requestId, identityVerified, eventType }),
    })
    const body = await response.json()
    setPending(false)
    if (!response.ok) {
      setMessage(body.error ?? 'Access was not recorded.')
      setMessageOk(false)
      return
    }
    setMessage(`${eventType === 'ENTRY' ? 'Entry' : 'Exit'} recorded for ${result.student.fullName}.`)
    setMessageOk(true)
    setResult(null)
    setToken('')
    setIdentityVerified(false)
  }

  return (
    <main className="scanner-page">
      <header className="scanner-header">
        <a className="brand-lockup" href="/">
          <span className="brand-mark">
            <Fingerprint size={21} />
          </span>
          <span>onecampus</span>
        </a>
        <a className="qr-security" href="/">
          <ArrowLeft size={15} /> Return to workspace
        </a>
      </header>
      <div className="scanner-layout">
        <section className="scanner-intro">
          <p className="eyebrow">AUTHORIZED STAFF ONLY</p>
          <h1>Verify a campus identity.</h1>
          <p>
            Scan the student&apos;s short-lived QR, confirm their official photograph in person, and
            log the entry.
          </p>
          <div className="scanner-assurance">
            <ShieldCheck size={18} />
            <span>Every verification is scoped to your role and campus.</span>
          </div>
        </section>
        <section className="scanner-card">
          <div className="scanner-card-title">
            <span className="scanner-title-icon">
              <ScanLine size={18} />
            </span>
            <div>
              <b>New verification</b>
              <small>QR is single-use and expires in 30 seconds</small>
            </div>
            <span className="scanner-live">
              <i />
              READY
            </span>
          </div>
          <label className="field-label scanner-service">
            Campus service
            <select value={serviceId} onChange={(event) => setServiceId(event.target.value)}>
              {services.map((service) => (
                <option value={service.id} key={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </label>
          <div id="onecampus-reader" className={`camera-frame ${cameraOn ? 'camera-active' : ''}`}>
            <div className="camera-overlay">
              <span className="camera-corner corner-tl" />
              <span className="camera-corner corner-tr" />
              <span className="camera-corner corner-bl" />
              <span className="camera-corner corner-br" />
            </div>
            {!cameraOn && (
              <div className="camera-empty">
                <span>
                  <Camera size={25} />
                </span>
                <b>Position the QR within the frame</b>
                <small>Camera access is only used to read the code.</small>
              </div>
            )}
          </div>
          <div className="scanner-camera-actions">
            {cameraOn ? (
              <button className="secondary-button" onClick={stopCamera}>
                <X size={16} /> Stop camera
              </button>
            ) : (
              <button className="secondary-button" onClick={startCamera}>
                <Camera size={16} /> Use camera
              </button>
            )}
            <span>or enter the code</span>
          </div>
          <form onSubmit={checkCode} className="scanner-code-form">
            <label className="field-label">
              QR token
              <input
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="Scan or paste a token"
                autoComplete="off"
                required
              />
            </label>
            <button className="primary-button" disabled={pending || !serviceId}>
              {pending ? <LoaderCircle className="spin" size={17} /> : <ScanLine size={17} />} Verify QR
            </button>
          </form>
          {result && (
            <div className="verification-result">
              <div className="verification-title">
                <span className="verification-check">
                  <Check size={16} />
                </span>
                <div>
                  <b>Access eligible</b>
                  <small>
                    {result.service} · confirm official photo before recording
                    {result.trackPresence && result.currentPresence
                      ? ` · Currently ${result.currentPresence}`
                      : ''}
                  </small>
                </div>
              </div>
              <div className="verification-student">
                {result.student.photoUrl ? (
                  <img
                    src={result.student.photoUrl}
                    alt={result.student.fullName}
                    className="student-photo-verify"
                  />
                ) : (
                  <span className="student-monogram" style={{ color: '#17243D', background: '#EAF0F7' }}>
                    {result.student.fullName
                      .split(' ')
                      .map((part) => part[0])
                      .join('')
                      .slice(0, 2)}
                  </span>
                )}
                <div>
                  <b>{result.student.fullName}</b>
                  <small>
                    {result.student.enrollmentNo} · {result.student.department ?? 'Student'} · Semester{' '}
                    {result.student.semester}
                  </small>
                  <small>{result.student.email}</small>
                </div>
              </div>
              <label className="identity-check">
                <input
                  type="checkbox"
                  checked={identityVerified}
                  onChange={(event) => setIdentityVerified(event.target.checked)}
                />
                <span>I have visually matched this person to their official student photo and ID.</span>
              </label>
              <label className="field-label">
                Record as
                <select
                  value={eventType}
                  onChange={(event) => setEventType(event.target.value as 'ENTRY' | 'EXIT')}
                >
                  <option value="ENTRY">
                    Campus entry {result.currentPresence === 'INSIDE' ? '(Blocked: already inside)' : ''}
                  </option>
                  <option value="EXIT">
                    Campus exit {result.currentPresence === 'OUTSIDE' ? '(Blocked: not inside)' : ''}
                  </option>
                </select>
              </label>
              <button
                className="primary-button confirm-button"
                onClick={confirmAccess}
                disabled={pending || !identityVerified}
              >
                {pending ? 'Recording…' : 'Confirm & record'}
                <Check size={16} />
              </button>
            </div>
          )}
          {message && (
            <p className={messageOk ? 'scanner-message success-message' : 'scanner-message'} role="status">
              {message}
            </p>
          )}
        </section>
      </div>
      <p className="scanner-footnote">
        <ShieldCheck size={14} /> A QR scan alone never grants access. Staff must check the student&apos;s
        official photo in person.
      </p>
    </main>
  )
}
