'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, Fingerprint, LoaderCircle, ShieldCheck } from 'lucide-react'

type AdminClaimFormProps = {
  alreadyClaimed?: boolean
  tokenConfigured?: boolean
  email?: string
}

export function AdminClaimForm({
  alreadyClaimed = false,
  tokenConfigured = true,
  email,
}: AdminClaimFormProps) {
  const router = useRouter()
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending(true)

    try {
      const response = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
        cache: 'no-store',
      })
      const result: { error?: string } = await response.json()
      if (!response.ok) {
        setError(result.error ?? 'Administrator access could not be claimed.')
        return
      }
      setToken('')
      router.replace('/')
      router.refresh()
    } catch {
      setError('We could not reach the setup service. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="admin-claim-page">
      <Link className="brand-lockup" href="/">
        <span className="brand-mark">
          <Fingerprint size={21} />
        </span>
        <span>onecampus</span>
      </Link>
      <section className="admin-claim-card" aria-labelledby="admin-claim-title">
        <span className="pending-icon">
          <ShieldCheck size={28} />
        </span>
        <p className="eyebrow">INITIAL ADMINISTRATOR SETUP</p>
        <h1 id="admin-claim-title">
          {alreadyClaimed ? 'Super-admin already claimed' : 'Claim super-admin access'}
        </h1>
        {alreadyClaimed ? (
          <>
            <p className="admin-claim-description">
              An initial Super Administrator has already been configured for this institution.
              Contact your existing Super Administrator if you need elevated staff or administrator
              access for {email ?? 'your account'}.
            </p>
            <Link className="primary-button" href="/">
              Return to workspace <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </>
        ) : (
          <>
            <p className="admin-claim-description">
              Use the one-time setup token configured in <code>ONECAMPUS_BOOTSTRAP_TOKEN</code>. This
              claim is available only once and upgrades{' '}
              <strong>{email ?? 'your signed-in account'}</strong> to Super Admin.
            </p>
            {!tokenConfigured && (
              <p className="form-error" role="alert" style={{ marginBottom: 14 }}>
                ONECAMPUS_BOOTSTRAP_TOKEN is not set in your server environment. Add it to{' '}
                <code>.env.local</code> and restart the server.
              </p>
            )}
            <form className="auth-form admin-claim-form" onSubmit={handleSubmit}>
              <label className="field-label" htmlFor="bootstrap-token">
                Setup token
                <input
                  id="bootstrap-token"
                  type="password"
                  autoComplete="current-password"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  required
                  maxLength={512}
                  placeholder="Enter your one-time token"
                />
              </label>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button
                className="primary-button auth-submit"
                type="submit"
                disabled={pending || !token.trim() || !tokenConfigured}
              >
                {pending ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : null}
                {pending ? 'Verifying access…' : 'Claim administrator access'}
                {!pending && <ArrowRight size={17} aria-hidden="true" />}
              </button>
            </form>
            <p className="admin-claim-note">
              You will be redirected to the Super Admin dashboard if the claim succeeds.
            </p>
          </>
        )}
      </section>
    </main>
  )
}
