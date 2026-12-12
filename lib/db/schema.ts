import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

/* -------------------------------------------------------------------------- */
/* Better Auth core tables (must match Better Auth default pg schema names)   */
/* -------------------------------------------------------------------------- */

export const authUser = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).defaultNow().notNull(),
})

export const authSession = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expiresAt', { withTimezone: true }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).defaultNow().notNull(),
    ipAddress: text('ipAddress'),
    userAgent: text('userAgent'),
    userId: text('userId')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
  },
  (table) => [index('session_user_id_idx').on(table.userId)],
)

export const authAccount = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('accountId').notNull(),
    providerId: text('providerId').notNull(),
    userId: text('userId')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
    accessToken: text('accessToken'),
    refreshToken: text('refreshToken'),
    idToken: text('idToken'),
    accessTokenExpiresAt: timestamp('accessTokenExpiresAt', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('account_user_id_idx').on(table.userId)],
)

export const authVerification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expiresAt', { withTimezone: true }).notNull(),
    createdAt: timestamp('createdAt', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updatedAt', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)],
)

/* -------------------------------------------------------------------------- */
/* OneCampus core identity & permission tables                                */
/* -------------------------------------------------------------------------- */

export const institutions = pgTable('institutions', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

export const departments = pgTable(
  'departments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    name: text('name').notNull(),
    code: text('code').notNull(),
  },
  (table) => [uniqueIndex('departments_institution_code_idx').on(table.institutionId, table.code)],
)

export const campusUsers = pgTable('campus_users', {
  userId: text('user_id')
    .primaryKey()
    .references(() => authUser.id, { onDelete: 'cascade' }),
  institutionId: uuid('institution_id')
    .notNull()
    .references(() => institutions.id),
  role: text('role').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

export const students = pgTable(
  'students',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    userId: text('user_id').unique(),
    enrollmentNo: text('enrollment_no').notNull().unique(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    departmentId: uuid('department_id').references(() => departments.id),
    course: text('course').notNull().default('B.Tech'),
    semester: smallint('semester').notNull().default(4),
    admissionYear: integer('admission_year').notNull().default(2024),
    status: text('status').notNull().default('ACTIVE'),
    photoData: text('photo_data'),
    linkCode: text('link_code'),
    linkedAt: timestamp('linked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('students_institution_status_idx').on(table.institutionId, table.status),
    uniqueIndex('students_institution_email_idx').on(table.institutionId, table.email),
  ],
)

export const services = pgTable(
  'services',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull().default('Campus'),
    active: boolean('active').notNull().default(true),
    requiresPayment: boolean('requires_payment').notNull().default(false),
    feeCents: integer('fee_cents').notNull().default(0),
    allowedRoles: jsonb('allowed_roles').$type<string[]>().notNull().default([]),
    trackPresence: boolean('track_presence').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('services_institution_name_idx').on(table.institutionId, table.name)],
)

export const studentPermissions = pgTable(
  'student_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('ACTIVE'),
    validFrom: timestamp('valid_from', { withTimezone: true }).defaultNow().notNull(),
    validUntil: timestamp('valid_until', { withTimezone: true }),
    grantedByUserId: text('granted_by_user_id'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('student_permissions_student_service_idx').on(table.studentId, table.serviceId)],
)

export const qrTokens = pgTable(
  'qr_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('qr_tokens_expiry_idx').on(table.expiresAt)],
)

export const verificationRequests = pgTable(
  'verification_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    qrTokenId: uuid('qr_token_id')
      .notNull()
      .references(() => qrTokens.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    staffUserId: text('staff_user_id').notNull(),
    eventType: text('event_type'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('verification_requests_staff_idx').on(table.staffUserId, table.expiresAt),
    index('verification_requests_token_idx').on(table.qrTokenId),
  ],
)

export const accessLogs = pgTable(
  'access_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id),
    staffUserId: text('staff_user_id'),
    eventType: text('event_type').notNull(),
    resultCode: text('result_code').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('access_logs_recent_idx').on(table.institutionId, table.createdAt),
    index('access_logs_student_service_idx').on(table.studentId, table.serviceId, table.createdAt),
  ],
)

/* -------------------------------------------------------------------------- */
/* Payments                                                                   */
/* -------------------------------------------------------------------------- */

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id),
    serviceId: uuid('service_id')
      .notNull()
      .references(() => services.id),
    amountCents: integer('amount_cents').notNull(),
    currency: text('currency').notNull().default('INR'),
    paymentMethod: text('payment_method').notNull().default('UPI_DEMO'),
    referenceNo: text('reference_no').notNull().unique(),
    status: text('status').notNull().default('PAID'),
    recordedByUserId: text('recorded_by_user_id'),
    paidAt: timestamp('paid_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('payments_student_idx').on(table.studentId, table.paidAt),
    index('payments_institution_idx').on(table.institutionId, table.paidAt),
  ],
)

/* -------------------------------------------------------------------------- */
/* Hostel module                                                              */
/* -------------------------------------------------------------------------- */

export const hostelRooms = pgTable(
  'hostel_rooms',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    blockName: text('block_name').notNull(),
    roomNumber: text('room_number').notNull(),
    capacity: smallint('capacity').notNull().default(2),
    occupiedCount: smallint('occupied_count').notNull().default(0),
    monthlyFeeCents: integer('monthly_fee_cents').notNull().default(450000),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('hostel_rooms_institution_block_room_idx').on(
      table.institutionId,
      table.blockName,
      table.roomNumber,
    ),
  ],
)

export const hostelAllocations = pgTable(
  'hostel_allocations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    roomId: uuid('room_id')
      .notNull()
      .references(() => hostelRooms.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id),
    bedNumber: text('bed_number').notNull().default('Bed A'),
    status: text('status').notNull().default('ACTIVE'),
    allocatedByUserId: text('allocated_by_user_id'),
    allocatedAt: timestamp('allocated_at', { withTimezone: true }).defaultNow().notNull(),
    vacatedAt: timestamp('vacated_at', { withTimezone: true }),
  },
  (table) => [
    index('hostel_allocations_room_idx').on(table.roomId, table.status),
    index('hostel_allocations_student_idx').on(table.studentId, table.status),
  ],
)

/* -------------------------------------------------------------------------- */
/* Library module                                                             */
/* -------------------------------------------------------------------------- */

export const libraryBooks = pgTable(
  'library_books',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    isbn: text('isbn').notNull(),
    title: text('title').notNull(),
    author: text('author').notNull(),
    category: text('category').notNull().default('Engineering'),
    totalCopies: integer('total_copies').notNull().default(1),
    availableCopies: integer('available_copies').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('library_books_institution_isbn_idx').on(table.institutionId, table.isbn)],
)

export const libraryIssues = pgTable(
  'library_issues',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    bookId: uuid('book_id')
      .notNull()
      .references(() => libraryBooks.id),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id),
    issuedByUserId: text('issued_by_user_id'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    returnedAt: timestamp('returned_at', { withTimezone: true }),
    status: text('status').notNull().default('ISSUED'),
  },
  (table) => [
    index('library_issues_student_idx').on(table.studentId, table.status),
    index('library_issues_institution_idx').on(table.institutionId, table.status),
  ],
)

/* -------------------------------------------------------------------------- */
/* Mess module                                                                */
/* -------------------------------------------------------------------------- */

export const messMeals = pgTable(
  'mess_meals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    mealDate: text('meal_date').notNull(),
    mealType: text('meal_type').notNull(),
    menu: text('menu').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('mess_meals_institution_date_type_idx').on(
      table.institutionId,
      table.mealDate,
      table.mealType,
    ),
  ],
)

export const messClaims = pgTable(
  'mess_claims',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    mealId: uuid('meal_id')
      .notNull()
      .references(() => messMeals.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id),
    claimedByStaffId: text('claimed_by_staff_id'),
    claimedAt: timestamp('claimed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('mess_claims_meal_student_idx').on(table.mealId, table.studentId)],
)

/* -------------------------------------------------------------------------- */
/* Events & Examinations modules                                              */
/* -------------------------------------------------------------------------- */

export const campusEvents = pgTable('campus_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  institutionId: uuid('institution_id')
    .notNull()
    .references(() => institutions.id),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  venue: text('venue').notNull(),
  capacity: integer('capacity').notNull().default(200),
  active: boolean('active').notNull().default(true),
  createdByUserId: text('created_by_user_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

export const eventRegistrations = pgTable(
  'event_registrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    eventId: uuid('event_id')
      .notNull()
      .references(() => campusEvents.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('REGISTERED'),
    registeredAt: timestamp('registered_at', { withTimezone: true }).defaultNow().notNull(),
    checkedInAt: timestamp('checked_in_at', { withTimezone: true }),
    checkedInByUserId: text('checked_in_by_user_id'),
  },
  (table) => [uniqueIndex('event_registrations_event_student_idx').on(table.eventId, table.studentId)],
)

export const exams = pgTable('exams', {
  id: uuid('id').defaultRandom().primaryKey(),
  institutionId: uuid('institution_id')
    .notNull()
    .references(() => institutions.id),
  title: text('title').notNull(),
  academicTerm: text('academic_term').notNull().default('Spring 2026'),
  departmentId: uuid('department_id').references(() => departments.id),
  semester: smallint('semester').notNull().default(4),
  startsOn: text('starts_on').notNull(),
  endsOn: text('ends_on').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
})

export const examSubjects = pgTable(
  'exam_subjects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    examId: uuid('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    subjectCode: text('subject_code').notNull(),
    subjectName: text('subject_name').notNull(),
    examDate: text('exam_date').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    roomNo: text('room_no').notNull().default('Hall A'),
  },
  (table) => [uniqueIndex('exam_subjects_exam_code_idx').on(table.examId, table.subjectCode)],
)

export const examRegistrations = pgTable(
  'exam_registrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    examId: uuid('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    hallTicketNo: text('hall_ticket_no').notNull().unique(),
    seatNumber: text('seat_number').notNull(),
    eligible: boolean('eligible').notNull().default(true),
    qrToken: text('qr_token').notNull().unique(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('exam_registrations_exam_student_idx').on(table.examId, table.studentId)],
)

export const examAttendance = pgTable(
  'exam_attendance',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    institutionId: uuid('institution_id')
      .notNull()
      .references(() => institutions.id),
    examId: uuid('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => examSubjects.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    hallTicketNo: text('hall_ticket_no').notNull(),
    status: text('status').notNull().default('PRESENT'),
    markedByUserId: text('marked_by_user_id'),
    markedAt: timestamp('marked_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('exam_attendance_subject_student_idx').on(table.subjectId, table.studentId)],
)
