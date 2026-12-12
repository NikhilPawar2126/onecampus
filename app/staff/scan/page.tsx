import './scan.css'
import { and, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { getCampusAccess, canVerifyService } from '@/lib/campus-access'
import { db } from '@/lib/db'
import { services } from '@/lib/db/schema'
import { StaffScanner } from '@/components/campus/staff-scanner'

export default async function StaffScanPage() {
  const access = await getCampusAccess()
  if (!access) redirect('/access-pending')
  if (access.role === 'STUDENT') redirect('/')
  const allServices = await db
    .select({ id: services.id, name: services.name, allowedRoles: services.allowedRoles })
    .from(services)
    .where(and(eq(services.institutionId, access.institutionId), eq(services.active, true)))
    .orderBy(services.name)

  const permitted = allServices
    .filter((service) => canVerifyService(access.role, service.name, service.allowedRoles))
    .map(({ id, name }) => ({ id, name }))

  if (!permitted.length) redirect('/')
  return <StaffScanner services={permitted} />
}
