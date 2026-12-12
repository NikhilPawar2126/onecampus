import { and, eq } from 'drizzle-orm'
import type { PgDatabase } from 'drizzle-orm/pg-core'
import * as schema from './schema'

export const DEFAULT_INSTITUTION_SLUG = 'northstar-institute'
export const DEFAULT_INSTITUTION_NAME = 'Northstar Institute of Technology'

export const DEFAULT_DEPARTMENTS = [
  { code: 'CSE', name: 'Computer Science' },
  { code: 'ECE', name: 'Electronics & Communication' },
  { code: 'ME', name: 'Mechanical Engineering' },
  { code: 'BIZ', name: 'Business & Design' },
] as const

export const DEFAULT_SERVICES = [
  {
    name: 'College Entry',
    description: 'Main campus gate entry and exit identity checkpoint.',
    category: 'Gate',
    active: true,
    requiresPayment: false,
    feeCents: 0,
    allowedRoles: ['SECURITY_GUARD'],
    trackPresence: true,
  },
  {
    name: 'Library',
    description: 'Central library access, reading rooms, and book issue privileges.',
    category: 'Academic',
    active: true,
    requiresPayment: false,
    feeCents: 0,
    allowedRoles: ['LIBRARIAN'],
    trackPresence: false,
  },
  {
    name: 'Computer Lab',
    description: 'High-performance computing labs and examination workstations.',
    category: 'Academic',
    active: true,
    requiresPayment: false,
    feeCents: 0,
    allowedRoles: ['EXAM_ADMIN', 'EXAM_SUPERVISOR'],
    trackPresence: false,
  },
  {
    name: 'Hostel',
    description: 'Residential hostel wing access and room allocation verification.',
    category: 'Residential',
    active: true,
    requiresPayment: true,
    feeCents: 2500000,
    allowedRoles: ['HOSTEL_WARDEN', 'ACCOUNTANT'],
    trackPresence: false,
  },
  {
    name: 'Mess',
    description: 'Daily dining hall meals and meal claim tracking.',
    category: 'Dining',
    active: true,
    requiresPayment: true,
    feeCents: 1200000,
    allowedRoles: ['MESS_MANAGER', 'ACCOUNTANT'],
    trackPresence: false,
  },
  {
    name: 'Gym',
    description: 'Campus fitness centre and indoor athletic complex.',
    category: 'Wellness',
    active: true,
    requiresPayment: true,
    feeCents: 300000,
    allowedRoles: ['ACCOUNTANT', 'SECURITY_GUARD'],
    trackPresence: false,
  },
  {
    name: 'Tech Expo',
    description: 'Annual technology showcase, workshops, and keynote auditorium.',
    category: 'Events',
    active: true,
    requiresPayment: false,
    feeCents: 0,
    allowedRoles: ['EVENT_COORDINATOR'],
    trackPresence: false,
  },
  {
    name: 'Exam Hall',
    description: 'Examination hall entry verification and subject attendance.',
    category: 'Examinations',
    active: true,
    requiresPayment: false,
    feeCents: 0,
    allowedRoles: ['EXAM_ADMIN', 'EXAM_SUPERVISOR'],
    trackPresence: false,
  },
] as const

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function seedDatabase(db: PgDatabase<any, typeof schema>) {
  // 1. Default institution
  let [institution] = await db
    .select()
    .from(schema.institutions)
    .where(eq(schema.institutions.slug, DEFAULT_INSTITUTION_SLUG))
    .limit(1)

  if (!institution) {
    ;[institution] = await db
      .insert(schema.institutions)
      .values({
        name: DEFAULT_INSTITUTION_NAME,
        slug: DEFAULT_INSTITUTION_SLUG,
      })
      .returning()
  }

  // 2. Departments
  const departmentMap = new Map<string, string>()
  for (const dept of DEFAULT_DEPARTMENTS) {
    await db
      .insert(schema.departments)
      .values({
        institutionId: institution.id,
        code: dept.code,
        name: dept.name,
      })
      .onConflictDoNothing()

    const [row] = await db
      .select()
      .from(schema.departments)
      .where(and(eq(schema.departments.institutionId, institution.id), eq(schema.departments.code, dept.code)))
      .limit(1)
    if (row) departmentMap.set(dept.code, row.id)
  }

  // 3. Core campus services
  for (const svc of DEFAULT_SERVICES) {
    await db
      .insert(schema.services)
      .values({
        institutionId: institution.id,
        name: svc.name,
        description: svc.description,
        category: svc.category,
        active: svc.active,
        requiresPayment: svc.requiresPayment,
        feeCents: svc.feeCents,
        allowedRoles: [...svc.allowedRoles],
        trackPresence: svc.trackPresence,
      })
      .onConflictDoNothing()
  }

  // 4. Upcoming campus events (seed only if none exist)
  const existingEvents = await db
    .select({ id: schema.campusEvents.id })
    .from(schema.campusEvents)
    .where(eq(schema.campusEvents.institutionId, institution.id))
    .limit(1)

  if (!existingEvents.length) {
    const now = Date.now()
    await db.insert(schema.campusEvents).values([
      {
        institutionId: institution.id,
        name: 'Annual Tech Expo 2026',
        description: 'Student innovation exhibits, live robotics demos, and product pitches.',
        startsAt: new Date(now + 5 * 24 * 60 * 60 * 1000),
        venue: 'Innovation Atrium',
        capacity: 300,
        active: true,
      },
      {
        institutionId: institution.id,
        name: 'AI & Systems Symposium',
        description: 'Industry keynote on distributed systems and applied machine intelligence.',
        startsAt: new Date(now + 12 * 24 * 60 * 60 * 1000),
        venue: 'Main Auditorium',
        capacity: 220,
        active: true,
      },
      {
        institutionId: institution.id,
        name: 'Spring Engineering Career Fair',
        description: 'On-campus recruitment and portfolio review with partner engineering teams.',
        startsAt: new Date(now + 20 * 24 * 60 * 60 * 1000),
        venue: 'Northstar Convention Hall',
        capacity: 400,
        active: true,
      },
    ])
  }

  // 5. Hostel rooms
  const defaultRooms = [
    { blockName: 'Block A', roomNumber: '101', capacity: 2, monthlyFeeCents: 450000 },
    { blockName: 'Block A', roomNumber: '102', capacity: 2, monthlyFeeCents: 450000 },
    { blockName: 'Block B', roomNumber: '201', capacity: 3, monthlyFeeCents: 380000 },
  ]
  for (const room of defaultRooms) {
    await db
      .insert(schema.hostelRooms)
      .values({
        institutionId: institution.id,
        blockName: room.blockName,
        roomNumber: room.roomNumber,
        capacity: room.capacity,
        monthlyFeeCents: room.monthlyFeeCents,
      })
      .onConflictDoNothing()
  }

  // 6. Library books
  const defaultBooks = [
    { isbn: '978-0134494166', title: 'Clean Architecture', author: 'Robert C. Martin', category: 'Software Engineering', totalCopies: 6 },
    { isbn: '978-1449373320', title: 'Designing Data-Intensive Applications', author: 'Martin Kleppmann', category: 'Distributed Systems', totalCopies: 4 },
    { isbn: '978-0262046305', title: 'Introduction to Algorithms', author: 'Cormen, Leiserson, Rivest, Stein', category: 'Algorithms', totalCopies: 8 },
    { isbn: '978-0133594140', title: 'Computer Networking: A Top-Down Approach', author: 'Kurose & Ross', category: 'Networks', totalCopies: 5 },
    { isbn: '978-0078022159', title: 'Database System Concepts', author: 'Silberschatz, Korth, Sudarshan', category: 'Databases', totalCopies: 5 },
  ]
  for (const book of defaultBooks) {
    await db
      .insert(schema.libraryBooks)
      .values({
        institutionId: institution.id,
        isbn: book.isbn,
        title: book.title,
        author: book.author,
        category: book.category,
        totalCopies: book.totalCopies,
        availableCopies: book.totalCopies,
      })
      .onConflictDoNothing()
  }

  // 7. Today's mess meals
  const today = new Date().toISOString().slice(0, 10)
  const defaultMeals = [
    { mealType: 'BREAKFAST', menu: 'Masala Dosa, Sambar, Coconut Chutney, Boiled Eggs, Tea & Coffee' },
    { mealType: 'LUNCH', menu: 'Jeera Rice, Phulka, Dal Tadka, Paneer Butter Masala, Curd & Salad' },
    { mealType: 'SNACKS', menu: 'Veg Cutlet, Mint Chutney, Banana & Masala Chai' },
    { mealType: 'DINNER', menu: 'Steamed Rice, Chapati, Chana Masala, Mixed Veg Sabzi, Gulab Jamun' },
  ]
  for (const meal of defaultMeals) {
    await db
      .insert(schema.messMeals)
      .values({
        institutionId: institution.id,
        mealDate: today,
        mealType: meal.mealType,
        menu: meal.menu,
        active: true,
      })
      .onConflictDoNothing()
  }

  // 8. Sample exam schedule (if none exist)
  const existingExams = await db
    .select({ id: schema.exams.id })
    .from(schema.exams)
    .where(eq(schema.exams.institutionId, institution.id))
    .limit(1)

  if (!existingExams.length) {
    const cseId = departmentMap.get('CSE') ?? null
    const d1 = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const d2 = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const d3 = new Date(Date.now() + 11 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const [exam] = await db
      .insert(schema.exams)
      .values({
        institutionId: institution.id,
        title: 'End Semester Examinations',
        academicTerm: 'Spring 2026',
        departmentId: cseId,
        semester: 4,
        startsOn: d1,
        endsOn: d3,
        active: true,
      })
      .returning()

    await db.insert(schema.examSubjects).values([
      { examId: exam.id, subjectCode: 'CS401', subjectName: 'Operating Systems', examDate: d1, startTime: '09:30', endTime: '12:30', roomNo: 'Exam Hall A' },
      { examId: exam.id, subjectCode: 'CS402', subjectName: 'Database Management Systems', examDate: d2, startTime: '09:30', endTime: '12:30', roomNo: 'Exam Hall A' },
      { examId: exam.id, subjectCode: 'CS403', subjectName: 'Computer Networks', examDate: d3, startTime: '09:30', endTime: '12:30', roomNo: 'Exam Hall B' },
    ])
  }

  return institution
}
