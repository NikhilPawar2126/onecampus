import { and, eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { campusUsers, institutions, students } from '@/lib/db/schema'

export const CAMPUS_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'STUDENT',
  'SECURITY_GUARD',
  'HOSTEL_WARDEN',
  'LIBRARIAN',
  'MESS_MANAGER',
  'EVENT_COORDINATOR',
  'EXAM_ADMIN',
  'EXAM_SUPERVISOR',
  'ACCOUNTANT',
] as const

export type CampusRole = (typeof CAMPUS_ROLES)[number]

export const STAFF_ASSIGNABLE_ROLES: { value: CampusRole; label: string }[] = [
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

export type CampusAccess = {
  userId: string
  name: string
  email: string
  role: CampusRole
  institutionId: string
  institution: string
}

const ROLE_SERVICES: Record<string, string[]> = {
  SECURITY_GUARD: ['College Entry', 'Gym'],
  HOSTEL_WARDEN: ['Hostel'],
  LIBRARIAN: ['Library'],
  MESS_MANAGER: ['Mess'],
  EVENT_COORDINATOR: ['Tech Expo'],
  EXAM_ADMIN: ['Computer Lab', 'Exam Hall'],
  EXAM_SUPERVISOR: ['Computer Lab', 'Exam Hall'],
  ACCOUNTANT: ['Hostel', 'Mess', 'Gym'],
}

export function isAdminRole(role: string): boolean {
  return role === 'ADMIN' || role === 'SUPER_ADMIN'
}

export function canVerifyService(role: string, serviceName: string, allowedRoles?: string[] | null): boolean {
  if (isAdminRole(role)) return true
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    return allowedRoles.includes(role)
  }
  return (ROLE_SERVICES[role] ?? []).includes(serviceName)
}

export async function getCampusAccess(): Promise<CampusAccess | null> {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return null
  const [record] = await db
    .select({
      role: campusUsers.role,
      institutionId: campusUsers.institutionId,
      institution: institutions.name,
    })
    .from(campusUsers)
    .innerJoin(institutions, eq(campusUsers.institutionId, institutions.id))
    .where(and(eq(campusUsers.userId, session.user.id), eq(campusUsers.active, true)))
    .limit(1)

  if (!record || !CAMPUS_ROLES.includes(record.role as CampusRole)) return null

  return {
    userId: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: record.role as CampusRole,
    institutionId: record.institutionId,
    institution: record.institution,
  }
}

export async function getLinkedStudent(userId: string, institutionId: string) {
  const [student] = await db
    .select()
    .from(students)
    .where(and(eq(students.userId, userId), eq(students.institutionId, institutionId)))
    .limit(1)
  return student ?? null
}
