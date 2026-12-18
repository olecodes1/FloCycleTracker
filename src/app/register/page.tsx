'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { registerUser } from '@/lib/actions';

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    let result: { ok: boolean; error?: string };
    try {
      result = await registerUser({ name, email, password });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed. Check your connection and try again.');
      setLoading(false);
      return;
    }
    if (!result.ok) {
      setError(result.error || 'Registration failed.');
      setLoading(false);
      return;
    }
    let res: { error?: string; ok?: boolean; status?: number } | undefined;
    try {
      res = await signIn('credentials', { email, password, redirect: false });
    } catch {
      setLoading(false);
      setError('Account created, but sign-in failed. Go to Sign in and try again.');
      return;
    }
    setLoading(false);
    if (res?.error) {
      setError('Account created, but sign-in failed. Go to Sign in and try again.');
      return;
    }
    router.push('/');
    router.refresh();
  }

  return (
    <main className="shell">
      <h1>Create account</h1>
      <p className="muted">Start tracking your cycle.</p>
      <form className="card-soft mt-3" onSubmit={submit}>
        <label className="field-label" htmlFor="name">Name</label>
        <input id="name" className="form-control mb-3" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="field-label" htmlFor="email">Email</label>
        <input id="email" type="email" className="form-control mb-3" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="field-label" htmlFor="password">Password</label>
        <input id="password" type="password" className="form-control mb-3" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
        <p className="small muted">At least 6 characters.</p>
        {error && <p className="text-danger small">{error}</p>}
        <button className="btn btn-berry w-100" disabled={loading}>{loading ? 'Creating…' : 'Create account'}</button>
      </form>
      <p className="small muted mt-3">Have an account? <a href="/login">Sign in</a></p>
    </main>
  );
}
