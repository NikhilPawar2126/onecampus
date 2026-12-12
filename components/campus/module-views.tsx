'use client'

import { useEffect, useState } from 'react'
import {
  BedDouble,
  BookOpen,
  CalendarDays,
  Check,
  CreditCard,
  Download,
  FileCheck2,
  Plus,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react'
import { downloadHallTicketPdf, type HallTicketPayload } from '@/lib/pdf-hall-ticket'

export type StaffMember = {
  userId: string
  name: string
  email: string
  role: string
  active: boolean
  createdAt: string
}

export type ServiceItem = {
  id: string
  name: string
  description: string
  category: string
  active: boolean
  requiresPayment: boolean
  feeCents: number
  allowedRoles?: string[]
  trackPresence?: boolean
  studentStatus?: 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | null
  validUntil?: string | null
}

const ROLE_OPTIONS = [
  'SECURITY_GUARD',
  'HOSTEL_WARDEN',
  'LIBRARIAN',
  'MESS_MANAGER',
  'EVENT_COORDINATOR',
  'EXAM_ADMIN',
  'EXAM_SUPERVISOR',
  'ACCOUNTANT',
  'ADMIN',
]

export function StaffDirectoryView({
  staff,
  isSuperAdmin,
  onAddStaff,
  onRefresh,
}: {
  staff: StaffMember[]
  isSuperAdmin: boolean
  onAddStaff: () => void
  onRefresh: () => void
}) {
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)

  async function updateStaff(userId: string, patch: { role?: string; active?: boolean }) {
    setBusyId(userId)
    setError('')
    const res = await fetch(`/api/admin/staff/${userId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(patch),
    })
    const data = await res.json()
    setBusyId(null)
    if (!res.ok) {
      setError(data.error ?? 'Could not update staff member.')
      return
    }
    onRefresh()
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ROLE-BASED ACCESS CONTROL</p>
          <h1>
            Campus staff<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">
            Provision staff credentials and assign service verification roles.
          </p>
        </div>
        <button className="primary-button" onClick={onAddStaff}>
          <Plus size={17} /> Add staff
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </p>
      )}
      <section className="panel directory-panel">
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                <th>Staff member</th>
                <th>Email</th>
                <th>Assigned role</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((member, index) => (
                <tr key={member.userId}>
                  <td>
                    <span className={`table-avatar avatar-${index % 4}`}>
                      {member.name.slice(0, 2).toUpperCase()}
                    </span>
                    <span className="student-name-cell">
                      <b>{member.name}</b>
                      <small>{new Date(member.createdAt).toLocaleDateString()}</small>
                    </span>
                  </td>
                  <td>{member.email}</td>
                  <td>
                    {member.role === 'SUPER_ADMIN' ? (
                      <b>SUPER_ADMIN</b>
                    ) : (
                      <select
                        className="inline-select"
                        value={member.role}
                        disabled={busyId === member.userId}
                        onChange={(e) => updateStaff(member.userId, { role: e.target.value })}
                      >
                        {ROLE_OPTIONS.filter((r) => isSuperAdmin || r !== 'ADMIN').map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td>
                    <span className={`status-chip ${member.active ? 'status-chip-active' : ''}`}>
                      <i />
                      {member.active ? 'Active' : 'Suspended'}
                    </span>
                  </td>
                  <td>
                    {member.role !== 'SUPER_ADMIN' && (
                      <button
                        className="secondary-button compact-btn"
                        disabled={busyId === member.userId}
                        onClick={() => updateStaff(member.userId, { active: !member.active })}
                      >
                        {member.active ? 'Suspend' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}

export function HostelView({ role }: { role: string }) {
  const canManage = role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'HOSTEL_WARDEN'
  const [rooms, setRooms] = useState<
    { id: string; blockName: string; roomNumber: string; capacity: number; occupiedCount: number; monthlyFeeCents: number }[]
  >([])
  const [allocations, setAllocations] = useState<
    { id: string; blockName: string; roomNumber: string; studentName?: string; enrollmentNo?: string; bedNumber: string; status: string; allocatedAt: string }[]
  >([])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    const res = await fetch('/api/modules/hostel')
    const data = await res.json()
    setLoading(false)
    if (res.ok) {
      setRooms(data.rooms ?? [])
      setAllocations(data.allocations ?? [])
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function createRoom(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const res = await fetch('/api/modules/hostel', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_ROOM', ...Object.fromEntries(form.entries()) }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Could not create room.')
      return
    }
    setMsg('Hostel room created.')
    e.currentTarget.reset()
    await load()
  }

  async function allocate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const res = await fetch('/api/modules/hostel', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'ALLOCATE', ...Object.fromEntries(form.entries()) }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Allocation failed.')
      return
    }
    setMsg('Room allocated to student.')
    e.currentTarget.reset()
    await load()
  }

  async function vacate(allocationId: string) {
    setErr('')
    setMsg('')
    const res = await fetch('/api/modules/hostel', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'VACATE', allocationId }),
    })
    if (res.ok) {
      setMsg('Allocation vacated.')
      await load()
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">RESIDENTIAL CAMPUS</p>
          <h1>
            Hostel management<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">
            Room inventory, occupancy tracking, and permission-verified allocations.
          </p>
        </div>
      </div>
      {err && <p className="form-error module-alert">{err}</p>}
      {msg && <p className="form-success module-alert">{msg}</p>}

      {canManage ? (
        <div className="module-two-col">
          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">ADD INVENTORY</p>
                <h2>Create hostel room</h2>
              </div>
              <BedDouble size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={createRoom}>
              <div className="form-row">
                <label className="field-label">
                  Block name
                  <input name="blockName" required placeholder="Block C" />
                </label>
                <label className="field-label">
                  Room number
                  <input name="roomNumber" required placeholder="304" />
                </label>
              </div>
              <div className="form-row">
                <label className="field-label">
                  Capacity
                  <input type="number" name="capacity" min="1" max="8" defaultValue="2" required />
                </label>
                <label className="field-label">
                  Monthly fee (₹)
                  <input type="number" name="monthlyFeeRupees" min="0" defaultValue="4500" required />
                </label>
              </div>
              <button className="primary-button">Add room</button>
            </form>
          </section>

          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">ASSIGN BED</p>
                <h2>Allocate room to student</h2>
              </div>
              <ShieldCheck size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={allocate}>
              <label className="field-label">
                Available room
                <select name="roomId" required defaultValue="">
                  <option value="" disabled>
                    Select room
                  </option>
                  {rooms
                    .filter((r) => r.occupiedCount < r.capacity)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.blockName} · Room {r.roomNumber} ({r.occupiedCount}/{r.capacity})
                      </option>
                    ))}
                </select>
              </label>
              <div className="form-row">
                <label className="field-label">
                  Student enrollment ID
                  <input name="enrollmentNo" required placeholder="NIT-2026-0001" />
                </label>
                <label className="field-label">
                  Bed number
                  <input name="bedNumber" defaultValue="Bed A" required />
                </label>
              </div>
              <button className="primary-button">Allocate bed</button>
            </form>
          </section>
        </div>
      ) : null}

      <section className="panel directory-panel" style={{ marginTop: 14 }}>
        <div className="directory-toolbar">
          <b>{canManage ? 'Room allocations' : 'Your hostel allocation'}</b>
          <span className="directory-total">{loading ? 'Loading…' : `${allocations.length} records`}</span>
        </div>
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                {canManage && <th>Student</th>}
                {canManage && <th>Enrollment ID</th>}
                <th>Block & Room</th>
                <th>Bed</th>
                <th>Status</th>
                {canManage && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {allocations.map((alloc) => (
                <tr key={alloc.id}>
                  {canManage && <td>{alloc.studentName}</td>}
                  {canManage && <td className="mono-cell">{alloc.enrollmentNo}</td>}
                  <td>
                    {alloc.blockName} · Room {alloc.roomNumber}
                  </td>
                  <td>{alloc.bedNumber}</td>
                  <td>
                    <span className={`status-chip ${alloc.status === 'ACTIVE' ? 'status-chip-active' : ''}`}>
                      <i />
                      {alloc.status}
                    </span>
                  </td>
                  {canManage && (
                    <td>
                      {alloc.status === 'ACTIVE' && (
                        <button className="secondary-button compact-btn" onClick={() => vacate(alloc.id)}>
                          Vacate
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && allocations.length === 0 && (
            <p className="dialog-note" style={{ padding: 16 }}>
              No hostel allocations found yet.
            </p>
          )}
        </div>
      </section>
    </>
  )
}

export function LibraryView({ role }: { role: string }) {
  const canManage = role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'LIBRARIAN'
  const [books, setBooks] = useState<
    { id: string; isbn: string; title: string; author: string; category: string; totalCopies: number; availableCopies: number }[]
  >([])
  const [issues, setIssues] = useState<
    { id: string; bookTitle: string; isbn: string; studentName?: string; enrollmentNo?: string; issuedAt: string; dueAt: string; status: string }[]
  >([])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  async function load() {
    const res = await fetch('/api/modules/library')
    const data = await res.json()
    if (res.ok) {
      setBooks(data.books ?? [])
      setIssues(data.issues ?? [])
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function addBook(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const res = await fetch('/api/modules/library', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'ADD_BOOK', ...Object.fromEntries(form.entries()) }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Could not add book.')
      return
    }
    setMsg('Book added to catalog.')
    e.currentTarget.reset()
    await load()
  }

  async function issueBook(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const res = await fetch('/api/modules/library', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'ISSUE_BOOK', ...Object.fromEntries(form.entries()) }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Could not issue book.')
      return
    }
    setMsg('Book issued successfully.')
    e.currentTarget.reset()
    await load()
  }

  async function returnBook(issueId: string) {
    setErr('')
    setMsg('')
    const res = await fetch('/api/modules/library', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'RETURN_BOOK', issueId }),
    })
    if (res.ok) {
      setMsg('Book marked returned.')
      await load()
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ACADEMIC RESOURCES</p>
          <h1>
            Campus library<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">Book catalog, borrowing circulation, and due-date tracking.</p>
        </div>
      </div>
      {err && <p className="form-error module-alert">{err}</p>}
      {msg && <p className="form-success module-alert">{msg}</p>}

      {canManage && (
        <div className="module-two-col">
          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">CATALOG</p>
                <h2>Add book</h2>
              </div>
              <BookOpen size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={addBook}>
              <label className="field-label">
                Book title
                <input name="title" required placeholder="Operating System Concepts" />
              </label>
              <div className="form-row">
                <label className="field-label">
                  Author
                  <input name="author" required placeholder="Silberschatz" />
                </label>
                <label className="field-label">
                  ISBN
                  <input name="isbn" required placeholder="978-1119800361" />
                </label>
              </div>
              <div className="form-row">
                <label className="field-label">
                  Category
                  <input name="category" defaultValue="Computer Science" />
                </label>
                <label className="field-label">
                  Copies
                  <input type="number" name="totalCopies" min="1" defaultValue="3" required />
                </label>
              </div>
              <button className="primary-button">Add to catalog</button>
            </form>
          </section>

          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">CIRCULATION</p>
                <h2>Issue book to student</h2>
              </div>
              <ShieldCheck size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={issueBook}>
              <label className="field-label">
                Select book
                <select name="bookId" required defaultValue="">
                  <option value="" disabled>
                    Choose available title
                  </option>
                  {books
                    .filter((b) => b.availableCopies > 0)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title} ({b.availableCopies} avail.)
                      </option>
                    ))}
                </select>
              </label>
              <div className="form-row">
                <label className="field-label">
                  Student enrollment ID
                  <input name="enrollmentNo" required placeholder="NIT-2026-0001" />
                </label>
                <label className="field-label">
                  Loan days
                  <input type="number" name="loanDays" min="1" max="60" defaultValue="14" />
                </label>
              </div>
              <button className="primary-button">Issue book</button>
            </form>
          </section>
        </div>
      )}

      <section className="panel directory-panel" style={{ marginTop: 14 }}>
        <div className="directory-toolbar">
          <b>Library catalog</b>
          <span className="directory-total">{books.length} titles</span>
        </div>
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                <th>Title & Author</th>
                <th>ISBN</th>
                <th>Category</th>
                <th>Availability</th>
              </tr>
            </thead>
            <tbody>
              {books.map((book) => (
                <tr key={book.id}>
                  <td>
                    <span className="student-name-cell">
                      <b>{book.title}</b>
                      <small>{book.author}</small>
                    </span>
                  </td>
                  <td className="mono-cell">{book.isbn}</td>
                  <td>{book.category}</td>
                  <td>
                    <span className={`status-chip ${book.availableCopies > 0 ? 'status-chip-active' : ''}`}>
                      <i />
                      {book.availableCopies}/{book.totalCopies} available
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel directory-panel" style={{ marginTop: 14 }}>
        <div className="directory-toolbar">
          <b>{canManage ? 'Issued books' : 'Your borrowed books'}</b>
          <span className="directory-total">{issues.length} records</span>
        </div>
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                <th>Book</th>
                {canManage && <th>Student</th>}
                <th>Due date</th>
                <th>Status</th>
                {canManage && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {issues.map((issue) => (
                <tr key={issue.id}>
                  <td>
                    <span className="student-name-cell">
                      <b>{issue.bookTitle}</b>
                      <small>{issue.isbn}</small>
                    </span>
                  </td>
                  {canManage && (
                    <td>
                      {issue.studentName} ({issue.enrollmentNo})
                    </td>
                  )}
                  <td>{new Date(issue.dueAt).toLocaleDateString()}</td>
                  <td>
                    <span className={`status-chip ${issue.status === 'RETURNED' ? 'status-chip-active' : ''}`}>
                      <i />
                      {issue.status}
                    </span>
                  </td>
                  {canManage && (
                    <td>
                      {issue.status === 'ISSUED' && (
                        <button className="secondary-button compact-btn" onClick={() => returnBook(issue.id)}>
                          Mark returned
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {issues.length === 0 && (
            <p className="dialog-note" style={{ padding: 16 }}>
              No issued books recorded yet.
            </p>
          )}
        </div>
      </section>
    </>
  )
}

export function MessView({ role }: { role: string }) {
  const canManage = role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'MESS_MANAGER'
  const [meals, setMeals] = useState<{ id: string; mealDate: string; mealType: string; menu: string }[]>([])
  const [claims, setClaims] = useState<
    { id: string; mealId: string; mealDate: string; mealType: string; studentName?: string; enrollmentNo?: string; claimedAt: string }[]
  >([])
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  async function load() {
    const res = await fetch('/api/modules/mess')
    const data = await res.json()
    if (res.ok) {
      setMeals(data.meals ?? [])
      setClaims(data.claims ?? [])
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function upsertMeal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const res = await fetch('/api/modules/mess', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'UPSERT_MEAL', ...Object.fromEntries(form.entries()) }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Could not save meal.')
      return
    }
    setMsg('Mess menu updated.')
    await load()
  }

  async function claimMeal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const res = await fetch('/api/modules/mess', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'CLAIM_MEAL', ...Object.fromEntries(form.entries()) }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Meal claim rejected.')
      return
    }
    setMsg(`Meal claimed for ${data.studentName}.`)
    e.currentTarget.reset()
    await load()
  }

  const claimedMealIds = new Set(claims.map((c) => c.mealId))

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">DINING SERVICES</p>
          <h1>
            Campus mess<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">Daily dining schedules and duplicate-protected meal claims.</p>
        </div>
      </div>
      {err && <p className="form-error module-alert">{err}</p>}
      {msg && <p className="form-success module-alert">{msg}</p>}

      {canManage && (
        <div className="module-two-col">
          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">DAILY MENU</p>
                <h2>Set meal schedule</h2>
              </div>
              <UtensilsCrossed size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={upsertMeal}>
              <div className="form-row">
                <label className="field-label">
                  Date
                  <input type="date" name="mealDate" defaultValue={new Date().toISOString().slice(0, 10)} required />
                </label>
                <label className="field-label">
                  Meal session
                  <select name="mealType" defaultValue="LUNCH">
                    <option value="BREAKFAST">Breakfast</option>
                    <option value="LUNCH">Lunch</option>
                    <option value="SNACKS">Snacks</option>
                    <option value="DINNER">Dinner</option>
                  </select>
                </label>
              </div>
              <label className="field-label">
                Menu items
                <input name="menu" required placeholder="Dal Tadka, Rice, Roti, Paneer Curry" />
              </label>
              <button className="primary-button">Save menu</button>
            </form>
          </section>

          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">DINING COUNTER</p>
                <h2>Record student meal claim</h2>
              </div>
              <ShieldCheck size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={claimMeal}>
              <label className="field-label">
                Meal session
                <select name="mealId" required defaultValue="">
                  <option value="" disabled>
                    Select active meal
                  </option>
                  {meals.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.mealDate} · {m.mealType}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Student enrollment ID
                <input name="enrollmentNo" required placeholder="NIT-2026-0001" />
              </label>
              <button className="primary-button">Verify & claim meal</button>
            </form>
          </section>
        </div>
      )}

      <section className="services-grid" style={{ marginTop: 14 }}>
        {meals.slice(0, 8).map((meal) => {
          const claimed = !canManage && claimedMealIds.has(meal.id)
          return (
            <article className="service-card" key={meal.id}>
              <div className="service-card-icon">
                <UtensilsCrossed size={18} />
              </div>
              <span className={`status-chip ${claimed ? 'status-chip-active' : ''}`}>
                <i />
                {canManage ? meal.mealDate : claimed ? 'Claimed' : 'Available'}
              </span>
              <h3>{meal.mealType}</h3>
              <p>{meal.menu}</p>
              <div className="service-card-foot">
                <span>Date</span>
                <span>{meal.mealDate}</span>
              </div>
            </article>
          )
        })}
      </section>

      <section className="panel directory-panel" style={{ marginTop: 14 }}>
        <div className="directory-toolbar">
          <b>{canManage ? 'Recent meal claims' : 'Your meal claims'}</b>
          <span className="directory-total">{claims.length} claims</span>
        </div>
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                {canManage && <th>Student</th>}
                <th>Meal</th>
                <th>Date</th>
                <th>Claimed at</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((claim) => (
                <tr key={claim.id}>
                  {canManage && (
                    <td>
                      {claim.studentName} ({claim.enrollmentNo})
                    </td>
                  )}
                  <td>{claim.mealType}</td>
                  <td>{claim.mealDate}</td>
                  <td>{new Date(claim.claimedAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {claims.length === 0 && (
            <p className="dialog-note" style={{ padding: 16 }}>
              No meal claims recorded yet.
            </p>
          )}
        </div>
      </section>
    </>
  )
}

export function EventsAndExamsView({ role }: { role: string }) {
  const canManageEvents = role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'EVENT_COORDINATOR'
  const canManageExams =
    role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'EXAM_ADMIN' || role === 'EXAM_SUPERVISOR'
  const isStudent = role === 'STUDENT'

  const [eventsData, setEventsData] = useState<{
    events: { id: string; name: string; description: string; startsAt: string; venue: string; capacity: number; registeredCount: number }[]
    registrations: { id: string; eventId: string; eventName?: string; studentName?: string; enrollmentNo?: string; status: string }[]
  }>({ events: [], registrations: [] })

  const [examsData, setExamsData] = useState<{
    exams: { id: string; title: string; academicTerm: string; departmentName: string | null; semester: number; startsOn: string; endsOn: string }[]
    subjects: { id: string; examId: string; subjectCode: string; subjectName: string; examDate: string; startTime: string; endTime: string; roomNo: string }[]
    registrations: { id: string; examId: string; studentName?: string; enrollmentNo?: string; hallTicketNo: string; seatNumber: string; eligible: boolean }[]
    attendance: { id: string; subjectCode: string; subjectName: string; studentName?: string; enrollmentNo?: string; hallTicketNo: string; status: string; markedAt: string }[]
  }>({ exams: [], subjects: [], registrations: [], attendance: [] })

  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  async function loadAll() {
    const [evRes, exRes] = await Promise.all([fetch('/api/modules/events'), fetch('/api/modules/exams')])
    if (evRes.ok) setEventsData(await evRes.json())
    if (exRes.ok) setExamsData(await exRes.json())
  }

  useEffect(() => {
    void loadAll()
  }, [])

  async function createEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const res = await fetch('/api/modules/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'CREATE_EVENT', ...Object.fromEntries(form.entries()) }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Could not create event.')
      return
    }
    setMsg('Campus event published.')
    e.currentTarget.reset()
    await loadAll()
  }

  async function registerEvent(eventId: string) {
    setErr('')
    setMsg('')
    const res = await fetch('/api/modules/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'REGISTER', eventId }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Registration failed.')
      return
    }
    setMsg('Registered for campus event.')
    await loadAll()
  }

  async function checkInEvent(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const res = await fetch('/api/modules/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'CHECK_IN', ...Object.fromEntries(form.entries()) }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Check-in failed.')
      return
    }
    setMsg(`Checked in ${data.studentName}.`)
    e.currentTarget.reset()
    await loadAll()
  }

  async function createExam(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const startsOn = String(form.get('startsOn') ?? '')
    const res = await fetch('/api/modules/exams', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'CREATE_EXAM',
        title: form.get('title'),
        academicTerm: form.get('academicTerm'),
        departmentCode: form.get('departmentCode'),
        semester: Number(form.get('semester')),
        startsOn,
        endsOn: form.get('endsOn') || startsOn,
        subjects: [
          {
            subjectCode: form.get('subjectCode'),
            subjectName: form.get('subjectName'),
            examDate: startsOn,
            startTime: '09:30',
            endTime: '12:30',
            roomNo: form.get('roomNo') || 'Exam Hall A',
          },
        ],
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Could not create exam.')
      return
    }
    setMsg('Examination and subject schedule created.')
    e.currentTarget.reset()
    await loadAll()
  }

  async function issueHallTickets(examId: string) {
    setErr('')
    setMsg('')
    const res = await fetch('/api/modules/exams', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'ENROLL_STUDENTS', examId }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Could not issue hall tickets.')
      return
    }
    setMsg(`Issued ${data.issuedCount} new hall ticket(s).`)
    await loadAll()
  }

  async function markSubjectAttendance(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErr('')
    setMsg('')
    const form = new FormData(e.currentTarget)
    const res = await fetch('/api/modules/exams', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'MARK_ATTENDANCE', ...Object.fromEntries(form.entries()) }),
    })
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Attendance failed.')
      return
    }
    setMsg(
      `Marked ${data.attendance.status} for ${data.attendance.studentName} (${data.attendance.subjectCode}).`,
    )
    e.currentTarget.reset()
    await loadAll()
  }

  async function downloadTicket(examId: string) {
    setErr('')
    const res = await fetch(`/api/student/exams/${examId}/hall-ticket`)
    const data = await res.json()
    if (!res.ok) {
      setErr(data.error ?? 'Could not fetch hall ticket.')
      return
    }
    downloadHallTicketPdf(data.hallTicket as HallTicketPayload)
  }

  const myEventStatus = new Map(eventsData.registrations.map((r) => [r.eventId, r.status]))
  const myExamRegs = new Map(examsData.registrations.map((r) => [r.examId, r]))

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CAMPUS CALENDAR & ASSESSMENTS</p>
          <h1>
            Events & examinations<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">
            Event passes, QR-verified hall tickets, and subject-wise exam attendance.
          </p>
        </div>
      </div>
      {err && <p className="form-error module-alert">{err}</p>}
      {msg && <p className="form-success module-alert">{msg}</p>}

      {canManageEvents && (
        <div className="module-two-col">
          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">NEW EVENT</p>
                <h2>Publish campus event</h2>
              </div>
              <CalendarDays size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={createEvent}>
              <label className="field-label">
                Event name
                <input name="name" required placeholder="Robotics Hackathon 2026" />
              </label>
              <div className="form-row">
                <label className="field-label">
                  Venue
                  <input name="venue" required placeholder="Main Auditorium" />
                </label>
                <label className="field-label">
                  Capacity
                  <input type="number" name="capacity" min="1" defaultValue="200" required />
                </label>
              </div>
              <label className="field-label">
                Date & time
                <input type="datetime-local" name="startsAt" required />
              </label>
              <label className="field-label">
                Description
                <input name="description" placeholder="Event summary" />
              </label>
              <button className="primary-button">Create event</button>
            </form>
          </section>

          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">EVENT ACCESS</p>
                <h2>Verify & check in attendee</h2>
              </div>
              <Check size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={checkInEvent}>
              <label className="field-label">
                Select event
                <select name="eventId" required defaultValue="">
                  <option value="" disabled>
                    Choose event
                  </option>
                  {eventsData.events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name} ({ev.registeredCount}/{ev.capacity})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Student enrollment ID
                <input name="enrollmentNo" required placeholder="NIT-2026-0001" />
              </label>
              <button className="primary-button">Check in student</button>
            </form>
          </section>
        </div>
      )}

      <section className="panel event-list-panel" style={{ marginTop: 14 }}>
        {eventsData.events.map((event) => {
          const myStatus = myEventStatus.get(event.id)
          return (
            <div className="event-row" key={event.id}>
              <div className="event-date">
                <b>{new Date(event.startsAt).toLocaleDateString('en', { day: '2-digit' })}</b>
                <span>{new Date(event.startsAt).toLocaleDateString('en', { month: 'short' })}</span>
              </div>
              <div className="event-copy">
                <b>{event.name}</b>
                <small>
                  {event.venue} · {event.registeredCount}/{event.capacity} registered
                </small>
              </div>
              {isStudent ? (
                myStatus ? (
                  <span className="status-chip status-chip-active">
                    <i />
                    {myStatus === 'CHECKED_IN' ? 'Checked in' : 'Registered'}
                  </span>
                ) : (
                  <button
                    className="primary-button compact-btn"
                    onClick={() => registerEvent(event.id)}
                  >
                    Register
                  </button>
                )
              ) : (
                <span className="status-chip status-chip-active">
                  <i />
                  {event.registeredCount} registered
                </span>
              )}
            </div>
          )
        })}
        {eventsData.events.length === 0 && (
          <p className="dialog-note" style={{ padding: 14 }}>
            No active events scheduled.
          </p>
        )}
      </section>

      {canManageExams && (
        <div className="module-two-col" style={{ marginTop: 18 }}>
          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">EXAMINATION SETUP</p>
                <h2>Create exam & subject</h2>
              </div>
              <FileCheck2 size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={createExam}>
              <label className="field-label">
                Examination title
                <input name="title" required placeholder="Mid Semester Examination" />
              </label>
              <div className="form-row">
                <label className="field-label">
                  Department
                  <select name="departmentCode" defaultValue="CSE">
                    <option value="CSE">CSE</option>
                    <option value="ECE">ECE</option>
                    <option value="ME">ME</option>
                    <option value="BIZ">BIZ</option>
                  </select>
                </label>
                <label className="field-label">
                  Semester
                  <input type="number" name="semester" min="1" max="12" defaultValue="4" required />
                </label>
              </div>
              <div className="form-row">
                <label className="field-label">
                  Starts on
                  <input type="date" name="startsOn" required />
                </label>
                <label className="field-label">
                  Academic term
                  <input name="academicTerm" defaultValue="Spring 2026" />
                </label>
              </div>
              <div className="form-row">
                <label className="field-label">
                  Subject code
                  <input name="subjectCode" required placeholder="CS405" />
                </label>
                <label className="field-label">
                  Subject name
                  <input name="subjectName" required placeholder="Distributed Systems" />
                </label>
              </div>
              <button className="primary-button">Create exam</button>
            </form>
          </section>

          <section className="panel module-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">INVIGILATION</p>
                <h2>Subject-wise attendance</h2>
              </div>
              <ShieldCheck size={18} className="soft-icon" />
            </div>
            <form className="student-form module-form" onSubmit={markSubjectAttendance}>
              <label className="field-label">
                Examination subject
                <select name="subjectId" required defaultValue="">
                  <option value="" disabled>
                    Select subject
                  </option>
                  {examsData.subjects.map((subj) => (
                    <option key={subj.id} value={subj.id}>
                      {subj.subjectCode} · {subj.subjectName} ({subj.examDate})
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Hall ticket QR token, Hall Ticket No, or Enrollment ID
                <input name="identifier" required placeholder="OC-HT-... or NIT-2026-0001" />
              </label>
              <label className="field-label">
                Attendance status
                <select name="status" defaultValue="PRESENT">
                  <option value="PRESENT">Present</option>
                  <option value="ABSENT">Absent</option>
                </select>
              </label>
              <button className="primary-button">Record attendance</button>
            </form>
          </section>
        </div>
      )}

      <section className="panel directory-panel" style={{ marginTop: 14 }}>
        <div className="directory-toolbar">
          <b>Examinations & hall tickets</b>
          <span className="directory-total">{examsData.exams.length} exams</span>
        </div>
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                <th>Examination</th>
                <th>Department & Sem</th>
                <th>Dates</th>
                <th>Action / Ticket</th>
              </tr>
            </thead>
            <tbody>
              {examsData.exams.map((exam) => {
                const ticket = myExamRegs.get(exam.id)
                return (
                  <tr key={exam.id}>
                    <td>
                      <span className="student-name-cell">
                        <b>{exam.title}</b>
                        <small>{exam.academicTerm}</small>
                      </span>
                    </td>
                    <td>
                      {exam.departmentName ?? 'All'} · Sem {exam.semester}
                    </td>
                    <td>
                      {exam.startsOn} to {exam.endsOn}
                    </td>
                    <td>
                      {canManageExams ? (
                        <button
                          className="secondary-button compact-btn"
                          onClick={() => issueHallTickets(exam.id)}
                        >
                          Issue hall tickets
                        </button>
                      ) : ticket ? (
                        <button
                          className="primary-button compact-btn"
                          onClick={() => downloadTicket(exam.id)}
                        >
                          <Download size={14} /> PDF Hall Ticket ({ticket.seatNumber})
                        </button>
                      ) : (
                        <span className="dialog-note">Not enrolled</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel directory-panel" style={{ marginTop: 14 }}>
        <div className="directory-toolbar">
          <b>Subject-wise examination attendance</b>
          <span className="directory-total">{examsData.attendance.length} records</span>
        </div>
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                <th>Subject</th>
                {canManageExams && <th>Student</th>}
                <th>Hall Ticket</th>
                <th>Status</th>
                <th>Marked at</th>
              </tr>
            </thead>
            <tbody>
              {examsData.attendance.map((att) => (
                <tr key={att.id}>
                  <td>
                    {att.subjectCode} · {att.subjectName}
                  </td>
                  {canManageExams && (
                    <td>
                      {att.studentName} ({att.enrollmentNo})
                    </td>
                  )}
                  <td className="mono-cell">{att.hallTicketNo}</td>
                  <td>
                    <span className={`status-chip ${att.status === 'PRESENT' ? 'status-chip-active' : ''}`}>
                      <i />
                      {att.status}
                    </span>
                  </td>
                  <td>{new Date(att.markedAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {examsData.attendance.length === 0 && (
            <p className="dialog-note" style={{ padding: 16 }}>
              No subject attendance marked yet.
            </p>
          )}
        </div>
      </section>
    </>
  )
}

export function PaymentsView({
  role,
  services,
  onPaid,
}: {
  role: string
  services: ServiceItem[]
  onPaid: () => void
}) {
  const isStudent = role === 'STUDENT'
  const canManage = role === 'ADMIN' || role === 'SUPER_ADMIN' || role === 'ACCOUNTANT'
  const [payments, setPayments] = useState<
    { id: string; studentName?: string; enrollmentNo?: string; serviceName: string; amountCents: number; paymentMethod: string; referenceNo: string; status: string; paidAt: string }[]
  >([])
  const [selectedServiceId, setSelectedServiceId] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('UPI_DEMO')
  const [enrollmentNo, setEnrollmentNo] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [pending, setPending] = useState(false)

  const paidServices = services.filter((s) => s.requiresPayment && s.active)

  async function load() {
    const endpoint = isStudent ? '/api/student/payments' : '/api/admin/payments'
    const res = await fetch(endpoint)
    const data = await res.json()
    if (res.ok) setPayments(data.payments ?? [])
  }

  useEffect(() => {
    void load()
    if (paidServices[0] && !selectedServiceId) {
      setSelectedServiceId(paidServices[0].id)
    }
  }, [role])

  async function payNow(e: React.FormEvent) {
    e.preventDefault()
    setPending(true)
    setErr('')
    setMsg('')
    const endpoint = isStudent ? '/api/student/payments' : '/api/admin/payments'
    const payload = isStudent
      ? { serviceId: selectedServiceId, paymentMethod }
      : { serviceId: selectedServiceId, paymentMethod: 'CAMPUS_DESK', enrollmentNo }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json()
    setPending(false)
    if (!res.ok) {
      setErr(data.error ?? 'Payment failed.')
      return
    }
    setMsg(
      `Payment ${data.payment.referenceNo} confirmed. Service permission automatically activated!`,
    )
    setEnrollmentNo('')
    await load()
    onPaid()
  }

  const chosen = paidServices.find((s) => s.id === selectedServiceId) ?? paidServices[0]

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CAMPUS FEE ENGINE</p>
          <h1>
            Fee payments<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">
            Payments automatically activate the corresponding campus service permissions.
          </p>
        </div>
      </div>
      {err && <p className="form-error module-alert">{err}</p>}
      {msg && <p className="form-success module-alert">{msg}</p>}

      {(isStudent || canManage) && paidServices.length > 0 && (
        <section className="panel module-panel" style={{ maxWidth: 560, marginBottom: 14 }}>
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{isStudent ? 'DEMO CHECKOUT' : 'FINANCE DESK'}</p>
              <h2>{isStudent ? 'Pay & activate campus service' : 'Record student fee payment'}</h2>
            </div>
            <CreditCard size={18} className="soft-icon" />
          </div>
          <form className="student-form module-form" onSubmit={payNow}>
            {canManage && (
              <label className="field-label">
                Student enrollment ID
                <input
                  value={enrollmentNo}
                  onChange={(e) => setEnrollmentNo(e.target.value)}
                  required
                  placeholder="NIT-2026-0001"
                />
              </label>
            )}
            <label className="field-label">
              Service
              <select
                value={chosen?.id ?? ''}
                onChange={(e) => setSelectedServiceId(e.target.value)}
                required
              >
                {paidServices.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — ₹{(s.feeCents / 100).toLocaleString('en-IN')}
                  </option>
                ))}
              </select>
            </label>
            {isStudent && (
              <label className="field-label">
                Payment method
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="UPI_DEMO">UPI (Demo)</option>
                  <option value="CARD_DEMO">Debit / Credit Card (Demo)</option>
                  <option value="NETBANKING_DEMO">NetBanking (Demo)</option>
                </select>
              </label>
            )}
            <button className="primary-button" disabled={pending || !chosen}>
              {pending
                ? 'Processing…'
                : `Pay ₹${chosen ? (chosen.feeCents / 100).toLocaleString('en-IN') : 0} & activate`}
            </button>
          </form>
        </section>
      )}

      <section className="panel directory-panel">
        <div className="directory-toolbar">
          <b>{isStudent ? 'Your payment receipts' : 'Institution fee ledger'}</b>
          <span className="directory-total">{payments.length} transactions</span>
        </div>
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                <th>Reference</th>
                {canManage && <th>Student</th>}
                <th>Service</th>
                <th>Amount</th>
                <th>Method</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="mono-cell">{p.referenceNo}</td>
                  {canManage && (
                    <td>
                      {p.studentName} ({p.enrollmentNo})
                    </td>
                  )}
                  <td>{p.serviceName}</td>
                  <td>₹{(p.amountCents / 100).toLocaleString('en-IN')}</td>
                  <td>{p.paymentMethod}</td>
                  <td>
                    <span className="status-chip status-chip-active">
                      <i />
                      {p.status}
                    </span>
                  </td>
                  <td>{new Date(p.paidAt).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {payments.length === 0 && (
            <p className="dialog-note" style={{ padding: 16 }}>
              No payments recorded yet.
            </p>
          )}
        </div>
      </section>
    </>
  )
}
