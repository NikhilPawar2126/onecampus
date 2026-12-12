'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ArrowUpRight,
  BedDouble,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  CreditCard,
  DoorOpen,
  Fingerprint,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LibraryBig,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  UserCog,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { authClient } from '@/lib/auth-client'
import {
  AddServiceDialog,
  AddStaffDialog,
  AddStudentDialog,
  StudentDetailDialog,
  type StudentSummary,
} from './admin-dialogs'
import {
  EventsAndExamsView,
  HostelView,
  LibraryView,
  MessView,
  PaymentsView,
  StaffDirectoryView,
  type ServiceItem,
  type StaffMember,
} from './module-views'

type Role =
  | 'ADMIN'
  | 'SUPER_ADMIN'
  | 'STUDENT'
  | 'SECURITY_GUARD'
  | 'HOSTEL_WARDEN'
  | 'LIBRARIAN'
  | 'MESS_MANAGER'
  | 'EVENT_COORDINATOR'
  | 'EXAM_ADMIN'
  | 'EXAM_SUPERVISOR'
  | 'ACCOUNTANT'

type Event = {
  id: string
  name: string
  description?: string
  startsAt: string
  venue: string
  capacity: number
}
type Metric = {
  totalStudents: number
  activeStudents: number
  staffCount: number
  activeServices: number
  entriesToday: number
  exitsToday: number
  insideCampus: number
  upcomingEvents: number
}
type Activity = {
  id: string
  student: string
  enrollment: string
  service: string
  eventType: string
  result: string
  createdAt: string
}
type ChartPoint = { day: string; entries: number; exits: number }

export type PortalData = {
  role: Role
  institution: string
  name: string
  email: string
  student: StudentSummary | null
  students: StudentSummary[]
  staff: StaffMember[]
  services: ServiceItem[]
  events: Event[]
  metric: Metric
  activity: Activity[]
  chart: ChartPoint[]
}

const staffLabels: Record<Role, string> = {
  ADMIN: 'Administrator',
  SUPER_ADMIN: 'Super admin',
  STUDENT: 'Student',
  SECURITY_GUARD: 'Security staff',
  HOSTEL_WARDEN: 'Hostel warden',
  LIBRARIAN: 'Librarian',
  MESS_MANAGER: 'Mess manager',
  EVENT_COORDINATOR: 'Event coordinator',
  EXAM_ADMIN: 'Exam admin',
  EXAM_SUPERVISOR: 'Exam supervisor',
  ACCOUNTANT: 'Accountant',
}

export function Portal({ data }: { data: PortalData }) {
  const router = useRouter()
  const [section, setSection] = useState('Overview')
  const [search, setSearch] = useState('')
  const [addStudentOpen, setAddStudentOpen] = useState(false)
  const [addServiceOpen, setAddServiceOpen] = useState(false)
  const [addStaffOpen, setAddStaffOpen] = useState(false)
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null)
  const [mobileNav, setMobileNav] = useState(false)

  const isAdmin = data.role === 'ADMIN' || data.role === 'SUPER_ADMIN'
  const isStudent = data.role === 'STUDENT'

  const navItems = useMemo(() => {
    const items = [{ name: 'Overview', icon: LayoutDashboard }]
    if (isAdmin) {
      items.push({ name: 'Students', icon: Users })
      items.push({ name: 'Staff & roles', icon: UserCog })
    }
    items.push({ name: 'Campus services', icon: LibraryBig })
    if (isAdmin || data.role === 'SECURITY_GUARD') {
      items.push({ name: 'Gate management', icon: DoorOpen })
    }
    if (isAdmin || isStudent || data.role === 'HOSTEL_WARDEN') {
      items.push({ name: 'Hostel', icon: BedDouble })
    }
    if (isAdmin || isStudent || data.role === 'LIBRARIAN') {
      items.push({ name: 'Library', icon: BookOpen })
    }
    if (isAdmin || isStudent || data.role === 'MESS_MANAGER') {
      items.push({ name: 'Mess', icon: UtensilsCrossed })
    }
    items.push({ name: 'Events & exams', icon: CalendarDays })
    if (isAdmin || isStudent || data.role === 'ACCOUNTANT') {
      items.push({ name: 'Payments', icon: CreditCard })
    }
    return items
  }, [isAdmin, isStudent, data.role])

  const visibleStudents = useMemo(
    () =>
      data.students.filter((student) =>
        `${student.fullName} ${student.enrollmentNo} ${student.department} ${student.email}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    [data.students, search],
  )

  const selectedStudent = useMemo(
    () => data.students.find((s) => s.id === selectedStudentId) ?? null,
    [data.students, selectedStudentId],
  )

  async function logout() {
    await authClient.signOut()
    router.replace('/sign-in')
    router.refresh()
  }

  return (
    <div className="portal-layout">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark">
            <Fingerprint size={21} />
          </span>
          <span className="brand-word">onecampus</span>
          <button
            className="icon-button mobile-close"
            onClick={() => setMobileNav(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>
        <div className="campus-switch">
          <span className="campus-avatar">N</span>
          <span className="campus-copy">
            <b>{data.institution}</b>
            <small>Campus workspace</small>
          </span>
          <ChevronDown size={15} />
        </div>
        <p className="side-label">WORKSPACE</p>
        <nav className="side-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <button
              key={item.name}
              className={`side-link ${section === item.name ? 'active' : ''}`}
              onClick={() => {
                setSection(item.name)
                setMobileNav(false)
              }}
            >
              <item.icon size={18} strokeWidth={1.8} />
              <span>{item.name}</span>
              {item.name === 'Students' && isAdmin && (
                <span className="nav-count">{data.metric.totalStudents}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-help">
          <span className="help-icon">
            <CircleHelp size={17} />
          </span>
          <div>
            <b>Need a hand?</b>
            <small>Visit the help centre</small>
          </div>
          <ArrowUpRight size={15} />
        </div>
        <button className="side-link settings-link" onClick={() => setSection('Settings')}>
          <Settings2 size={18} />
          <span>Settings</span>
        </button>
        <div className="profile-row">
          <div className="profile-avatar">{data.name.slice(0, 1).toUpperCase()}</div>
          <div className="profile-copy">
            <b>{data.name}</b>
            <small>{staffLabels[data.role]}</small>
          </div>
          <button className="icon-button" aria-label="Sign out" onClick={logout}>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      {mobileNav && (
        <button
          className="nav-scrim"
          aria-label="Close navigation"
          onClick={() => setMobileNav(false)}
        />
      )}
      <main className="portal-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button menu-button"
              aria-label="Open navigation"
              onClick={() => setMobileNav(true)}
            >
              <Menu size={20} />
            </button>
            <div className="breadcrumb">
              <span>Workspace</span>
              <span className="crumb-slash">/</span>
              <b>{section}</b>
            </div>
          </div>
          <div className="topbar-actions">
            <span className="live-pill">
              <span /> All systems normal
            </span>
            <button className="icon-button notification-button" aria-label="Notifications">
              <Bell size={19} />
              <i />
            </button>
            <span className="topbar-divider" />
            <div className="topbar-user">
              <span className="profile-avatar small-avatar">
                {data.name.slice(0, 1).toUpperCase()}
              </span>
              <span>{data.name}</span>
              <ChevronDown size={14} />
            </div>
          </div>
        </header>
        <div className="content-wrap">
          {section === 'Overview' &&
            (isAdmin ? (
              <AdminOverview
                data={data}
                onAdd={() => setAddStudentOpen(true)}
                onServices={() => setSection('Campus services')}
              />
            ) : isStudent ? (
              <StudentOverview
                data={data}
                onLinked={() => router.refresh()}
                onPay={() => setSection('Payments')}
              />
            ) : (
              <StaffOverview data={data} />
            ))}
          {section === 'Students' &&
            (isAdmin ? (
              <StudentsView
                students={visibleStudents}
                search={search}
                onSearch={setSearch}
                onAdd={() => setAddStudentOpen(true)}
                onManage={(student) => setSelectedStudentId(student.id)}
              />
            ) : (
              <RestrictedPanel
                title="Student directory"
                detail="This area is available to campus administrators."
              />
            ))}
          {section === 'Staff & roles' &&
            (isAdmin ? (
              <StaffDirectoryView
                staff={data.staff}
                isSuperAdmin={data.role === 'SUPER_ADMIN'}
                onAddStaff={() => setAddStaffOpen(true)}
                onRefresh={() => router.refresh()}
              />
            ) : (
              <RestrictedPanel
                title="Staff management"
                detail="This area is available to campus administrators."
              />
            ))}
          {section === 'Campus services' && (
            <ServicesView
              services={data.services}
              isAdmin={isAdmin}
              isStudent={isStudent}
              onNewService={() => setAddServiceOpen(true)}
              onPay={() => setSection('Payments')}
              onRefresh={() => router.refresh()}
            />
          )}
          {section === 'Gate management' &&
            (isAdmin || data.role === 'SECURITY_GUARD' ? (
              <GateView activity={data.activity} />
            ) : (
              <RestrictedPanel
                title="Gate management"
                detail="Gate records are only available to authorized campus staff."
              />
            ))}
          {section === 'Hostel' && <HostelView role={data.role} />}
          {section === 'Library' && <LibraryView role={data.role} />}
          {section === 'Mess' && <MessView role={data.role} />}
          {section === 'Events & exams' && <EventsAndExamsView role={data.role} />}
          {section === 'Payments' && (
            <PaymentsView
              role={data.role}
              services={data.services}
              onPaid={() => router.refresh()}
            />
          )}
          {section === 'Settings' && (
            <SettingsView
              name={data.name}
              email={data.email}
              role={staffLabels[data.role]}
              institution={data.institution}
            />
          )}
        </div>
        <nav className="bottom-nav" aria-label="Mobile navigation">
          {navItems.slice(0, 4).map((item) => (
            <button
              key={item.name}
              className={section === item.name ? 'bottom-link selected' : 'bottom-link'}
              onClick={() => setSection(item.name)}
            >
              <item.icon size={18} />
              <span>
                {item.name === 'Campus services'
                  ? 'Services'
                  : item.name === 'Gate management'
                    ? 'Gate'
                    : item.name}
              </span>
            </button>
          ))}
        </nav>
      </main>
      {addStudentOpen && (
        <AddStudentDialog
          onClose={() => setAddStudentOpen(false)}
          onCreated={() => {
            setAddStudentOpen(false)
            router.refresh()
          }}
        />
      )}
      {addServiceOpen && (
        <AddServiceDialog
          onClose={() => setAddServiceOpen(false)}
          onCreated={() => {
            setAddServiceOpen(false)
            router.refresh()
          }}
        />
      )}
      {addStaffOpen && (
        <AddStaffDialog
          isSuperAdmin={data.role === 'SUPER_ADMIN'}
          onClose={() => setAddStaffOpen(false)}
          onCreated={() => {
            setAddStaffOpen(false)
            router.refresh()
          }}
        />
      )}
      {selectedStudent && (
        <StudentDetailDialog
          student={selectedStudent}
          onClose={() => setSelectedStudentId(null)}
          onUpdated={() => router.refresh()}
        />
      )}
    </div>
  )
}

function AdminOverview({
  data,
  onAdd,
  onServices,
}: {
  data: PortalData
  onAdd: () => void
  onServices: () => void
}) {
  const stats = [
    {
      label: 'Registered students',
      value: data.metric.totalStudents,
      sub: `${data.metric.activeStudents} active identities`,
      icon: GraduationCap,
      trend: 'verified roster',
    },
    {
      label: 'Campus staff',
      value: data.metric.staffCount,
      sub: 'Role-managed access',
      icon: ShieldCheck,
      trend: 'secure access',
    },
    {
      label: 'Active services',
      value: data.metric.activeServices,
      sub: 'Connected to one identity',
      icon: LibraryBig,
      trend: 'permission engine',
    },
    {
      label: 'Inside campus',
      value: data.metric.insideCampus,
      sub: `${data.metric.entriesToday} entries today`,
      icon: DoorOpen,
      trend: `${data.metric.exitsToday} exits today`,
    },
  ]
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CAMPUS OVERVIEW</p>
          <h1>
            Good morning, {data.name.split(' ')[0]}
            <span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">
            Here&apos;s what&apos;s happening at {data.institution} today.
          </p>
        </div>
        <button className="primary-button" onClick={onAdd}>
          <Plus size={17} /> Add student
        </button>
      </div>
      <section className="metric-grid" aria-label="Campus statistics">
        {stats.map((stat, index) => (
          <article className={`metric-card metric-${index + 1}`} key={stat.label}>
            <div className="metric-top">
              <span>{stat.label}</span>
              <span className="metric-icon">
                <stat.icon size={18} />
              </span>
            </div>
            <div className="metric-value">{stat.value.toLocaleString()}</div>
            <div className="metric-foot">
              <span className="metric-note">
                <i />
                {stat.sub}
              </span>
              <span className="metric-trend">{stat.trend}</span>
            </div>
          </article>
        ))}
      </section>
      <div className="dashboard-grid">
        <section className="panel traffic-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">CAMPUS MOVEMENT</p>
              <h2>Entry & exit activity</h2>
            </div>
            <button className="period-button">
              Last 7 days <ChevronDown size={14} />
            </button>
          </div>
          <div className="chart-legend">
            <span>
              <i className="legend-entry" /> Entries
            </span>
            <span>
              <i className="legend-exit" /> Exits
            </span>
            <span className="chart-total">
              {data.metric.entriesToday + data.metric.exitsToday} <small>today</small>
            </span>
          </div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.chart} margin={{ top: 12, right: 8, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="entryFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3978F6" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="#3978F6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#d9e2ee" strokeDasharray="4 6" />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#718096', fontSize: 11 }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#718096', fontSize: 11 }}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 14,
                    border: 'none',
                    boxShadow: '0 8px 24px #17243d1a',
                    background: '#fff',
                    color: '#17243D',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="entries"
                  name="Entries"
                  stroke="#3978F6"
                  strokeWidth={2.5}
                  fill="url(#entryFill)"
                />
                <Area
                  type="monotone"
                  dataKey="exits"
                  name="Exits"
                  stroke="#83B8FF"
                  strokeWidth={2}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-caption">
            <span>Activity is updated as staff confirm access.</span>
            <span className="caption-status">
              <span /> Live data
            </span>
          </div>
        </section>
        <section className="panel service-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">CONNECTED SERVICES</p>
              <h2>Service access</h2>
            </div>
            <button className="text-button" onClick={onServices}>
              View all <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="service-summary">
            <div className="service-ring">
              <div>
                <b>{data.metric.activeServices}</b>
                <small>active</small>
              </div>
            </div>
            <div className="service-legend">
              <span>
                <i className="legend-active" />
                Operational <b>{data.metric.activeServices}</b>
              </span>
              <span>
                <i className="legend-neutral" />
                Upcoming <b>{data.metric.upcomingEvents}</b>
              </span>
            </div>
          </div>
          <div className="service-mini-list">
            {data.services.slice(0, 4).map((service) => (
              <div className="service-mini" key={service.id}>
                <span className="service-mini-icon">
                  <BookOpen size={16} />
                </span>
                <span>{service.name}</span>
                <span className={service.active ? 'status-label active-status' : 'status-label'}>
                  {service.active ? 'Active' : 'Paused'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
      <div className="lower-grid">
        <section className="panel activity-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">RECENT VERIFICATIONS</p>
              <h2>Access activity</h2>
            </div>
            <span className="live-badge">
              <span /> Live
            </span>
          </div>
          <ActivityList activity={data.activity} />
        </section>
        <section className="panel event-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">ON THE CALENDAR</p>
              <h2>Upcoming events</h2>
            </div>
            <CalendarDays size={18} className="soft-icon" />
          </div>
          {data.events.length ? (
            data.events.slice(0, 2).map((event) => (
              <div className="event-row" key={event.id}>
                <div className="event-date">
                  <b>{new Date(event.startsAt).toLocaleDateString('en', { day: '2-digit' })}</b>
                  <span>{new Date(event.startsAt).toLocaleDateString('en', { month: 'short' })}</span>
                </div>
                <div className="event-copy">
                  <b>{event.name}</b>
                  <small>
                    {event.venue} · {event.capacity} places
                  </small>
                </div>
                <ArrowUpRight size={16} />
              </div>
            ))
          ) : (
            <EmptyState text="No upcoming events" />
          )}
        </section>
      </div>
    </>
  )
}

function StudentsView({
  students,
  search,
  onSearch,
  onAdd,
  onManage,
}: {
  students: StudentSummary[]
  search: string
  onSearch: (value: string) => void
  onAdd: () => void
  onManage: (student: StudentSummary) => void
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">IDENTITY DIRECTORY</p>
          <h1>
            Students<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">Manage permanent identities, photos, and service eligibility.</p>
        </div>
        <button className="primary-button" onClick={onAdd}>
          <Plus size={17} /> Add student
        </button>
      </div>
      <section className="panel directory-panel">
        <div className="directory-toolbar">
          <div className="search-box">
            <Search size={17} />
            <input
              value={search}
              onChange={(event) => onSearch(event.target.value)}
              placeholder="Search name, ID or department"
              aria-label="Search students"
            />
          </div>
          <span className="directory-total">{students.length} records</span>
        </div>
        <div className="table-scroll">
          <table className="student-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Enrollment ID</th>
                <th>Department</th>
                <th>Account link</th>
                <th>Status</th>
                <th>Permissions</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student, index) => (
                <tr key={student.id}>
                  <td>
                    {student.photoUrl ? (
                      <img
                        src={student.photoUrl}
                        alt={student.fullName}
                        className="table-photo-avatar"
                      />
                    ) : (
                      <span className={`table-avatar avatar-${index % 4}`}>
                        {student.fullName
                          .split(' ')
                          .map((part) => part[0])
                          .join('')
                          .slice(0, 2)}
                      </span>
                    )}
                    <span className="student-name-cell">
                      <b>{student.fullName}</b>
                      <small>{student.email}</small>
                    </span>
                  </td>
                  <td className="mono-cell">{student.enrollmentNo}</td>
                  <td>
                    {student.department} · Sem {student.semester}
                  </td>
                  <td>
                    <span className={`status-chip ${student.linked ? 'status-chip-active' : ''}`}>
                      <i />
                      {student.linked ? 'Linked' : `Code: ${student.linkCode ?? 'Pending'}`}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`status-chip ${
                        student.status === 'ACTIVE' ? 'status-chip-active' : ''
                      }`}
                    >
                      <i />
                      {student.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <button
                      className="secondary-button compact-btn"
                      onClick={() => onManage(student)}
                    >
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {students.length === 0 && <EmptyState text="No students match your search." />}
        </div>
      </section>
    </>
  )
}

function ServicesView({
  services,
  isAdmin,
  isStudent,
  onNewService,
  onPay,
  onRefresh,
}: {
  services: ServiceItem[]
  isAdmin: boolean
  isStudent: boolean
  onNewService: () => void
  onPay: () => void
  onRefresh: () => void
}) {
  const [busyId, setBusyId] = useState<string | null>(null)

  async function toggleService(service: ServiceItem) {
    setBusyId(service.id)
    await fetch(`/api/admin/services/${service.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ active: !service.active }),
    })
    setBusyId(null)
    onRefresh()
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ONE IDENTITY, MANY PERMISSIONS</p>
          <h1>
            Campus services<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">
            {isStudent
              ? 'Your real-time eligibility across every campus destination.'
              : 'One permission engine connects every campus destination.'}
          </p>
        </div>
        {isAdmin && (
          <button className="primary-button" onClick={onNewService}>
            <Plus size={17} /> New service
          </button>
        )}
      </div>
      <section className="services-grid">
        {services.map((service, i) => {
          const status = isStudent ? service.studentStatus ?? 'INACTIVE' : service.active ? 'ACTIVE' : 'PAUSED'
          const isOk = status === 'ACTIVE'
          const isExpired = status === 'EXPIRED'
          return (
            <article className="service-card" key={service.id}>
              <div className={`service-card-icon service-icon-${i % 4}`}>
                <BookOpen size={20} />
              </div>
              <span
                className={`status-chip ${
                  isOk ? 'status-chip-active' : isExpired ? 'status-chip-warn' : ''
                }`}
              >
                <i />
                {isStudent
                  ? status === 'ACTIVE'
                    ? 'Active'
                    : status === 'EXPIRED'
                      ? 'Expired'
                      : 'Inactive'
                  : service.active
                    ? 'Active'
                    : 'Paused'}
              </span>
              <h3>{service.name}</h3>
              <p>{service.description}</p>
              <div className="service-card-foot">
                <span>
                  {service.category}
                  {isStudent && service.validUntil
                    ? ` · Until ${new Date(service.validUntil).toLocaleDateString()}`
                    : ''}
                </span>
                {isAdmin ? (
                  <button
                    className="text-button"
                    disabled={busyId === service.id}
                    onClick={() => toggleService(service)}
                  >
                    {service.active ? 'Pause' : 'Enable'}
                  </button>
                ) : isStudent && service.requiresPayment && !isOk ? (
                  <button className="text-button" onClick={onPay}>
                    Pay ₹{(service.feeCents / 100).toLocaleString('en-IN')}
                  </button>
                ) : (
                  <span>
                    {service.requiresPayment
                      ? `₹${(service.feeCents / 100).toLocaleString('en-IN')}`
                      : 'Included'}
                  </span>
                )}
              </div>
            </article>
          )
        })}
      </section>
    </>
  )
}

function GateView({ activity }: { activity: Activity[] }) {
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">SECURE CAMPUS ACCESS</p>
          <h1>
            Gate management<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">
            Staff confirmation records and duplicate-protected entry/exit movement.
          </p>
        </div>
        <a href="/staff/scan" className="primary-button">
          <Fingerprint size={17} /> Open scanner
        </a>
      </div>
      <section className="panel gate-summary">
        <div className="gate-mark">
          <DoorOpen size={26} />
        </div>
        <div className="gate-intro">
          <h2>Identity-first entry</h2>
          <p>
            Scan a student&apos;s rotating QR, check their official photograph, then confirm entry or
            exit. Duplicate entries while inside campus are automatically blocked.
          </p>
        </div>
        <div className="gate-count">
          <b>{activity.length}</b>
          <span>recent records</span>
        </div>
      </section>
      <section className="panel activity-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">AUDIT TRAIL</p>
            <h2>Recent access log</h2>
          </div>
        </div>
        <ActivityList activity={activity} />
      </section>
    </>
  )
}

function StudentOverview({
  data,
  onLinked,
  onPay,
}: {
  data: PortalData
  onLinked: () => void
  onPay: () => void
}) {
  const [enrollmentNo, setEnrollmentNo] = useState('')
  const [linkCode, setLinkCode] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function claimStudentRecord(event: React.FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const res = await fetch('/api/student/link', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enrollmentNo, linkCode }),
    })
    const body = await res.json()
    setPending(false)
    if (!res.ok) {
      setError(body.error ?? 'Could not link student record.')
      return
    }
    onLinked()
  }

  if (!data.student) {
    return (
      <section className="student-pending panel">
        <span className="pending-icon">
          <ShieldCheck size={26} />
        </span>
        <p className="eyebrow">CAMPUS IDENTITY</p>
        <h1>
          Your account is ready.
          <br />
          Your student record is pending.
        </h1>
        <p>
          Your institution will link this account ({data.email}) to your official enrollment record.
          If your administrator gave you an Enrollment ID and Verification Code, link it below:
        </p>
        <form className="student-form link-claim-form" onSubmit={claimStudentRecord}>
          <div className="form-row">
            <label className="field-label">
              Enrollment ID
              <input
                value={enrollmentNo}
                onChange={(e) => setEnrollmentNo(e.target.value)}
                placeholder="NIT-2026-0001"
                required
              />
            </label>
            <label className="field-label">
              Verification code
              <input
                value={linkCode}
                onChange={(e) => setLinkCode(e.target.value)}
                placeholder="8-character code"
                required
              />
            </label>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button" disabled={pending}>
            <KeyRound size={16} /> {pending ? 'Verifying…' : 'Link student record'}
          </button>
        </form>
        <div className="identity-steps" style={{ marginTop: 18 }}>
          <span className="step-complete">
            <Check size={15} /> Account secured
          </span>
          <span className="step-line" />
          <span className="step-waiting">
            <span /> Campus record link
          </span>
        </div>
      </section>
    )
  }

  const activeCount = data.services.filter((s) => s.studentStatus === 'ACTIVE').length

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR CAMPUS, CONNECTED</p>
          <h1>
            Hello, {data.student.fullName.split(' ')[0]}
            <span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">
            Your identity, services and campus updates—all in one place.
          </p>
        </div>
        <a href="/student/id" className="primary-button">
          <Fingerprint size={17} /> Digital ID
        </a>
      </div>
      <div className="student-home-grid">
        <section className="digital-card">
          <div className="digital-card-top">
            <span className="digital-logo">
              <Fingerprint size={21} />
            </span>
            <span>
              ONECAMPUS <small>STUDENT IDENTITY</small>
            </span>
            <span className="card-chip">
              <i /> {data.student.status}
            </span>
          </div>
          <div className="digital-card-student">
            {data.student.photoUrl ? (
              <img
                src={data.student.photoUrl}
                alt={data.student.fullName}
                className="student-photo-card"
              />
            ) : (
              <div className="student-monogram">
                {data.student.fullName
                  .split(' ')
                  .map((part) => part[0])
                  .join('')
                  .slice(0, 2)}
              </div>
            )}
            <div>
              <p>STUDENT</p>
              <h2>{data.student.fullName}</h2>
              <span>
                {data.student.department} · {data.student.course}
              </span>
            </div>
          </div>
          <div className="digital-card-bottom">
            <span>
              <small>ENROLLMENT</small>
              <b>{data.student.enrollmentNo}</b>
            </span>
            <span>
              <small>SEMESTER</small>
              <b>{data.student.semester}</b>
            </span>
            <span>
              <small>ACTIVE SERVICES</small>
              <b>
                {activeCount}/{data.services.length}
              </b>
            </span>
          </div>
        </section>

        <section className="panel student-services">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">YOUR PERMISSIONS</p>
              <h2>Campus services</h2>
            </div>
            <span className="permission-count">
              {activeCount}/{data.services.length}
            </span>
          </div>
          {data.services.map((service, i) => {
            const st = service.studentStatus ?? 'INACTIVE'
            return (
              <div className="service-mini" key={service.id}>
                <span className={`service-mini-icon service-icon-${i % 4}`}>
                  <BookOpen size={16} />
                </span>
                <span>{service.name}</span>
                {st === 'ACTIVE' ? (
                  <span className="status-label active-status">Active</span>
                ) : service.requiresPayment ? (
                  <button className="text-button" style={{ marginLeft: 'auto' }} onClick={onPay}>
                    {st === 'EXPIRED' ? 'Renew' : 'Pay & Activate'}
                  </button>
                ) : (
                  <span className="status-label">
                    {st === 'EXPIRED' ? 'Expired' : 'Inactive'}
                  </span>
                )}
              </div>
            )
          })}
        </section>
      </div>
      <section className="panel activity-panel" style={{ marginTop: 15 }}>
        <div className="panel-heading">
          <div>
            <p className="eyebrow">YOUR ACCESS HISTORY</p>
            <h2>Recent verifications</h2>
          </div>
        </div>
        <ActivityList activity={data.activity} />
      </section>
    </>
  )
}

function StaffOverview({ data }: { data: PortalData }) {
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">STAFF VERIFICATION PORTAL</p>
          <h1>
            Welcome, {data.name.split(' ')[0]}
            <span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">
            Your {staffLabels[data.role].toLowerCase()} workspace is ready.
          </p>
        </div>
        <a href="/staff/scan" className="primary-button">
          <Fingerprint size={17} /> Start verification
        </a>
      </div>
      <section className="panel gate-summary">
        <div className="gate-mark">
          <ShieldCheck size={26} />
        </div>
        <div className="gate-intro">
          <h2>Assigned role: {staffLabels[data.role]}</h2>
          <p>
            Verification capabilities follow your institution-assigned role. Student records and
            official photos are only shown after scanning an authorized service QR.
          </p>
        </div>
        <div className="gate-count">
          <b>{data.metric.entriesToday}</b>
          <span>your entries today</span>
        </div>
      </section>
      <section className="panel activity-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">YOUR RECENT ACTIVITY</p>
            <h2>Verifications recorded by you</h2>
          </div>
        </div>
        <ActivityList activity={data.activity} />
      </section>
    </>
  )
}

function ActivityList({ activity }: { activity: Activity[] }) {
  if (!activity.length) return <EmptyState text="No access verifications recorded yet." />
  return (
    <div className="activity-list">
      {activity.map((item) => (
        <div className="activity-row" key={item.id}>
          <span className="activity-icon">
            <DoorOpen size={16} />
          </span>
          <span className="activity-student">
            <b>{item.student}</b>
            <small>
              {item.enrollment} · {item.service}
            </small>
          </span>
          <span
            className={`activity-result ${
              item.result === 'ACCESS_CONFIRMED' ? 'result-ok' : ''
            }`}
          >
            <i />
            {item.result === 'ACCESS_CONFIRMED' ? 'Recorded' : item.result}
          </span>
          <span className="activity-type">{item.eventType}</span>
          <time>
            {new Date(item.createdAt).toLocaleTimeString('en', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </time>
        </div>
      ))}
    </div>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="empty-state">
      <span>
        <Fingerprint size={20} />
      </span>
      <p>{text}</p>
    </div>
  )
}

function RestrictedPanel({ title, detail }: { title: string; detail: string }) {
  return (
    <section className="panel restricted-panel">
      <span className="pending-icon">
        <ShieldCheck size={24} />
      </span>
      <h1>{title}</h1>
      <p>{detail}</p>
    </section>
  )
}

function SettingsView({
  name,
  email,
  role,
  institution,
}: {
  name: string
  email: string
  role: string
  institution: string
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR ACCOUNT</p>
          <h1>
            Settings<span className="heading-dot">.</span>
          </h1>
          <p className="page-subtitle">Profile details and access information.</p>
        </div>
      </div>
      <section className="panel settings-panel">
        <div className="settings-profile">
          <span className="profile-avatar settings-avatar">
            {name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <h2>{name}</h2>
            <p>{email}</p>
          </div>
        </div>
        <div className="settings-row">
          <span>Access role</span>
          <b>{role}</b>
        </div>
        <div className="settings-row">
          <span>Institution</span>
          <b>{institution}</b>
        </div>
        <div className="settings-row">
          <span>Sign-in method</span>
          <b>Email and password</b>
        </div>
      </section>
    </>
  )
}
