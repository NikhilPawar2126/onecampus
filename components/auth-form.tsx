'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowRight, Fingerprint, LoaderCircle, ShieldCheck } from 'lucide-react'
import { authClient } from '@/lib/auth-client'

type AuthFormProps = { mode: 'sign-in' | 'sign-up' }

export function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const isSignUp = mode === 'sign-up'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending(true)
    const result = isSignUp
      ? await authClient.signUp.email({ name, email, password })
      : await authClient.signIn.email({ email, password })
    setPending(false)
    if (result.error) {
      setError('We could not verify those details. Check them and try again.')
      return
    }
    router.replace('/')
    router.refresh()
  }

  return (
    <main className="auth-page">
      <section className="auth-visual" aria-label="OneCampus platform introduction">
        <Link className="brand-lockup brand-lockup-light" href="/">
          <span className="brand-mark"><Fingerprint size={21} strokeWidth={2.2} /></span>
          <span>onecampus</span>
        </Link>
        <div className="auth-visual-copy">
          <p className="eyebrow">ONE IDENTITY. EVERY DESTINATION.</p>
          <h1>Your whole campus,<br />in one place.</h1>
          <p>One student. One identity. All campus services.</p>
        </div>
        <div className="auth-visual-foot"><ShieldCheck size={17} /> Secure identity, thoughtfully connected.</div>
        <div className="auth-art" aria-hidden="true"><div className="auth-art-ring" /><div className="auth-art-card"><Fingerprint size={48} /><span>ONE</span><span>IDENTITY</span></div></div>
      </section>
      <section className="auth-panel">
        <div className="auth-panel-inner">
          <Link className="brand-lockup brand-lockup-mobile" href="/"><span className="brand-mark"><Fingerprint size={19} /></span><span>onecampus</span></Link>
          <div className="auth-heading">
            <p className="eyebrow">CAMPUS ACCESS, REIMAGINED</p>
            <h2>{isSignUp ? 'Create your account' : 'Welcome back'}</h2>
            <p>{isSignUp ? 'Start with your campus identity.' : 'Sign in to your OneCampus account.'}</p>
          </div>
          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignUp && <label className="field-label">Full name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required minLength={2} placeholder="Your name" /></label>}
            <label className="field-label">Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@college.edu" /></label>
            <label className="field-label">Password<input type="password" autoComplete={isSignUp ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} placeholder="At least 8 characters" /></label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="primary-button auth-submit" type="submit" disabled={pending}>
              {pending ? <LoaderCircle className="spin" size={18} /> : null}
              {pending ? 'Please wait…' : isSignUp ? 'Create account' : 'Sign in'}
              {!pending && <ArrowRight size={17} />}
            </button>
          </form>
          <p className="auth-switch">{isSignUp ? 'Already have an account?' : 'New to OneCampus?'} <Link href={isSignUp ? '/sign-in' : '/sign-up'}>{isSignUp ? 'Sign in' : 'Create an account'}</Link></p>
          {isSignUp && <p className="auth-notice">New accounts start with student access. Staff and administrator roles are provisioned separately by your institution.</p>}
          <p className="auth-legal">By continuing, you agree to your institution&apos;s identity and access policies.</p>
        </div>
      </section>
    </main>
  )
}
