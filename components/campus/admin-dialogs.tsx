'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, Check, Camera, KeyRound, ShieldCheck, X } from 'lucide-react'

export type StudentSummary = {
  id: string
  enrollmentNo: string
  fullName: string
  email: string
  department: string
  departmentCode: string
  course: string
  semester: number
  status: string
  linked: boolean
  linkCode?: string | null
  photoUrl?: string | null
}

type StudentPermissionItem = {
  serviceId: string
  serviceName: string
  category: string
  requiresPayment: boolean
  feeCents: number
  serviceActive: boolean
  status: 'ACTIVE' | 'INACTIVE' | 'EXPIRED'
  validUntil: string | null
}

const STAFF_ROLE_OPTIONS = [
  { value: 'SECURITY_GUARD', label: 'Security Guard' },
  { value: 'HOSTEL_WARDEN', label: 'Hostel Warden' },
  { value: 'LIBRARIAN', label: 'Librarian' },
  { value: 'MESS_MANAGER', label: 'Mess Manager' },
  { value: 'EVENT_COORDINATOR', label: 'Event Coordinator' },
  { value: 'EXAM_ADMIN', label: 'Exam Admin' },
  { value: 'EXAM_SUPERVISOR', label: 'Exam Supervisor' },
  { value: 'ACCOUNTANT', label: 'Accountant' },
  { value: 'ADMIN', label: 'Administrator' },
]

async function readImageAsDataUrl(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Select a JPEG, PNG, or WebP photograph.')
  }
  if (file.size > 1_500_000) {
    throw new Error('Photograph must be smaller than 1.5 MB.')
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Could not read photograph file.'))
    reader.readAsDataURL(file)
  })
}

export function AddStudentDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [photoData, setPhotoData] = useState<string>('')
  const [photoError, setPhotoError] = useState('')

  async function onFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setPhotoError('')
    const file = event.target.files?.[0]
    if (!file) {
      setPhotoData('')
      return
    }
    try {
      const dataUrl = await readImageAsDataUrl(file)
      setPhotoData(dataUrl)
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Invalid photograph.')
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const payload = {
      ...Object.fromEntries(form.entries()),
      photoData: photoData || null,
    }
    const response = await fetch('/api/admin/students', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const result = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(result.error ?? 'Unable to create student.')
      return
    }
    onCreated()
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="add-student-title">
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">NEW CAMPUS IDENTITY</p>
            <h2 id="add-student-title">Register a student</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <form className="student-form" onSubmit={submit}>
          <label className="field-label">
            Full name
            <input name="fullName" minLength={2} maxLength={120} required placeholder="Student name" />
          </label>
          <label className="field-label">
            College email
            <input
              type="email"
              name="email"
              maxLength={254}
              required
              placeholder="student@college.edu"
            />
          </label>
          <label className="field-label">
            Department
            <select name="departmentCode" required defaultValue="">
              <option value="" disabled>
                Select department
              </option>
              <option value="CSE">Computer Science</option>
              <option value="ECE">Electronics & Communication</option>
              <option value="ME">Mechanical Engineering</option>
              <option value="BIZ">Business & Design</option>
            </select>
          </label>
          <div className="form-row">
            <label className="field-label">
              Course
              <input name="course" required maxLength={80} defaultValue="B.Tech" />
            </label>
            <label className="field-label">
              Semester
              <input type="number" name="semester" required min="1" max="12" defaultValue="1" />
            </label>
          </div>
          <label className="field-label">
            Official student photograph (JPEG/PNG/WebP)
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onFileChange} />
          </label>
          {photoData && (
            <div className="photo-preview-row">
              <img src={photoData} alt="Student preview" className="student-photo-preview" />
              <span>Official photo ready for ID card & scanner verification.</span>
            </div>
          )}
          {(photoError || error) && (
            <p className="form-error" role="alert">
              {photoError || error}
            </p>
          )}
          <p className="dialog-note">
            Generates a permanent enrollment ID and verification code, auto-links if the student
            already signed up with this email, and provisions included campus services.
          </p>
          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" disabled={pending}>
              {pending ? 'Saving…' : 'Create identity'}
              <ArrowRight size={16} />
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export function StudentDetailDialog({
  student,
  onClose,
  onUpdated,
}: {
  student: StudentSummary
  onClose: () => void
  onUpdated: () => void
}) {
  const [permissions, setPermissions] = useState<StudentPermissionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [linkEmail, setLinkEmail] = useState(student.email)
  const [busyId, setBusyId] = useState<string | null>(null)

  async function loadPermissions() {
    setLoading(true)
    const res = await fetch(`/api/admin/permissions?studentId=${student.id}`)
    const data = await res.json()
    setLoading(false)
    if (res.ok) setPermissions(data.permissions ?? [])
  }

  useEffect(() => {
    void loadPermissions()
  }, [student.id])

  async function updatePermission(serviceId: string, status: 'ACTIVE' | 'INACTIVE' | 'EXPIRED') {
    setBusyId(serviceId)
    setError('')
    setMessage('')
    const res = await fetch('/api/admin/permissions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ studentId: student.id, serviceId, status, durationDays: 180 }),
    })
    const data = await res.json()
    setBusyId(null)
    if (!res.ok) {
      setError(data.error ?? 'Could not update permission.')
      return
    }
    setMessage(`Permission updated to ${status}.`)
    await loadPermissions()
    onUpdated()
  }

  async function toggleStatus() {
    setError('')
    setMessage('')
    const nextStatus = student.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'
    const res = await fetch(`/api/admin/students/${student.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    })
    if (!res.ok) {
      const data = await res.json()
      setError(data.error ?? 'Could not update status.')
      return
    }
    setMessage(`Student status changed to ${nextStatus}.`)
    onUpdated()
  }

  async function uploadPhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError('')
    setMessage('')
    try {
      const dataUrl = await readImageAsDataUrl(file)
      const res = await fetch(`/api/admin/students/${student.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ photoData: dataUrl }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Photo upload failed.')
        return
      }
      setMessage('Official student photograph updated.')
      onUpdated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid photograph.')
    }
  }

  async function linkAccount(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    const res = await fetch(`/api/admin/students/${student.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ linkAccountEmail: linkEmail }),
    })
    const data = await res.json()
    if (!res.ok) {
      setError(data.error ?? 'Could not link account.')
      return
    }
    setMessage('Student login account linked successfully.')
    onUpdated()
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="dialog-card dialog-card-wide" role="dialog" aria-modal="true">
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">STUDENT IDENTITY & PERMISSIONS</p>
            <h2>{student.fullName}</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>

        <div className="student-detail-header">
          {student.photoUrl ? (
            <img src={student.photoUrl} alt={student.fullName} className="student-photo-preview" />
          ) : (
            <span className="student-monogram detail-monogram">
              {student.fullName
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)}
            </span>
          )}
          <div className="student-detail-meta">
            <b>
              {student.enrollmentNo} · {student.department}
            </b>
            <small>
              {student.course} · Semester {student.semester} · {student.email}
            </small>
            <div className="detail-badges">
              <span className={`status-chip ${student.linked ? 'status-chip-active' : ''}`}>
                <i />
                {student.linked ? 'Account linked' : `Pending link · Code ${student.linkCode ?? 'N/A'}`}
              </span>
              <button type="button" className="secondary-button compact-btn" onClick={toggleStatus}>
                {student.status === 'ACTIVE' ? 'Deactivate ID' : 'Activate ID'}
              </button>
              <label className="secondary-button compact-btn upload-label">
                <Camera size={14} /> Update photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={uploadPhoto}
                  hidden
                />
              </label>
            </div>
          </div>
        </div>

        {!student.linked && (
          <form className="inline-link-form" onSubmit={linkAccount}>
            <label className="field-label">
              Link registered login account by email
              <div className="inline-input-row">
                <input
                  type="email"
                  value={linkEmail}
                  onChange={(e) => setLinkEmail(e.target.value)}
                  required
                />
                <button type="submit" className="primary-button compact-btn">
                  <KeyRound size={14} /> Link account
                </button>
              </div>
            </label>
          </form>
        )}

        <div className="permission-matrix">
          <p className="eyebrow">SERVICE PERMISSIONS</p>
          {loading ? (
            <p className="dialog-note">Loading student permissions…</p>
          ) : (
            <div className="permission-list">
              {permissions.map((perm) => (
                <div className="permission-row" key={perm.serviceId}>
                  <div>
                    <b>{perm.serviceName}</b>
                    <small>
                      {perm.category} ·{' '}
                      {perm.requiresPayment
                        ? `₹${(perm.feeCents / 100).toLocaleString('en-IN')}`
                        : 'Included'}
                      {perm.validUntil
                        ? ` · Until ${new Date(perm.validUntil).toLocaleDateString()}`
                        : ''}
                    </small>
                  </div>
                  <div className="permission-actions">
                    <span
                      className={`status-chip ${
                        perm.status === 'ACTIVE'
                          ? 'status-chip-active'
                          : perm.status === 'EXPIRED'
                            ? 'status-chip-warn'
                            : ''
                      }`}
                    >
                      <i />
                      {perm.status}
                    </span>
                    <button
                      type="button"
                      className="secondary-button compact-btn"
                      disabled={busyId === perm.serviceId || perm.status === 'ACTIVE'}
                      onClick={() => updatePermission(perm.serviceId, 'ACTIVE')}
                    >
                      Grant
                    </button>
                    <button
                      type="button"
                      className="secondary-button compact-btn"
                      disabled={busyId === perm.serviceId || perm.status === 'INACTIVE'}
                      onClick={() => updatePermission(perm.serviceId, 'INACTIVE')}
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {error && (
          <p className="form-error" role="alert" style={{ marginTop: 10 }}>
            {error}
          </p>
        )}
        {message && (
          <p className="form-success" role="status" style={{ marginTop: 10 }}>
            <Check size={14} /> {message}
          </p>
        )}
      </section>
    </div>
  )
}

export function AddServiceDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [requiresPayment, setRequiresPayment] = useState(false)
  const [selectedRoles, setSelectedRoles] = useState<string[]>(['SECURITY_GUARD'])

  function toggleRole(role: string) {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((item) => item !== role) : [...prev, role],
    )
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const response = await fetch('/api/admin/services', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: form.get('name'),
        description: form.get('description'),
        category: form.get('category'),
        requiresPayment,
        feeRupees: requiresPayment ? Number(form.get('feeRupees') ?? 0) : 0,
        trackPresence: Boolean(form.get('trackPresence')),
        grantToActiveStudents: Boolean(form.get('grantToActiveStudents')),
        allowedRoles: selectedRoles,
      }),
    })
    const result = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(result.error ?? 'Could not create service.')
      return
    }
    onCreated()
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="dialog-card" role="dialog" aria-modal="true" aria-labelledby="add-service-title">
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">PERMISSION ENGINE</p>
            <h2 id="add-service-title">Create campus service</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <form className="student-form" onSubmit={submit}>
          <label className="field-label">
            Service name
            <input name="name" required minLength={2} maxLength={80} placeholder="e.g. Robotics Lab" />
          </label>
          <label className="field-label">
            Category
            <input name="category" required maxLength={40} defaultValue="Academic" />
          </label>
          <label className="field-label">
            Description
            <input
              name="description"
              maxLength={180}
              placeholder="Access rules and destination details"
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={requiresPayment}
              onChange={(e) => setRequiresPayment(e.target.checked)}
            />
            <span>Requires student fee payment before activation</span>
          </label>
          {requiresPayment && (
            <label className="field-label">
              Fee amount (INR ₹)
              <input type="number" name="feeRupees" min="1" step="1" defaultValue="1500" required />
            </label>
          )}
          {!requiresPayment && (
            <label className="checkbox-row">
              <input type="checkbox" name="grantToActiveStudents" defaultChecked />
              <span>Automatically activate for all active students</span>
            </label>
          )}
          <label className="checkbox-row">
            <input type="checkbox" name="trackPresence" />
            <span>Enforce entry/exit duplicate prevention (gate checkpoint)</span>
          </label>
          <div className="field-label">
            <span>Authorized verifier roles</span>
            <div className="role-chips-wrap">
              {STAFF_ROLE_OPTIONS.filter((r) => r.value !== 'ADMIN').map((role) => (
                <button
                  type="button"
                  key={role.value}
                  className={`role-chip-btn ${selectedRoles.includes(role.value) ? 'selected' : ''}`}
                  onClick={() => toggleRole(role.value)}
                >
                  {role.label}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" disabled={pending}>
              {pending ? 'Creating…' : 'Create service'}
              <ArrowRight size={16} />
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export function AddStaffDialog({
  isSuperAdmin,
  onClose,
  onCreated,
}: {
  isSuperAdmin: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError('')
    const form = new FormData(event.currentTarget)
    const response = await fetch('/api/admin/staff', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(form.entries())),
    })
    const result = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(result.error ?? 'Could not save staff member.')
      return
    }
    onCreated()
  }

  return (
    <div
      className="dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section className="dialog-card" role="dialog" aria-modal="true">
        <div className="dialog-heading">
          <div>
            <p className="eyebrow">CAMPUS STAFF ACCESS</p>
            <h2>Provision staff account</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <form className="student-form" onSubmit={submit}>
          <label className="field-label">
            Full name
            <input name="name" required minLength={2} placeholder="Staff member name" />
          </label>
          <label className="field-label">
            Work email
            <input type="email" name="email" required placeholder="staff@northstar.edu" />
          </label>
          <label className="field-label">
            Temporary password (min 8 chars)
            <input type="password" name="password" minLength={8} required placeholder="••••••••" />
          </label>
          <label className="field-label">
            Staff role
            <select name="role" required defaultValue="SECURITY_GUARD">
              {STAFF_ROLE_OPTIONS.filter((r) => isSuperAdmin || r.value !== 'ADMIN').map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <p className="dialog-note">
            <ShieldCheck size={12} style={{ display: 'inline', marginRight: 4 }} />
            Staff can sign in immediately at /sign-in with their assigned verification scope.
          </p>
          <div className="dialog-actions">
            <button type="button" className="secondary-button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary-button" disabled={pending}>
              {pending ? 'Provisioning…' : 'Create staff'}
              <ArrowRight size={16} />
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
