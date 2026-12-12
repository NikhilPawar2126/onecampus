import { eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { AdminClaimForm } from '@/components/admin-claim-form'
import { auth } from '@/lib/auth'
import { db } from '@/lib/db'
import { campusUsers } from '@/lib/db/schema'

export const metadata = {
  title: 'Claim super-admin access | OneCampus',
  description: 'Securely claim the initial OneCampus administrator role.',
}

export default async function AdminSetupPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) redirect('/sign-in')

  const [existingSuperAdmin] = await db
    .select({ userId: campusUsers.userId })
    .from(campusUsers)
    .where(eq(campusUsers.role, 'SUPER_ADMIN'))
    .limit(1)

  if (existingSuperAdmin?.userId === session.user.id) {
    redirect('/')
  }

  return (
    <AdminClaimForm
      alreadyClaimed={Boolean(existingSuperAdmin)}
      tokenConfigured={Boolean(process.env.ONECAMPUS_BOOTSTRAP_TOKEN)}
      email={session.user.email}
    />
  )
}
