'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    const res = await signIn('credentials', { email, password, redirect: false });
    setLoading(false);
    if (res?.error) {
      setError('Invalid email or password.');
      return;
    }
    router.push('/');
    router.refresh();
  }

  return (
    <main className="shell">
      <h1>Sign in</h1>
      <p className="muted">Enter your account details.</p>
      <form className="card-soft mt-3" onSubmit={submit}>
        <label className="field-label" htmlFor="email">Email</label>
        <input id="email" type="email" className="form-control mb-3" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="field-label" htmlFor="password">Password</label>
        <input id="password" type="password" className="form-control mb-3" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <p className="text-danger small">{error}</p>}
        <button className="btn btn-berry w-100" disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="small muted mt-3">No account? <a href="/register">Create one</a></p>
    </main>
  );
}
