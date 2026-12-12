import Link from 'next/link'
import { Fingerprint, ShieldCheck } from 'lucide-react'

export default function AccessPendingPage() {
  return (
    <main className="pending-page">
      <Link className="brand-lockup" href="/sign-in"><span className="brand-mark"><Fingerprint size={21} /></span><span>onecampus</span></Link>
      <section className="pending-card">
        <span className="pending-icon"><ShieldCheck size={28} /></span>
        <p className="eyebrow">IDENTITY PROVISIONING</p>
        <h1>Your campus role is not assigned yet.</h1>
        <p>Your account is secure, but your institution must connect it to a student or staff record before campus services are available. Contact your campus administrator to finish setup.</p>
        <Link className="secondary-button" href="/sign-in">Return to sign in</Link>
      </section>
    </main>
  )
}
